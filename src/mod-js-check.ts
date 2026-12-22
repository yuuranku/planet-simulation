// Bundled into the compatibility Worker. Never execute or print a package's JavaScript.
import { parse, type AnyNode, type Node } from 'acorn';
import { analyze } from 'eslint-scope';

type Span = { start: number; end: number; afterStart: number; afterEnd: number };
type Range = Pick<Span, 'start' | 'end'>;
const language = { ecmaVersion: 2022, sourceType: 'script' } as const;

// Ranges are disjoint within each source. A deletion belongs to the enclosing
// statement, not to either statement whose boundary happens to touch its gap.
function intervals(spans: readonly Span[], after: boolean) {
    const ranges = spans
        .map((s) =>
            after
                ? { start: s.afterStart, end: s.afterEnd, next: s.afterEnd }
                : { start: s.start, end: s.end, next: s.afterEnd }
        )
        .sort((a, b) => a.start - b.start);
    function past(at: number) {
        let lo = 0,
            hi = ranges.length;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (ranges[mid].end <= at) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    }
    return {
        hits(start: number, end: number) {
            const first = ranges[past(start)];
            return start < end && first !== undefined && first.start < end;
        },
        project(at: number) {
            const last = ranges[past(at) - 1];
            return last ? at + last.next - last.end : at;
        }
    };
}

function isNode(value: unknown): value is AnyNode {
    return value !== null && typeof value === 'object' && 'type' in value && typeof value.type === 'string';
}

function isFunction(node: Node) {
    return (
        node.type === 'FunctionDeclaration' ||
        node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression'
    );
}

// The byte limit alone still permits half a million tiny tokens. Stop while
// parsing instead of building a full tree for such an input.
function parseScript(text: string, after: boolean, lexical?: (start: number, end: number) => void) {
    let tokens = 0;
    try {
        return parse(text, {
            ...language,
            ranges: true,
            onToken(token) {
                if (++tokens > 163840) throw Error('JavaScript 词法单元过多，请使用兼容补丁');
                lexical?.(token.start, token.end);
            },
            onComment: (_block, _value, start, end) => lexical?.(start, end)
        });
    } catch (error) {
        if (error instanceof SyntaxError)
            throw Error((after ? '合并后' : '合并前') + ' JavaScript 语法错误：' + error.message);
        throw error;
    }
}

function inspect(text: string, spans: readonly Span[], changes: readonly Span[], after: boolean, upstream: boolean) {
    const keep = intervals(spans, after);
    const other = intervals(changes, after);
    function fail(at: number, reason: string): never {
        const line = text.slice(0, at).split(/\r\n?|[\n\u2028\u2029]/).length;
        throw Error((after ? '合并后' : '合并前') + '第 ' + line + ' 行：' + reason);
    }
    const both = (start: number, end: number) => keep.hits(start, end) && other.hits(start, end);
    const ast = parseScript(text, after, (start, end) => {
        if (both(start, end)) fail(start, '其他修改改变了注释或词法边界');
    });
    const ancestors: AnyNode[] = [];
    const directives: number[] = [];
    const exits: string[] = [];
    const calls = new Set<number>();
    const objects = new Map<Extract<AnyNode, { type: 'ObjectExpression' }>, boolean>();
    const returns = new Map<number, AnyNode | null>();

    function exit(
        node: Extract<AnyNode, { type: 'ReturnStatement' | 'ThrowStatement' | 'BreakStatement' | 'ContinueStatement' }>
    ) {
        const jump = node.type === 'BreakStatement' || node.type === 'ContinueStatement';
        // Changing the value of an existing return does not introduce a new exit.
        let affected = other.hits(
            node.start,
            node.type === 'ReturnStatement' ? node.start + 'return'.length : node.end
        );
        let next = node.end;
        let skipsEdit = false;
        let limit = text.length;
        const guards: string[] = [];
        for (let i = ancestors.length - 1; i >= 0; i--) {
            const outer = ancestors[i];
            limit = outer.end;
            if (isFunction(outer)) {
                // Only a single, unconditional final return can describe a spread.
                if (
                    node.type === 'ReturnStatement' &&
                    outer.type === 'FunctionDeclaration' &&
                    !outer.async &&
                    !outer.generator
                )
                    returns.set(
                        outer.start,
                        !returns.has(outer.start) && outer.body.body.at(-1) === node ? (node.argument ?? null) : null
                    );
                break;
            }
            const child = ancestors[i + 1] ?? node;
            // A new condition or an else around an old exit changes reachability
            // even when the return line itself is identical.
            if (outer.type === 'IfStatement') {
                guards.push(child === outer.alternate ? 'else' : 'if');
                affected ||= other.hits(outer.start, outer.consequent.start);
                if (child === outer.alternate) affected ||= other.hits(outer.consequent.end, child.start);
                if (child === outer.consequent && outer.alternate) {
                    // The opposite branch cannot run on the path reaching this exit.
                    skipsEdit ||= keep.hits(next, child.end);
                    next = outer.end;
                }
            } else if (
                outer.type === 'SwitchCase' ||
                outer.type === 'SwitchStatement' ||
                outer.type === 'TryStatement' ||
                outer.type === 'CatchClause' ||
                outer.type === 'LabeledStatement' ||
                /^(?:For(?:Of|In)?|While|DoWhile)Statement$/.test(outer.type)
            ) {
                guards.push(outer.type);
                affected ||= other.hits(outer.start, child.start);
                if (outer.type === 'DoWhileStatement') affected ||= other.hits(child.end, outer.end);
            }
            if (
                jump &&
                (node.label
                    ? outer.type === 'LabeledStatement' && outer.label.name === node.label.name
                    : /^(?:For(?:Of|In)?|While|DoWhile)Statement$/.test(outer.type) ||
                      (node.type === 'BreakStatement' && outer.type === 'SwitchStatement'))
            )
                break;
        }
        if (skipsEdit || keep.hits(next, limit)) {
            if (affected) fail(node.start, '提前退出可能跳过其他修改');
            // Moving a closing brace can change the guard without touching either keyword.
            exits.push([other.project(node.start), node.type, ...guards].join(':'));
        }
    }

    // Protected lines include indentation belonging to the next statement.
    function untouched(from: number, to: number) {
        while (to > from && (text[to - 1] === ' ' || text[to - 1] === '\t')) to--;
        return !keep.hits(from, to) && !other.hits(from, to);
    }
    // A case with an unchanged, unconditional final break cannot fall through.
    // Keep the original conservative treatment for labels, empty cases and shared bodies.
    function independentCases(node: Extract<AnyNode, { type: 'SwitchStatement' }>) {
        let from = node.start;
        for (const branch of node.cases) {
            const last = branch.consequent.at(-1);
            if (last?.type !== 'BreakStatement' || last.label) return false;
            const first = branch.consequent[0].start;
            if (!untouched(from, first) || both(first, last.start)) return false;
            from = last.start;
        }
        return !keep.hits(from, node.end) && !other.hits(from, node.end);
    }

    function visit(node: AnyNode) {
        const { start, end, type } = node;
        if (type === 'CallExpression' && node.callee.type === 'Identifier') calls.add(node.callee.start);
        if (
            type === 'WithStatement' ||
            (type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'eval')
        ) {
            fail(start, '动态作用域无法可靠检查');
        }
        if (
            type === 'ReturnStatement' ||
            type === 'ThrowStatement' ||
            type === 'BreakStatement' ||
            type === 'ContinueStatement'
        ) {
            const parent = ancestors.at(-1);
            const owner = ancestors.at(-2);
            if (!(
                type === 'BreakStatement' &&
                parent?.type === 'SwitchCase' &&
                parent.consequent.at(-1) === node &&
                owner?.type === 'SwitchStatement' &&
                isolated.has(owner)
            ))
                exit(node);
        }
        if (type === 'ExpressionStatement' && node.directive === 'use strict') {
            const body = ancestors[ancestors.length - 1];
            if (keep.hits(body.start, body.end)) directives.push(other.project(start));
        }
        // Two edits can coexist in separate statements of a block. Below that
        // boundary, only descend together if they both belong to one child.
        // This permits large function bodies (including IIFEs) without letting
        // two sources jointly rewrite a single expression or guard.
        let shared = type !== 'Program' && type !== 'BlockStatement' && type !== 'StaticBlock' && both(start, end);
        if (shared && node.type === 'SwitchStatement' && independentCases(node)) {
            isolated.add(node);
            shared = false;
        }
        if (shared && node.type === 'IfStatement' && node.alternate) {
            const { consequent, alternate } = node;
            const left = consequent.type === 'BlockStatement' ? 1 : 0;
            const right = alternate.type === 'BlockStatement' ? 1 : 0;
            if (
                untouched(start, consequent.start + left) &&
                untouched(consequent.end - left, alternate.start + right) &&
                untouched(alternate.end - right, end)
            )
                shared = false;
        }
        ancestors.push(node);
        function child(value: unknown) {
            if (!isNode(value)) return;
            // A verified override already saw the surrounding upstream code.
            // Descend through unchanged wrappers, never through a changed guard,
            // signature or block delimiter. Mod-vs-mod checks stay symmetric.
            if (shared && upstream && !other.hits(start, value.start) && !other.hits(value.end, end)) {
                if (
                    (value.type === 'BlockStatement' &&
                        (isFunction(node) || type === 'IfStatement') &&
                        !other.hits(value.start, value.start + 1) &&
                        !other.hits(value.end - 1, value.end)) ||
                    (type === 'VariableDeclaration' && value.type === 'VariableDeclarator') ||
                    (type === 'VariableDeclarator' && value.type === 'ObjectExpression') ||
                    (type === 'ObjectExpression' &&
                        value.type === 'Property' &&
                        !value.shorthand &&
                        !other.hits(value.start, value.value.start))
                )
                    shared = false;
            }
            if (
                shared &&
                both(value.start, value.end) &&
                !keep.hits(start, value.start) &&
                !other.hits(start, value.start) &&
                !keep.hits(value.end, end) &&
                !other.hits(value.end, end)
            )
                shared = false;
            visit(value);
        }
        for (const value of Object.values(node)) {
            if (Array.isArray(value)) {
                for (const item of value) child(item);
            } else child(value);
        }
        ancestors.pop();
        if (
            shared &&
            node.type === 'ObjectExpression' &&
            untouched(start, start + 1) &&
            untouched(end - 1, end) &&
            !node.properties.some((p) => both(p.start, p.end))
        ) {
            objects.set(node, true);
            return;
        }
        if (shared) fail(start, '不同修改涉及同一语句、条件分支或函数边界');
        if (
            node.type === 'ObjectExpression' &&
            !untouched(start, end) &&
            node.properties.some((p) => p.type === 'SpreadElement')
        )
            objects.set(node, false);
    }
    const isolated = new Set<Node>();
    visit(ast);

    // Acorn supplies ESTree ranges. Track both edits referencing existing
    // bindings and existing code which references a declaration in an edit.
    const scopes = analyze(ast as Parameters<typeof analyze>[0], { ...language, optimistic: true });
    const bindings = new Map<number, string>();
    function position(id: { range?: [number, number] | undefined }): Range {
        if (!id.range) throw Error('无法定位变量声明');
        return { start: id.range[0], end: id.range[1] };
    }
    let remaining = 524288;
    function spend(at: number, count = 1) {
        remaining -= count;
        if (remaining < 0) fail(at, '字段或变量声明关系过于复杂，请使用兼容补丁');
    }
    // Only direct calls in the declaring function. Do not guess callback execution order.
    const earliest = new Map<number, number>();
    const spreads = new Map<number, AnyNode>();
    const links = new Map<number, { kept: boolean; changed: boolean }>();
    const duplicates: string[] = [];
    for (const scope of scopes.scopes) {
        // Classic scripts permit duplicate functions even without a local call site.
        for (const variable of scope.variables) {
            // Keep call provenance even when reassignment, duplicate definitions or
            // unfamiliar return shapes prevent us from proving the spread's keys.
            if (objects.size && variable.references.some((r) => calls.has(position(r.identifier).start))) {
                const link = { kept: false, changed: false };
                const mark = ({ start, end }: Range) => {
                    spend(start);
                    link.kept ||= keep.hits(start, end);
                    link.changed ||= other.hits(start, end);
                };
                // A parameter's definition node is the whole enclosing function.
                for (const d of variable.defs) mark(position(d.type === 'Parameter' ? d.name : d.node));
                for (const ref of variable.references) {
                    const id = position(ref.identifier);
                    if (calls.has(id.start)) links.set(id.start, link);
                    if (ref.isWrite()) {
                        mark(id);
                        if (ref.writeExpr) mark(position(ref.writeExpr));
                    }
                }
            }
            const functions = variable.defs.filter(
                (d) => d.type === 'FunctionName' && d.node.type === 'FunctionDeclaration'
            );
            if (functions.length > 1) {
                const bodies = functions.map((d) => position(d.node));
                if (bodies.some((d) => keep.hits(d.start, d.end)))
                    duplicates.push(variable.name + '@' + bodies.map((d) => other.project(d.start)).join(','));
                continue;
            }
            const def = variable.defs[0];
            const init = def?.type === 'Variable' && def.node.id.type === 'Identifier' ? def.node.init : undefined;
            const fn =
                functions[0]?.node ??
                (init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression' ? init : undefined);
            if (!fn) continue;
            const at = position(fn).start;
            const result = returns.get(at);
            const fixed =
                objects.size && result && variable.defs.length === 1 && !variable.references.some((r) => r.isWrite());
            // An unused declaration has no execution point yet. For callbacks
            // and untracked expressions retain the conservative source-order check.
            if (!variable.references.some((ref) => ref.isRead())) earliest.set(at, Infinity);
            for (const ref of variable.references) {
                const call = position(ref.identifier).start;
                if (fixed && calls.has(call)) spreads.set(call, result);
                if (calls.has(call) && ref.from.variableScope === scope.variableScope)
                    earliest.set(at, Math.min(call, earliest.get(at) ?? Infinity));
            }
        }
    }
    // Compare keys on both sides of the merge. Follow at most one local call,
    // so recursive helpers and unknown spreads cannot hide an overwrite.
    for (const [object, shared] of objects) {
        // An unchanged ...helper() can still introduce keys from the other edit.
        function linked(node: AnyNode): boolean {
            spend(node.start);
            if (node.type === 'ConditionalExpression') return linked(node.consequent) || linked(node.alternate);
            if (node.type === 'LogicalExpression') return linked(node.left) || linked(node.right);
            if (node.type === 'ChainExpression') return linked(node.expression);
            if (node.type === 'ObjectExpression')
                return node.properties.some((p) => p.type === 'SpreadElement' && linked(p.argument));
            if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier') return false;
            const link = links.get(node.callee.start);
            return (
                !!link &&
                ((link.changed && keep.hits(object.start, object.end)) ||
                    (link.kept && other.hits(object.start, object.end)))
            );
        }
        const indirect = linked(object);
        if (!shared && !indirect) continue;
        // A value-only edit cannot introduce a key collision with an unchanged
        // spread. Check the object skeleton before and after, including commas.
        let from = object.start;
        const valuesOnly =
            !indirect &&
            object.properties.every((p) => {
                if (p.type === 'SpreadElement') return untouched(p.start, p.end);
                if (p.shorthand || p.method) return !other.hits(p.start, p.end);
                if (other.hits(from, p.value.start)) return false;
                from = p.value.end;
                return true;
            }) &&
            !other.hits(from, object.end);
        function independent(node: AnyNode, follow: boolean, keys: Set<string>): boolean {
            spend(node.start);
            if (node.type === 'ConditionalExpression') {
                const left = new Set<string>(),
                    right = new Set<string>();
                if (!independent(node.consequent, follow, left) || !independent(node.alternate, follow, right))
                    return false;
                // Only one branch runs. Reserve the union for surrounding fields.
                spend(node.start, left.size + right.size);
                for (const key of right) left.add(key);
                for (const key of left) {
                    if (keys.has(key)) return false;
                    keys.add(key);
                }
                return true;
            }
            if (follow && node.type === 'CallExpression' && node.callee.type === 'Identifier') {
                const result = spreads.get(node.callee.start);
                return !!result && independent(result, false, keys);
            }
            if (node.type !== 'ObjectExpression') return false;
            for (const p of node.properties) {
                spend(p.start);
                if (p.type === 'SpreadElement') {
                    if (node === object && valuesOnly) continue;
                    if (!independent(p.argument, follow, keys)) return false;
                } else {
                    if (p.computed || p.kind !== 'init') return false;
                    const key =
                        p.key.type === 'Identifier' ? p.key.name : p.key.type === 'Literal' ? p.key.value : null;
                    if (typeof key !== 'string' || key === '__proto__' || keys.has(key)) return false;
                    keys.add(key);
                }
            }
            return true;
        }
        if (!independent(object, true, new Set())) fail(object.start, '对象字段可能重复或无法确定展开内容');
    }
    for (const scope of scopes.scopes) {
        const fn = scope.variableScope.block;
        const call = fn.type === 'Program' ? undefined : earliest.get(position(fn).start);
        const parent = scope.variableScope.upper;
        const enclosing = parent?.type === 'function-expression-name' ? parent.upper : parent;
        for (const ref of scope.references) {
            const id = position(ref.identifier);
            if (other.hits(id.start, id.end)) continue;
            // Repeated var declarations may attach thousands of declarations to every reference.
            spend(id.start, ref.resolved?.identifiers.length ?? 0);
            const defs = ref.resolved?.identifiers.map(position) ?? [];
            const captured = ref.resolved && ref.resolved.scope.variableScope === enclosing?.variableScope;
            if (
                !keep.hits(id.start, id.end) &&
                !defs.some((d) => keep.hits(d.start, d.end)) &&
                !(captured && call !== undefined && call !== Infinity && keep.hits(call, call + 1))
            )
                continue;
            if (defs.some((d) => other.hits(d.start, d.end)))
                fail(id.start, '变量 ' + ref.identifier.name + ' 的声明同时被修改');
            // An unchanged identifier offset can hide a let → const or var → let edit.
            const target = ref.resolved
                ? ref.resolved.defs
                      .map((d) => {
                          const at = other.project(position(d.name).start);
                          if (d.type !== 'Variable') return at + ':' + d.type;
                          if (ref.isWrite() && d.parent.kind === 'const') return at + ':readonly';
                          // A closure's textual position is not an execution point.
                          const access = captured && call !== undefined ? call : id.start;
                          if (access < position(d.node).end && d.parent.kind !== 'var') return at + ':lexical';
                          return at;
                      })
                      .join(',')
                : '外部';
            bindings.set(other.project(id.start), ref.identifier.name + '@' + target);
        }
    }
    return { bindings, directives: directives.join(','), exits, duplicates };
}

export function checkJavaScript(
    source: string,
    result: string,
    spans: readonly Span[],
    changes: readonly Span[],
    upstream = false
): void {
    if (!spans.length || source === result) {
        parseScript(result, true);
        return;
    }
    // The merge uses entire lines. For structural checks alone, a common
    // prefix/suffix inside one replacement is still the same source text.
    // An edit to a callback parameter must not invalidate the declaration
    // preceding it on that line. Keep each protected span at full width.
    const narrowed: Span[] = [];
    for (let { start, end, afterStart, afterEnd } of changes) {
        // Keep horizontal indentation separate from edits to a guard or a return value.
        // Never trim line breaks: they affect automatic semicolon insertion.
        if (start < end && afterStart < afterEnd) {
            const prefix = /^[ \t]*/;
            const a = prefix.exec(source.slice(start, end))![0].length;
            const b = prefix.exec(result.slice(afterStart, afterEnd))![0].length;
            if (a !== b) narrowed.push({ start, end: start + a, afterStart, afterEnd: afterStart + b });
            start += a;
            afterStart += b;
            // Retain the identifier's coordinates when a declaration also changes spacing around '='.
            const declaration = /^(?:var|let|const)[ \t]+([$_\p{ID_Start}][$_\p{ID_Continue}]*)[ \t]*=/u;
            const old = declaration.exec(source.slice(start, end));
            const updated = declaration.exec(result.slice(afterStart, afterEnd));
            if (old && updated && old[1] === updated[1]) {
                const left = old[0].lastIndexOf(old[1]),
                    right = updated[0].lastIndexOf(updated[1]);
                if (old[0].slice(0, left) !== updated[0].slice(0, right))
                    narrowed.push({ start, end: start + left, afterStart, afterEnd: afterStart + right });
                start += left;
                afterStart += right;
            }
        }
        while (start < end && afterStart < afterEnd && source[start] === result[afterStart]) {
            start++;
            afterStart++;
        }
        while (start < end && afterStart < afterEnd && source[end - 1] === result[afterEnd - 1]) {
            end--;
            afterEnd--;
        }
        if (start !== end || afterStart !== afterEnd) narrowed.push({ start, end, afterStart, afterEnd });
    }
    const before = inspect(source, spans, narrowed, false, upstream);
    const after = inspect(result, spans, narrowed, true, upstream);
    const previous = new Set(before.duplicates);
    for (const signature of after.duplicates) {
        if (!previous.has(signature)) throw Error('同一作用域重复声明函数 ' + signature.split('@')[0]);
    }
    if (before.exits.join(',') !== after.exits.join(','))
        throw Error('提前退出所在的条件分支发生变化，可能跳过其他修改');
    if (before.directives !== after.directives) throw Error('严格模式发生变化');
    function compare(a: Map<number, string>, b: Map<number, string>) {
        for (const [at, value] of a) {
            const other = b.get(at);
            if (value !== other) {
                const line = result.slice(0, at).split(/\r\n?|[\n\u2028\u2029]/).length;
                const label = '合并后第 ' + line + ' 行：变量 ' + value.split('@')[0];
                if (other?.endsWith(':readonly')) throw Error(label + ' 已改为常量，其他修改仍会写入它');
                if (other?.endsWith(':lexical')) throw Error(label + ' 可能在初始化前被访问');
                throw Error(label + ' 的绑定消失或发生变化');
            }
        }
    }
    compare(before.bindings, after.bindings);
    compare(after.bindings, before.bindings);
}
