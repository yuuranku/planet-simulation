/* 标签系统（侦探墙）：纸张、相框、照片、图钉、夹子、贴纸、绕线与手绘标注，钉在地图坐标上，随地图平移缩放。
 * 独立模块：自己的数据（随世界存档与世界文件保存）、自己的图层与面板；与地图只通过 app.map 的视图换算与几个挂钩相连。
 * 层级（从下到上）：地图 → 纸张/相框/照片（含贴在纸上的胶带、火漆、夹子）→ 手绘标注 → 线的投影 → 线 → 钉身后半圈缠线 → 图钉 → 前半圈缠线。
 * 坐标：x、y 为地图格坐标（经度方向循环）；纸张 h 为地图格高度，随缩放变大变小；图钉放下时多大，之后就跟着地图一起缩放（可按枚调大小）。
 * 历史地图里不显示标签。 */
(function (G0) {
    'use strict';
    /* 世界与实景共用面板和交互，按地点切换数据与坐标系；内存照片池跨实例共享。 */
    const sharedPhotos = new Map();
    const pendingPhotos = new Map(); // id -> Set<() => void>，防止空串占位锁死与跨实例不重绘
    const missingPhotos = new Set(); // 已确认本机缺失的照片 ID 负缓存，防止每次重绘轰炸存储层
    function makeEvidence(G, cfg) {
    const BASE = 'evidence/';
    const PIN_SCALE = 0.11; // 图钉素材像素 → 屏幕像素
    const MIN_PX = 16; // 纸张小于这个高度时只留图钉与线
    const THREAD = { red: ['#6e0b0e', '#b8181d'], black: ['#050505', '#2b2826'], white: ['#9c968c', '#efe9dd'], yellow: ['#7a5c08', '#e0b21b'], blue: ['#14254f', '#2f5bb3'] };
    const INKS = [['#1f1d1b', '墨黑'], ['#1e2a4a', '蓝黑'], ['#a3221c', '朱红'], ['#55524c', '铅笔'], ['#5a3b22', '褐墨'], ['#f3efe6', '白墨']];
    const FONTS = [
        ['打字机', [['SpecialElite', 'Special Elite'], ['CourierPrime', 'Courier Prime'], ['CutiveMono', 'Cutive Mono']]],
        ['手写', [['Caveat', 'Caveat'], ['Kalam', 'Kalam'], ['ReenieBeanie', 'Reenie Beanie'], ['HomemadeApple', 'Homemade Apple']]],
        ['钢笔书法', [['PinyonScript', 'Pinyon Script'], ['MrsSaintDelafield', 'Mrs Saint Delafield']]],
        ['衬线', [['EBGaramond', 'EB Garamond'], ['IMFellEnglish', 'IM Fell English'], ['OldStandard', 'Old Standard'], ['PlayfairDisplay', 'Playfair Display']]],
        ['哥特 · 模板字', [['UnifrakturMaguntia', 'Unifraktur'], ['StardosStencil', 'Stardos Stencil'], ['BlackOpsOne', 'Black Ops One']]],
        ['中文', [['NotoSerifSC', '思源宋体'], ['LXGWWenKai', '霞鹜文楷'], ['ZCOOLXiaoWei', '站酷小薇'], ['LongCang', '龙藏体'], ['MaShanZheng', '马善政毛笔'], ['ZhiMangXing', '志莽行书'], ['LiuJianMaoCao', '刘建毛草'], ['ZCOOLQingKe', '站酷庆科黄油体']]],
    ];
    const HAND = new Set(['Caveat', 'Kalam', 'ReenieBeanie', 'HomemadeApple', 'PinyonScript', 'MrsSaintDelafield']);
    const CJK = new Set(['NotoSerifSC', 'LXGWWenKai', 'ZCOOLXiaoWei', 'LongCang', 'MaShanZheng', 'ZhiMangXing', 'LiuJianMaoCao', 'ZCOOLQingKe']);
    // 字体栈会写进 style 属性，必须用单引号
    const fontStack = f => `'ev-${f}', ${CJK.has(f) ? '' : HAND.has(f) ? "'ev-LXGWWenKai', " : "'ev-NotoSerifSC', "}serif`;
    const ERA_FONT = { ancient: 'LXGWWenKai', 'age-of-sail': 'IMFellEnglish', '19th-century': 'PinyonScript', 'archive-era': 'SpecialElite', 'institution-era': 'CourierPrime', modern: 'Caveat' };
    const DARK_PAPER = new Set(['black-card', 'blueprint', 'carbon-paper']);
    const FILTERS = [['none', '原色'], ['copy', '黑白复印'], ['faded', '褪色泛黄'], ['cyan', '蓝晒'], ['news', '报纸']];
    const PROP_TABS = [['pin', '图钉'], ['clip', '夹具'], ['attach', '胶带火漆'], ['smallpaper', '小纸件']];
    const TABS = [['paper', '纸张'], ['frame', '相框'], ...PROP_TABS, ['mark', '标注'], ...(cfg.noWall ? [] : [['wall', '墙面']]), ['list', '清单']];
    // 手绘标注
    const MARK_INKS = [['#b3191f', '红笔'], ['#1d1c1a', '黑笔'], ['#2350a8', '蓝笔'], ['#d9a514', '黄笔'], ['#f1ece0', '白粉笔']];
    const MARK_TOOLS = [
        ['arrow', '箭头', { type: 'arrow', dash: false, bend: 0 }, 'line'],
        ['arrow-dash', '虚线箭头', { type: 'arrow', dash: true, bend: 0 }, 'line'],
        ['arrow-curve', '弧线箭头', { type: 'arrow', dash: false, bend: 0.34 }, 'line'],
        ['arrow-curve-dash', '虚线弧箭头', { type: 'arrow', dash: true, bend: 0.34 }, 'line'],
        ['arrow-both', '双头箭头', { type: 'arrow', dash: false, bend: 0, both: true }, 'line'],
        ['line', '线', { type: 'line', dash: false, bend: 0 }, 'line'],
        ['line-dash', '虚线', { type: 'line', dash: true, bend: 0 }, 'line'],
        ['line-curve', '弧线', { type: 'line', dash: false, bend: 0.3 }, 'line'],
        ['line-wave', '波浪线', { type: 'line', dash: false, bend: 0, wave: true }, 'line'],
        ['circle', '手绘圈', { type: 'circle', dash: false }, 'ring'],
        ['circle-dash', '虚线圈', { type: 'circle', dash: true }, 'ring'],
        ['box', '方框', { type: 'box', dash: false }, 'ring'],
        ['box-dash', '虚线框', { type: 'box', dash: true }, 'ring'],
        ...['q', 'ex', 'qe', 'qq', 'ok', 'no', 'ast', 'star', 'plus', 'eq', 'warn'].map(g => ['g-' + g, '', { type: 'glyph', g }, 'glyph']),
    ];
    const MARK_GROUPS = [['line', '箭头与线'], ['ring', '圈与框'], ['glyph', '符号']];
    const toolName = t => t[1] || (GLYPHS[t[2].g] || {}).name || '符号';
    const markName = m => {
        if (m.type === 'glyph')
            return (GLYPHS[m.g] || {}).name || '符号';
        if (m.type === 'circle')
            return m.dash ? '虚线圈' : '手绘圈';
        if (m.type === 'box')
            return m.dash ? '虚线框' : '方框';
        const curved = !!(m.bend || (m.pts && m.pts.length));
        if (m.type === 'line')
            return m.wave ? '波浪线' : (m.dash ? '虚线' : '') + (curved ? '弧线' : m.dash ? '' : '线');
        return m.both ? (m.dash ? '虚线双头箭头' : '双头箭头') : curved ? (m.dash ? '虚线弧箭头' : '弧线箭头') : (m.dash ? '虚线箭头' : '箭头');
    };
    const isLine = m => m.type === 'arrow' || m.type === 'line';
    const CN = {
        'pin-01-red': '红图钉', 'pin-02-yellow': '黄图钉', 'pin-03-blue': '蓝图钉', 'pin-04-white': '白图钉', 'pin-05-black': '黑图钉', 'pin-06-green': '绿图钉', 'pin-07-brass-dome': '黄铜圆钉', 'pin-08-chrome-dome': '镀铬圆钉', 'pin-09-brass-flat': '黄铜平头钉', 'pin-10-steel-flat': '钢平头钉', 'pin-11-rusty-flat': '锈平头钉', 'pin-12-flag-red': '红旗标针', 'pin-13-flag-white': '白旗标针', 'pin-14-pearl-red': '红珠针', 'pin-15-pearl-white': '白珠针', 'pin-16-dressmaker': '缝衣针',
        'clip-01-large-black-binder-clip': '大号黑长尾夹', 'clip-02-small-black-binder-clip': '小号黑长尾夹', 'clip-03-gold-binder-clip': '金色长尾夹', 'clip-04-silver-binder-clip': '银色长尾夹', 'clip-05-brass-bulldog-clip': '黄铜票夹', 'clip-06-silver-steel-paperclip': '银色回形针', 'clip-07-gold-paperclip': '金色回形针', 'clip-08-red-vinyl-coated-paperclip': '红色回形针', 'clip-09-blue-vinyl-coated-paperclip': '蓝色回形针', 'clip-10-jumbo-silver-paperclip': '特大回形针', 'clip-11-wooden-clothes-peg-clip-with-steel-sprin': '木头小夹子', 'clip-12-brass-two-prong-split-pin-paper-fastener': '黄铜两脚钉', 'clip-13-single-steel-staple': '订书钉', 'clip-14-steel-two-prong-file-fastener': '钢制文件夹扣', 'clip-15-copper-round-head-brad': '铜圆头钉', 'clip-16-black-bulldog-clip': '黑色票夹',
        'attach-01-short-torn-strip-of-beige-washi-tape': '米色和纸胶带', 'attach-02-short-torn-strip-of-brown-kraft-paper-ta': '牛皮纸胶带', 'attach-03-short-torn-strip-of-white-grid-patterned': '白格和纸胶带', 'attach-04-short-torn-strip-of-red-washi-tape': '红色和纸胶带', 'attach-05-short-strip-of-clear-glossy-cellophane-t': '透明胶带', 'attach-06-short-strip-of-frosted-matte-invisible-t': '磨砂隐形胶带', 'attach-07-red-sealing-wax-seal-with-blank-rosette': '红色火漆印', 'attach-08-black-sealing-wax-seal-with-blank-rosett': '黑色火漆印', 'attach-09-black-paper-photo-corner': '黑色相角', 'attach-10-kraft-paper-photo-corner': '牛皮纸相角', 'attach-11-white-paper-hole-reinforcement-ring': '白色补强圈', 'attach-12-loose-red-rubber-band': '红橡皮筋', 'attach-13-black-ink-fingerprint-on-a-tiny-scrap-of': '指纹纸片', 'attach-14-brown-coffee-cup-ring-stain-on-a-scrap-o': '咖啡杯印', 'attach-15-small-coil-of-red-cotton-string': '一卷红棉线', 'attach-16-torn-piece-of-cream-masking-tape': '美纹纸胶带',
        'smallpaper-01-square-yellow-sticky-note': '黄色便利贴', 'smallpaper-02-square-pink-sticky-note': '粉色便利贴', 'smallpaper-03-square-pale-blue-sticky-note': '浅蓝便利贴', 'smallpaper-04-kraft-luggage-tag-with-a-loop-of-string': '牛皮纸吊牌', 'smallpaper-05-round-white-label-sticker': '圆形白标签', 'smallpaper-06-red-ticket-stub-with-perforated-edge': '红色票根', 'smallpaper-07-blank-postage-stamp-with-perforated-edge': '空白邮票', 'smallpaper-08-white-barcode-label-sticker-with-only-ba': '条形码标签', 'smallpaper-09-torn-strip-of-ruled-notebook-paper': '笔记本纸条', 'smallpaper-10-torn-strip-of-yellowed-newsprint': '旧报纸条', 'smallpaper-11-manila-index-divider-tab': '索引页签', 'smallpaper-12-small-kraft-coin-envelope': '牛皮小信封', 'smallpaper-13-old-computer-punch-card-with-punched-rec': '打孔卡', 'smallpaper-14-red-embossed-label-maker-tape-strip': '压印标签条', 'smallpaper-15-cream-cinema-ticket': '电影票', 'smallpaper-16-torn-square-of-graph-paper': '方格纸片',
    };
    const $ = id => document.getElementById(id);
    const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls)
        e.className = cls; if (html != null)
        e.innerHTML = html; return e; };
    const clone = v => JSON.parse(JSON.stringify(v));
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const emptyDoc = () => ({ v: 1, seq: 1, items: [], pins: [], threads: [], marks: [], pinSize: 1, wall: { on: false, tex: 'wall-cork', lamp: true }, hidden: false });
    const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
    const EYE_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/><path d="M4 20 20 4"/></svg>';
    let app = null, cat = null, catById = new Map();
    const world = { doc: emptyDoc(), open: false, mode: 'select', tab: 'paper', sel: null, editing: null, armed: null, threadFrom: null, threadColor: 'red',
        markTool: null, markColor: '#b3191f', markW: 1, pinStyle: 'pin-01-red', cursor: null, picked: null,
        undo: [], redo: [], photos: sharedPhotos, ink: { font: 'SpecialElite', fs: 1, color: '#1f1d1b', manual: false },
        focusBlock: null, dirtyAll: true, pinK: 1, rotFlip: false };
    let S = world, board = null;
    const els = new Map(); // id → DOM（纸张、道具）
    const pinEls = new Map(); // id → DOM（图钉）
    let layer, papersEl, marksEl, handlesEl, threadCv, pinsEl, panel, bar, selBox, ghost, grain, fileInput, wallTop, wallBottom;
    /* ---------------- 数据 ---------------- */
    const items = () => S.doc.items, pins = () => S.doc.pins, threads = () => S.doc.threads, marks = () => S.doc.marks;
    const itemById = id => items().find(i => i.id === id);
    const pinById = id => pins().find(p => p.id === id);
    const markById = id => marks().find(m => m.id === id);
    const nid = p => p + (S.doc.seq++).toString(36);
    const maxZ = () => items().reduce((m, i) => Math.max(m, i.z || 0), 0);
    const assetOf = it => it.asset ? catById.get(it.asset) : null;
    const aspectOf = it => { if (it.kind === 'photo')
        return (it.pw || 4) / (it.ph || 3); const a = assetOf(it); return a ? a.w / a.h : 0.75; };
    const isSheet = it => it && (it.kind === 'paper' || it.kind === 'frame' || it.kind === 'photo');
    const isClip = it => it && it.kind === 'prop' && (assetOf(it) || {}).group === 'clip';
    const pinName = p => (catById.get(p.style) || {}).name || '图钉';
    let undoTokenSeq = 0;
    const undoTokens = [];
    function commit() {
        const token = ++undoTokenSeq;
        S.undo.push(JSON.stringify(S.doc));
        undoTokens.push(token);
        if (S.undo.length > 60) {
            S.undo.shift();
            undoTokens.shift();
        }
        S.redo.length = 0;
        return token;
    }
    function rollbackCommit(token) {
        if (token == null || !S.undo.length || !undoTokens.length) return false;
        if (undoTokens[undoTokens.length - 1] !== token) return false;
        S.undo.pop();
        undoTokens.pop();
        return true;
    }
    let saveT = 0;
    const persistNow = () => { if (cfg.persist)
        cfg.persist(S.doc);
    else if (app && app.persistEvidence)
        app.persistEvidence(); };
    function schedulePersist(delay) {
        clearTimeout(saveT);
        saveT = setTimeout(() => { saveT = 0; persistNow(); }, delay);
    }
    function flushPending() {
        if (!saveT) return;
        clearTimeout(saveT);
        saveT = 0;
        persistNow();
    }
    function cancelPending() {
        if (!saveT) return;
        clearTimeout(saveT);
        saveT = 0;
    }
    function changed(all) {
        if (all)
            S.dirtyAll = true;
        render();
        schedulePersist(700);
        renderList();
        notify();
    }
    function undo() {
        cancelActiveDrag();
        if (!S.undo.length)
            return;
        S.redo.push(JSON.stringify(S.doc));
        S.doc = normDoc(JSON.parse(S.undo.pop()));
        if (undoTokens.length) undoTokens.pop();
        afterRestore();
    }
    function redo() {
        cancelActiveDrag();
        if (!S.redo.length)
            return;
        S.undo.push(JSON.stringify(S.doc));
        undoTokens.push(++undoTokenSeq);
        S.doc = normDoc(JSON.parse(S.redo.pop()));
        afterRestore();
    }
    function afterRestore() { S.sel = null; exitEdit(true); clearDom(); changed(true); }
    const safeToken = (v, fb) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v)) ? v : fb;
    const safeColor = (v, fb) => (typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v)) ? v : fb;
    function unescBasic(s) {
        return String(s).replace(/&(lt|gt|quot|#39|apos|nbsp|amp);/gi, (m, k) => {
            const l = k.toLowerCase();
            return l === 'lt' ? '<' : l === 'gt' ? '>' : l === 'quot' ? '"' : (l === '#39' || l === 'apos') ? "'" : l === 'nbsp' ? ' ' : '&';
        });
    }
    // 离线纯字符串白名单清洗：仅允许 <br>、<s>、<span class="ev-redact">，不触发任何 DOM 解析或图片/脚本执行。
    function cleanHtmlString(raw) {
        if (typeof raw !== 'string' || !raw) return '';
        const cleaned = raw.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
        const out = [], stack = [];
        const re = /<\/?([a-zA-Z0-9]+)\b([^>]*)>/g;
        let last = 0, m;
        while ((m = re.exec(cleaned))) {
            if (m.index > last) out.push(esc(unescBasic(cleaned.slice(last, m.index))));
            last = re.lastIndex;
            const full = m[0], isClose = full[1] === '/', tag = m[1].toUpperCase(), attrs = m[2] || '';
            if (!isClose) {
                if (tag === 'BR') out.push('<br>');
                else if (tag === 'DIV' || tag === 'P') { if (out.length && out[out.length - 1] !== '<br>') out.push('<br>'); }
                else if (tag === 'S' || tag === 'STRIKE') { stack.push('s'); out.push('<s>'); }
                else if (tag === 'SPAN' && /\bclass\s*=\s*(?:"[^"]*\bev-redact\b[^"]*"|'[^']*\bev-redact\b[^']*')/i.test(attrs)) {
                    stack.push('span'); out.push('<span class="ev-redact">');
                }
            } else if ((tag === 'S' || tag === 'STRIKE') && stack[stack.length - 1] === 's') {
                stack.pop(); out.push('</s>');
            } else if (tag === 'SPAN' && stack[stack.length - 1] === 'span') {
                stack.pop(); out.push('</span>');
            }
        }
        if (last < cleaned.length) out.push(esc(unescBasic(cleaned.slice(last))));
        while (stack.length) out.push(stack.pop() === 's' ? '</s>' : '</span>');
        return out.join('').replace(/(<br>)+$/, '');
    }
    function normDoc(d) {
        if (!d || typeof d !== 'object' || Array.isArray(d)) return emptyDoc();
        d.v = 1;
        d.seq = Number.isFinite(d.seq) && d.seq >= 1 ? Math.floor(d.seq) : 1;
        d.items = Array.isArray(d.items) ? d.items.filter(it => it && typeof it === 'object') : [];
        for (const it of d.items) {
            it.id = safeToken(it.id, 'i' + (d.seq++).toString(36));
            it.x = Number.isFinite(+it.x) ? +it.x : 0;
            it.y = Number.isFinite(+it.y) ? +it.y : 0;
            it.h = Number.isFinite(+it.h) && +it.h > 0 ? +it.h : 40;
            it.r = Number.isFinite(+it.r) ? +it.r : 0;
            it.z = Number.isFinite(+it.z) ? +it.z : 0;
            if (it.asset != null) it.asset = safeToken(it.asset, '');
            if (it.on != null) it.on = safeToken(it.on, null);
            if (Array.isArray(it.binds)) it.binds = it.binds.map(b => safeToken(b, '')).filter(Boolean);
            else delete it.binds;
            if (it.photo && typeof it.photo === 'object') {
                const pid = safeToken(it.photo.id, '');
                if (!pid) {
                    delete it.photo;
                } else {
                    it.photo.id = pid;
                    it.photo.filter = safeToken(it.photo.filter, 'none');
                }
            }
            if (Array.isArray(it.blocks)) {
                const validBlocks = [];
                for (const b of it.blocks) {
                    if (!b || typeof b !== 'object') continue;
                    if (b.type === 'photo') {
                        const bp = safeToken(b.photo, '');
                        if (!bp) continue;
                        b.photo = bp;
                        b.filter = safeToken(b.filter, 'none');
                        b.border = b.border === 'none' ? 'none' : undefined;
                    } else {
                        b.html = cleanHtmlString(b.html);
                        b.font = safeToken(b.font, 'SpecialElite');
                        b.color = safeColor(b.color, '#1f1d1b');
                    }
                    b.x = Number.isFinite(+b.x) ? +b.x : 0.1;
                    b.y = Number.isFinite(+b.y) ? +b.y : 0.1;
                    b.w = Number.isFinite(+b.w) ? +b.w : 0.6;
                    b.r = Number.isFinite(+b.r) ? +b.r : 0;
                    if (b.fs !== undefined) b.fs = Number.isFinite(+b.fs) ? +b.fs : 1;
                    validBlocks.push(b);
                }
                it.blocks = validBlocks;
            } else {
                it.blocks = [];
            }
        }
        d.pins = Array.isArray(d.pins) ? d.pins.filter(p => p && typeof p === 'object' && Number.isFinite(+p.x) && Number.isFinite(+p.y)) : [];
        for (const p of d.pins) {
            p.id = safeToken(p.id, 'p' + (d.seq++).toString(36));
            p.style = safeToken(p.style, 'pin-01-red');
            p.x = +p.x; p.y = +p.y;
            p.on = p.on ? safeToken(p.on, null) : null;
            p.size = Number.isFinite(+p.size) && +p.size > 0 ? clamp(+p.size, 0.2, 5) : 1;
            p.label = typeof p.label === 'string' ? p.label.slice(0, 500) : '';
        }
        d.threads = Array.isArray(d.threads) ? d.threads.filter(t => t && typeof t === 'object') : [];
        for (const t of d.threads) {
            t.id = safeToken(t.id, 't' + (d.seq++).toString(36));
            t.a = safeToken(t.a, '');
            t.b = safeToken(t.b, '');
            t.color = Object.hasOwn(THREAD, t.color) ? t.color : 'red';
            if (t.label !== undefined) t.label = typeof t.label === 'string' ? t.label.slice(0, 500) : '';
        }
        d.marks = Array.isArray(d.marks) ? d.marks.filter(m => m && typeof m === 'object' && Number.isFinite(+m.x1) && Number.isFinite(+m.y1) && Number.isFinite(+m.x2) && Number.isFinite(+m.y2)) : [];
        for (const m of d.marks) {
            m.id = safeToken(m.id, 'm' + (d.seq++).toString(36));
            m.color = safeColor(m.color, '#b3191f');
            m.x1 = +m.x1; m.y1 = +m.y1; m.x2 = +m.x2; m.y2 = +m.y2;
            if (Array.isArray(m.pts)) m.pts = m.pts.filter(q => Array.isArray(q) && q.length >= 2 && Number.isFinite(+q[0]) && Number.isFinite(+q[1])).map(q => [+q[0], +q[1]]);
            else delete m.pts;
        }
        d.pinSize = Number.isFinite(+d.pinSize) && +d.pinSize > 0 ? +d.pinSize : 1;
        const rawWall = d.wall && typeof d.wall === 'object' ? d.wall : {};
        d.wall = { on: !!rawWall.on, tex: safeToken(rawWall.tex, 'wall-cork'), lamp: rawWall.lamp !== false };
        if (d.towns && typeof d.towns === 'object' && !Array.isArray(d.towns)) {
            const cleanTowns = {};
            for (const [tk, tv] of Object.entries(d.towns)) {
                if (tk === '__proto__' || tk === 'constructor' || tk === 'prototype') continue;
                if (tv && typeof tv === 'object' && !Array.isArray(tv)) cleanTowns[tk] = normDoc(tv);
            }
            d.towns = cleanTowns;
        } else {
            delete d.towns;
        }
        return d;
    }
    // 同一叠：被夹子夹在一起的纸（连同夹子），贴在它们上面的东西，以及钉在它们上面的图钉
    function groupOf(it) {
        const set = new Set([it.id, ...(it.binds || [])]);
        let grew = true;
        while (grew) {
            grew = false;
            for (const c of items())
                if (c.binds && c.binds.some(b => set.has(b)))
                    for (const b of [...c.binds, c.id])
                        if (!set.has(b) && itemById(b)) {
                            set.add(b);
                            grew = true;
                        }
        }
        for (const d of items())
            if (d.on && set.has(d.on))
                set.add(d.id);
        const pinSet = new Set(pins().filter(p => p.on && set.has(p.on)).map(p => p.id));
        return { items: [...set].map(itemById).filter(Boolean), pins: [...pinSet].map(pinById) };
    }
    function deleteItem(it) {
        const g = new Set([it.id]);
        for (const d of items())
            if (d.on === it.id)
                g.add(d.id);
        S.doc.items = items().filter(i => !g.has(i.id));
        for (const c of items())
            if (c.binds) {
                c.binds = c.binds.filter(b => !g.has(b));
                if (!c.binds.length)
                    delete c.binds;
            }
        for (const p of pins())
            if (p.on && g.has(p.on))
                p.on = null;
    }
    function deletePin(p) { S.doc.pins = pins().filter(x => x !== p); S.doc.threads = threads().filter(t => t.a !== p.id && t.b !== p.id); if (S.threadFrom === p.id)
        S.threadFrom = null; }
    /* ---------------- 照片存储（桌面原生优先写 photos KV，兼容浏览器 IndexedDB，导出时打进世界文件） ---------------- */
    const photoDb = (() => {
        const open = () => G0.WorldStore.openDb('planet-evidence-1', 1, 'photos');
        const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('photos', mode), q = fn(t.objectStore('photos')); t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error || Error('照片存储中断')); }));
        const getRepo = async () => {
            const repo = G0.WorldRepository;
            if (!repo || typeof repo.detectNative !== 'function') return null;
            return await repo.detectNative().catch(() => false) ? repo : null;
        };
        const decodeNativePhoto = (raw) => {
            if (typeof raw !== 'string' || !raw) return null;
            if (raw.startsWith('data:')) return raw;
            try {
                const parsed = JSON.parse(raw);
                return typeof parsed === 'string' ? parsed : null;
            } catch (_) {
                return null;
            }
        };
        const readState = async (k) => {
            const repo = await getRepo();
            let nativeTransientError = false;
            if (repo) {
                try {
                    const nativeRaw = await repo.nativeGetKV('photos', k);
                    const decoded = decodeNativePhoto(nativeRaw);
                    if (decoded) return { value: decoded, definitiveMissing: false };
                } catch (_) {
                    nativeTransientError = true;
                }
            }
            try {
                const v = await tx('readonly', s => s.get(k));
                if (typeof v === 'string') return { value: v, definitiveMissing: false };
                return { value: null, definitiveMissing: !nativeTransientError };
            } catch (_) {
                return { value: null, definitiveMissing: false };
            }
        };
        const assertRepoWritable = async () => {
            const repo = G0.WorldRepository;
            if (repo && typeof repo.assertWritable === 'function') await repo.assertWritable();
        };
        return {
            readState,
            get: async (k) => (await readState(k)).value,
            put: async (k, v) => {
                await assertRepoWritable();
                const repo = await getRepo();
                if (repo) {
                    const ok = await repo.nativePutKV('photos', k, JSON.stringify(v));
                    if (!ok) return null;
                    await tx('readwrite', s => s.put(v, k)).catch(() => null);
                    return k;
                }
                return tx('readwrite', s => s.put(v, k)).then(() => k).catch(() => null);
            },
            del: async (k) => {
                await assertRepoWritable();
                const repo = await getRepo();
                if (repo) {
                    const okNative = await repo.nativeDeleteKV('photos', k);
                    if (!okNative) return false;
                    await tx('readwrite', s => s.delete(k)).catch(() => false);
                    return true;
                }
                return tx('readwrite', s => s.delete(k)).then(() => true).catch(() => false);
            },
            list: async () => {
                const keys = new Set();
                const repo = await getRepo();
                if (repo) {
                    for (const k of await repo.nativeListKV('photos').catch(() => [])) keys.add(String(k));
                }
                for (const k of await tx('readonly', s => s.getAllKeys()).then((v) => Array.isArray(v) ? v.map(String) : []).catch(() => [])) keys.add(k);
                return [...keys];
            },
        };
    })();
    if (typeof window !== 'undefined') window.__planetEvidencePhotoDb = photoDb;
    const refreshPhotoSelf = () => { S.dirtyAll = true; render(); };
    function photoUrl(id, cb) {
        if (!id)
            return '';
        const cached = S.photos.get(id);
        if (cached)
            return cached;
        if (missingPhotos.has(id))
            return '';
        const notifySelf = cb ? () => { S.dirtyAll = true; render(); cb(); } : refreshPhotoSelf;
        let waiters = pendingPhotos.get(id);
        if (waiters) {
            waiters.add(notifySelf);
            return '';
        }
        waiters = new Set([notifySelf]);
        pendingPhotos.set(id, waiters);
        photoDb.readState(id).then(({ value: v, definitiveMissing }) => {
            const list = pendingPhotos.get(id);
            pendingPhotos.delete(id);
            if (v) {
                missingPhotos.delete(id);
                S.photos.set(id, v);
                if (list) for (const fn of list) try { fn(); } catch (_) { }
            } else if (definitiveMissing) {
                missingPhotos.add(id);
            }
        });
        return '';
    }
    function photoIds() {
        const ids = new Set();
        for (const it of items()) {
            if (it.photo?.id)
                ids.add(it.photo.id);
            for (const b of it.blocks || [])
                if (b.type === 'photo' && b.photo)
                    ids.add(b.photo);
        }
        return [...ids];
    }
    const MAX_PHOTO_BYTES = 25 * 1024 * 1024;
    async function readPhoto(file) {
        if (file && Number.isFinite(file.size) && file.size > MAX_PHOTO_BYTES)
            throw new Error('图片文件超过 25 MB 上限，请压缩后再添加');
        const url = await new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => typeof r.result === 'string' ? res(r.result) : rej(new Error('无法读取这张图片'));
            r.onerror = () => rej(r.error);
            r.readAsDataURL(file);
        });
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('无法读取这张图片')); i.src = url; });
        if (!(img.naturalWidth >= 1 && img.naturalHeight >= 1))
            throw new Error('图片缺少有效像素尺寸，无法导入');
        const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
        let c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        const cx = c.getContext('2d', { willReadFrequently: true });
        cx.drawImage(img, 0, 0, c.width, c.height);
        // 带透明的图（抠好的 PNG）：保留透明，裁掉四周的空白
        let alpha = false;
        if (!/jpe?g/i.test(file.type)) {
            const d = cx.getImageData(0, 0, c.width, c.height).data;
            let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1, see = 0;
            for (let y = 0; y < c.height; y++)
                for (let x = 0; x < c.width; x++) {
                    const A = d[(y * c.width + x) * 4 + 3];
                    if (A < 250)
                        see++;
                    if (A > 8) {
                        if (x < x0)
                            x0 = x;
                        if (x > x1)
                            x1 = x;
                        if (y < y0)
                            y0 = y;
                        if (y > y1)
                            y1 = y;
                    }
                }
            if (x1 < 0)
                throw new Error('这张图片是全透明的');
            alpha = see > c.width * c.height * 0.004;
            if (alpha && (x0 > 0 || y0 > 0 || x1 < c.width - 1 || y1 < c.height - 1)) {
                const pad = 2, t = document.createElement('canvas');
                t.width = x1 - x0 + 1 + pad * 2;
                t.height = y1 - y0 + 1 + pad * 2;
                t.getContext('2d').drawImage(c, x0 - pad, y0 - pad, t.width, t.height, 0, 0, t.width, t.height);
                c = t;
            }
        }
        let data = c.toDataURL('image/webp', alpha ? 0.9 : 0.84);
        if (!data.startsWith('data:image/webp'))
            data = alpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.86);
        const id = 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        if (await photoDb.put(id, data) !== id)
            throw new Error('照片保存失败（浏览器存储空间可能不足），图片未添加：' + file.name);
        missingPhotos.delete(id);
        S.photos.set(id, data);
        return { id, w: c.width, h: c.height, alpha };
    }
    /* ---------------- 视图换算 ---------------- */
    const stageEl = () => cfg.stage ? cfg.stage() : $('stage');
    const M = () => board || (cfg.map ? cfg.map() : app && app.map);
    const worldW = () => board ? 1e9 : cfg.W || app.data.W;
    function view() { const m = M(); return m && app.data ? { m, v: m.view, W: worldW(), cx: (m.vw / 2 - m.view.x) / m.view.s } : null; }
    function wrapK(V, gx) { return Math.round((V.cx - gx) / V.W); }
    function toScreen(V, gx, gy, k) { if (k === undefined)
        k = wrapK(V, gx); return [V.v.x + (gx + k * V.W) * V.v.s, V.v.y + gy * V.v.s]; }
    function toGrid(sx, sy) { const V = view(); return [(sx - V.v.x) / V.v.s, (sy - V.v.y) / V.v.s]; }
    function stageXY(e) { const r = M().cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    const normX = x => { if (board || cfg.W) return x; const W = app.data.W; return ((x % W) + W) % W; };
    /* ---------------- 手绘笔迹（按 id+seed 定种子：同一笔每次画出来都一样；var 决定这一笔的手势） ---------------- */
    const hash = s => { let x = 2166136261; for (let i = 0; i < s.length; i++)
        x = Math.imul(x ^ s.charCodeAt(i), 16777619); return x >>> 0; };
    function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    const pd = pts => pts.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join('');
    // 把一条笔迹切成长短不一的虚线段，像手一笔一笔点出来的
    function dashify(pts, r, u) {
        const out = [];
        let on = true, cur = [pts[0]], left = (9 + r() * 7) * u;
        for (let i = 1; i < pts.length; i++) {
            let x0 = pts[i - 1][0], y0 = pts[i - 1][1];
            const x1 = pts[i][0], y1 = pts[i][1];
            let seg = Math.hypot(x1 - x0, y1 - y0);
            while (seg >= left) {
                const f = left / seg;
                x0 += (x1 - x0) * f;
                y0 += (y1 - y0) * f;
                seg -= left;
                if (on) {
                    cur.push([x0, y0]);
                    out.push(cur);
                    cur = null;
                }
                else
                    cur = [[x0, y0]];
                on = !on;
                left = on ? (9 + r() * 7) * u : (5.5 + r() * 4) * u;
            }
            left -= seg;
            if (on && cur)
                cur.push([x1, y1]);
        }
        if (on && cur && cur.length > 1)
            out.push(cur);
        return out;
    }
    // 穿过各节点的平滑曲线（Catmull-Rom）
    const crAt = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return [0, 1].map(k => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)); };
    function spline(Q, step) {
        if (Q.length < 3) {
            const L = Math.hypot(Q[1][0] - Q[0][0], Q[1][1] - Q[0][1]), n = clamp(Math.round(L / step), 2, 160), out = [];
            for (let i = 0; i <= n; i++)
                out.push([Q[0][0] + (Q[1][0] - Q[0][0]) * i / n, Q[0][1] + (Q[1][1] - Q[0][1]) * i / n]);
            return out;
        }
        const out = [];
        for (let i = 0; i < Q.length - 1; i++) {
            const p0 = Q[i - 1] || Q[i], p1 = Q[i], p2 = Q[i + 1], p3 = Q[i + 2] || Q[i + 1], n = clamp(Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step), 3, 90);
            for (let j = 0; j < n; j++)
                out.push(crAt(p0, p1, p2, p3, j / n));
        }
        out.push(Q[Q.length - 1].slice());
        return out;
    }
    const quadPts = (a, c, b, n) => { const o = []; for (let i = 0; i <= n; i++) {
        const t = i / n, s = 1 - t;
        o.push([s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]]);
    } return o; };
    // 沿法线加手抖：amp 振幅，waves 沿全长起伏的次数；env 让两头不抖
    function wobble(pts, amp, waves, ph, env = true) {
        let L = 0;
        const acc = [0];
        for (let i = 1; i < pts.length; i++) {
            L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
            acc.push(L);
        }
        return pts.map((p, i) => {
            const A = pts[Math.max(0, i - 1)], B = pts[Math.min(pts.length - 1, i + 1)], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, t = acc[i] / (L || 1);
            const o = amp * Math.sin(t * waves + ph) * (env ? Math.sin(t * Math.PI) : 1);
            return [p[0] - dy / l * o, p[1] + dx / l * o];
        });
    }
    // 箭头/线的骨架：起点 P1 → 节点 → 终点 P2（屏幕坐标）
    function linePath(m, Q, u, r, jit = 2.2, step = 5) {
        const j = () => (r() - 0.5) * jit * u;
        const a = [Q[0][0] + j(), Q[0][1] + j()], b = [Q[Q.length - 1][0] + j() * 0.4, Q[Q.length - 1][1] + j() * 0.4];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        let base;
        if (Q.length > 2)
            base = spline([a, ...Q.slice(1, -1), b], step);
        else {
            // 直线也带一点手腕的弧度，每一笔弯向不同
            const bow = m.bend ? 0 : ((((m.var || 0) * 7) % 5) - 2) * 0.03;
            const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, bend = (m.bend || 0) + bow + (r() - 0.5) * 0.05;
            base = quadPts(a, [(a[0] + b[0]) / 2 + nx * bend * L, (a[1] + b[1]) / 2 + ny * bend * L], b, Math.max(12, Math.min(m.wave ? 320 : 110, Math.round(L / step))));
        }
        return base;
    }
    // 拖节点用：一段一段的中点（不带手抖）
    function lineMids(m, Q) {
        if (Q.length === 2) {
            const a = Q[0], b = Q[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, bend = m.bend || 0;
            return [[(a[0] + b[0]) / 2 - (b[1] - a[1]) / L * bend * L / 2, (a[1] + b[1]) / 2 + (b[0] - a[0]) / L * bend * L / 2]];
        }
        const out = [];
        for (let i = 0; i < Q.length - 1; i++)
            out.push(crAt(Q[i - 1] || Q[i], Q[i], Q[i + 1], Q[i + 2] || Q[i + 1], 0.5));
        return out;
    }
    // 箭头头部的五种画法
    function arrowHead(tipP, backP, L, u, r, style) {
        let hx = tipP[0] - backP[0], hy = tipP[1] - backP[1];
        const hl0 = Math.hypot(hx, hy) || 1;
        hx /= hl0;
        hy /= hl0;
        const tip = [tipP[0] + (r() - 0.5) * u, tipP[1] + (r() - 0.5) * u];
        const hl = clamp(L * 0.24, 9 * u, 26 * u) * (0.72 + r() * 0.7), spread = 0.32 + r() * 0.4;
        const end = (ang, len) => { const ca = Math.cos(ang), sa = Math.sin(ang); return [tip[0] - (hx * ca - hy * sa) * len, tip[1] - (hx * sa + hy * ca) * len]; };
        const bow = (p, q) => [(p[0] + q[0]) / 2 + (r() - 0.5) * 1.6 * u, (p[1] + q[1]) / 2 + (r() - 0.5) * 1.6 * u];
        const barb = (ang, len) => { const e = end(ang, len); return [e, bow(e, tip), tip.slice()]; };
        if (style === 1) {
            const e1 = end(spread, hl), e2 = end(-spread * (0.9 + r() * 0.2), hl * (0.9 + r() * 0.2));
            return [[e1, bow(e1, tip), tip, bow(tip, e2), e2]];
        }
        if (style === 2) {
            const e1 = end(spread * 0.85, hl * 0.85), e2 = end(-spread * 0.85, hl * 0.85);
            return [[tip, e1, bow(e1, e2), e2, [tip[0] + hx * 1.5 * u, tip[1] + hy * 1.5 * u]]];
        }
        if (style === 3)
            return [barb(spread * 0.8, hl * 1.15), barb(-spread * 1.25, hl * 0.6)];
        if (style === 4) {
            const k = hl * 0.42, t2 = [tip[0] - hx * k, tip[1] - hy * k];
            const e1 = end(spread, hl * 0.8), e2 = end(-spread, hl * 0.8);
            return [[e1, tip, e2], [[e1[0] - hx * k, e1[1] - hy * k], t2, [e2[0] - hx * k, e2[1] - hy * k]]];
        }
        return [barb(spread, hl), barb(-spread * (0.95 + r() * 0.1), hl * (0.92 + r() * 0.16))];
    }
    // 一笔箭头或线 → 笔画
    function lineMark(m, Q, u, r) {
        const v = m.var || 0, shaftStyle = v % 4, headStyle = Math.floor(v / 4) % 5;
        let base = linePath(m, Q, u, r, 2.2, m.wave ? 2 : 5);
        const L = Math.hypot(base[base.length - 1][0] - base[0][0], base[base.length - 1][1] - base[0][1]) || 1;
        let total = 0;
        for (let i = 1; i < base.length; i++)
            total += Math.hypot(base[i][0] - base[i - 1][0], base[i][1] - base[i - 1][1]);
        const ph = r() * 6.28, wob = Math.min((shaftStyle === 3 ? 3.6 : 2.4) * u, total * 0.014);
        let shaft = m.wave ? wobble(base, 3.6 * u * (0.8 + r() * 0.5), total / ((24 + r() * 10) * u) * 6.283, ph, false) : wobble(base, wob, 5 + (shaftStyle === 3 ? 4 : 0), ph);
        const strokes = [];
        if (m.dash)
            strokes.push(...dashify(shaft, r, u));
        else
            strokes.push(shaft);
        if (!m.dash && shaftStyle === 1 && shaft.length > 8) { // 回笔描一道：一段稍偏一点的第二笔
            const i0 = Math.floor(shaft.length * (0.05 + r() * 0.15)), i1 = Math.floor(shaft.length * (0.55 + r() * 0.3));
            strokes.push(wobble(shaft.slice(i0, i1).map(([x, y]) => [x + (r() - 0.5) * 0.6 * u, y + 1.1 * u]), 1.2 * u, 3, r() * 6));
        }
        if (shaftStyle === 2 && shaft.length > 4) { // 起笔带个小勾
            const a = shaft[0], b = shaft[Math.min(shaft.length - 1, 3)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, s = (r() < 0.5 ? 1 : -1) * (4 + r() * 3) * u;
            strokes.push([[a[0] - dy / l * s - dx / l * 2 * u, a[1] + dx / l * s - dy / l * 2 * u], a]);
        }
        if (m.type === 'arrow') {
            const n = shaft.length - 1, back = Math.max(2, Math.round(n * 0.08));
            strokes.push(...arrowHead(shaft[n], shaft[Math.max(0, n - back)], L, u, r, headStyle));
            if (m.both)
                strokes.push(...arrowHead(shaft[0], shaft[Math.min(n, back)], L, u, r, headStyle));
        }
        return { hit: shaft, strokes };
    }
    function circleMark(m, P1, P2, u, r) {
        const cx = (P1[0] + P2[0]) / 2, cy = (P1[1] + P2[1]) / 2, rx = Math.max(4, Math.abs(P2[0] - P1[0]) / 2), ry = Math.max(4, Math.abs(P2[1] - P1[1]) / 2);
        const v = m.dash ? ((m.var || 0) % 2) * 3 : (m.var || 0) % 5;
        // 0 一圈收尾重叠  1 绕两圈  2 没合拢、尾巴甩出去  3 歪蛋形  4 潦草一圈半
        const turns = v === 1 ? 2.05 + r() * 0.2 : v === 4 ? 1.45 + r() * 0.25 : v === 2 ? 0.93 + r() * 0.04 : 1;
        const th0 = -Math.PI * 0.72 + (r() - 0.5) * 0.9, total = Math.PI * 2 * turns + (m.dash || v === 2 || v >= 1 && v !== 3 ? 0.06 : 0.32 + r() * 0.38), tilt = (r() - 0.5) * (v === 3 ? 0.4 : 0.14);
        const p1 = r() * 6.28, p2 = r() * 6.28, grow = m.dash ? 0.02 : v === 1 ? 0.07 + r() * 0.05 : v === 4 ? 0.1 + r() * 0.06 : 0.05 + r() * 0.05;
        const h2 = v === 3 ? 0.07 + r() * 0.04 : v === 4 ? 0.05 : 0.03, h3 = v === 3 ? 0.05 : 0.016;
        const n = clamp(Math.round(Math.PI * (rx + ry) / 4 * turns), 36, 320), pts = [];
        for (let i = 0; i <= n; i++) {
            const t = i / n, th = th0 + total * t, f = 1 + h2 * Math.sin(2 * th + p1) + h3 * Math.sin(3 * th + p2) + grow * (t - 0.5);
            const ex = rx * f * Math.cos(th), ey = ry * f * Math.sin(th);
            pts.push([cx + ex * Math.cos(tilt) - ey * Math.sin(tilt), cy + ex * Math.sin(tilt) + ey * Math.cos(tilt)]);
        }
        const strokes = m.dash ? dashify(pts, r, u) : [pts];
        if (v === 2) {
            const a = pts[pts.length - 1], b = pts[pts.length - 4], dx = a[0] - b[0], dy = a[1] - b[1], l = Math.hypot(dx, dy) || 1, k = (8 + r() * 8) * u;
            strokes[0] = pts.concat([[a[0] + dx / l * k + (cx < a[0] ? 1 : -1) * k * 0.4, a[1] + dy / l * k + (cy < a[1] ? 1 : -1) * k * 0.4]]);
        }
        return { hit: pts, strokes };
    }
    function boxMark(m, P1, P2, u, r) {
        const x0 = Math.min(P1[0], P2[0]), x1 = Math.max(P1[0], P2[0]), y0 = Math.min(P1[1], P2[1]), y1 = Math.max(P1[1], P2[1]), v = (m.var || 0) % 3;
        const j = () => (r() - 0.5) * 3 * u, o = () => (2 + r() * 6) * u;
        const C = [[x0 + j(), y0 + j()], [x1 + j(), y0 + j()], [x1 + j(), y1 + j()], [x0 + j(), y1 + j()]];
        const edge = (A, B, ext) => { const dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, e0 = ext ? o() : 0, e1 = ext ? o() : 0; return wobble(spline([[A[0] - dx / l * e0, A[1] - dy / l * e0], [B[0] + dx / l * e1, B[1] + dy / l * e1]], 6), Math.min(1.8 * u, l * 0.02), 3 + r() * 3, r() * 6); };
        let strokes;
        if (v === 1) { // 一笔绕一圈，最后一边多拖一截
            const ring = [];
            for (let i = 0; i < 5; i++) {
                const A = C[i % 4], B = C[(i + 1) % 4];
                const s = edge(A, B, false);
                ring.push(...(i === 4 ? s.slice(0, Math.ceil(s.length * (0.2 + r() * 0.25))) : s));
            }
            strokes = [ring];
        }
        else
            strokes = [0, 1, 2, 3].map(i => edge(C[i], C[(i + 1) % 4], true));
        if (v === 2)
            strokes.push(edge([C[0][0] + 1.5 * u, C[0][1] + 1.4 * u], [C[1][0] - r() * 10 * u, C[1][1] + 1.6 * u], false));
        const hit = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
        if (m.dash)
            strokes = strokes.flatMap(s => dashify(s, r, u));
        return { hit, strokes, area: true };
    }
    const STAR = Array.from({ length: 6 }, (_, k) => { const a = -Math.PI / 2 + k * Math.PI * 4 / 5; return [0.5 + 0.47 * Math.cos(a), 0.55 + 0.47 * Math.sin(a)]; });
    const QM = [['c', [0.18, 0.3], [0.27, 0.11], [0.5, 0.04], [0.73, 0.11], [0.79, 0.28], [0.66, 0.43], [0.52, 0.55], [0.5, 0.73]]];
    const sub = (strokes, x0, w) => strokes.map(s => s.map((p) => p === 'c' ? p : [x0 + p[0] * w, p[1]]));
    const GLYPHS = {
        q: { name: '问号', ratio: 0.62, s: QM, dots: [[0.5, 0.92]] },
        ex: { name: '感叹号', ratio: 0.3, s: [[[0.5, 0.04], [0.5, 0.7]]], dots: [[0.5, 0.92]], twin: true },
        qe: { name: '问叹号', ratio: 0.95, s: sub(QM, 0, 0.62).concat([[[0.82, 0.04], [0.82, 0.7]]]), dots: [[0.31, 0.92], [0.82, 0.92]] },
        qq: { name: '双问号', ratio: 1.15, s: sub(QM, 0, 0.5).concat(sub(QM, 0.5, 0.5)), dots: [[0.25, 0.92], [0.75, 0.92]] },
        ok: { name: '勾', ratio: 1.1, s: [[[0.05, 0.56], [0.36, 0.9], [0.95, 0.06]]] },
        no: { name: '叉', ratio: 1, s: [[[0.12, 0.1], [0.88, 0.9]], [[0.86, 0.12], [0.14, 0.88]]], twin: true },
        ast: { name: '星号', ratio: 1, s: [[[0.5, 0.06], [0.5, 0.94]], [[0.12, 0.28], [0.88, 0.72]], [[0.88, 0.28], [0.12, 0.72]]] },
        star: { name: '五角星', ratio: 1.05, s: [STAR] },
        plus: { name: '加号', ratio: 1, s: [[[0.5, 0.08], [0.5, 0.92]], [[0.08, 0.5], [0.92, 0.5]]] },
        eq: { name: '等号', ratio: 1.3, s: [[[0.08, 0.36], [0.92, 0.34]], [[0.08, 0.66], [0.92, 0.64]]] },
        warn: { name: '警示', ratio: 1.12, s: [[[0.5, 0.04], [0.96, 0.93], [0.04, 0.94], [0.54, 0.02]], [[0.5, 0.34], [0.5, 0.68]]], dots: [[0.5, 0.82]] },
    };
    function glyphMark(m, P1, P2, u, r) {
        const G = GLYPHS[m.g] || GLYPHS.q, v = m.var || 0;
        const bx0 = Math.min(P1[0], P2[0]), by0 = Math.min(P1[1], P2[1]), bw = Math.max(6, Math.abs(P2[0] - P1[0])), bh = Math.max(6, Math.abs(P2[1] - P1[1]));
        let W = bw, H = bw / G.ratio;
        if (H > bh) {
            H = bh;
            W = bh * G.ratio;
        }
        const X0 = bx0 + (bw - W) / 2, Y0 = by0 + (bh - H) / 2, cx = X0 + W / 2, cy = Y0 + H / 2;
        const slant = (r() - 0.35) * 0.32, rot = (r() - 0.5) * 0.22, jit = 0.02 + r() * 0.03, ca = Math.cos(rot), sa = Math.sin(rot);
        const map = ([x, y]) => { const px = (x - 0.5) * W - (y - 0.5) * H * slant, py = (y - 0.5) * H; return [cx + px * ca - py * sa, cy + px * sa + py * ca]; };
        const jp = (p) => [p[0] + (r() - 0.5) * 2 * jit, p[1] + (r() - 0.5) * 2 * jit];
        const strokes = [];
        for (const s0 of G.s) {
            const curve = s0[0] === 'c', pts = (curve ? s0.slice(1) : s0).map(p => map(jp(p)));
            let line;
            if (curve)
                line = spline(pts, 4);
            else {
                line = [];
                for (let i = 0; i < pts.length - 1; i++) {
                    const seg = spline([pts[i], pts[i + 1]], 5);
                    line.push(...(i ? seg.slice(1) : seg));
                }
            }
            let tot = 0;
            for (let i = 1; i < line.length; i++)
                tot += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
            line = wobble(line, Math.min(1.4 * u, tot * 0.02), 3 + r() * 4, r() * 6);
            strokes.push(line);
            if (G.twin && v % 3 === 1)
                strokes.push(line.map(([x, y], i) => [x + (0.9 + r() * 0.3) * u, y + (i / line.length - 0.5) * 1.2 * u])); // 描粗一道
        }
        for (const d of G.dots || []) { // 点：一个拧了一下的小圈
            const [dx, dy] = map(jp(d)), rad = Math.max(1.2 * u, Math.min(W, H) * (0.035 + r() * 0.02)), ring = [], a0 = r() * 6.28;
            for (let i = 0; i <= 12; i++) {
                const a = a0 + i / 12 * Math.PI * 2.3, k = 1 - i / 30;
                ring.push([dx + Math.cos(a) * rad * k, dy + Math.sin(a) * rad * k]);
            }
            strokes.push(ring);
        }
        return { hit: [[bx0, by0], [bx0 + bw, by0], [bx0 + bw, by0 + bh], [bx0, by0 + bh], [bx0, by0]], strokes, area: true };
    }
    // 一笔标注 → { hit: 用来点选的路径, strokes: 可见笔画, area: 点框内任何地方都能选中 }
    function markPaths(m, P1, P2, u, nodes) {
        const r = rng(hash(m.id) ^ (m.seed || 0));
        if (m.type === 'arrow' || m.type === 'line')
            return lineMark(m, [P1, ...(nodes || []), P2], u, r);
        if (m.type === 'box')
            return boxMark(m, P1, P2, u, r);
        if (m.type === 'glyph')
            return glyphMark(m, P1, P2, u, r);
        return circleMark(m, P1, P2, u, r);
    }
    /* ---------------- 图层 ---------------- */
    function build() {
        const stage = stageEl();
        layer = h('div', 'ev-layer');
        layer.id = 'evLayer' + (cfg.suffix || '');
        grain = h('div', 'ev-grain');
        wallTop = h('div', 'ev-wallband top');
        wallBottom = h('div', 'ev-wallband bottom');
        papersEl = h('div', 'ev-papers');
        marksEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        marksEl.setAttribute('class', 'ev-marks');
        threadCv = h('canvas', 'ev-threads');
        pinsEl = h('div', 'ev-pins');
        selBox = h('div', 'ev-selbox', '<i class="ev-rot" title="拖动旋转"></i><i class="ev-scale" title="拖动缩放"></i>');
        selBox.hidden = true;
        handlesEl = h('div', 'ev-mhandles');
        layer.append(wallTop, wallBottom, grain, papersEl, marksEl, threadCv, pinsEl, selBox, handlesEl);
        stage.appendChild(layer);
        // 打字的粗糙墨迹；马克笔、粉笔的毛边
        const svg = h('div', '', `<svg width="0" height="0" style="position:absolute"><filter id="ev-ink"><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="1.1"/></filter>
      <filter id="ev-marker" filterUnits="userSpaceOnUse" x="-40" y="-40" width="4000" height="3000"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="1.6"/></filter>
      <filter id="ev-chalk" filterUnits="userSpaceOnUse" x="-40" y="-40" width="4000" height="3000"><feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="11" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" result="d"/><feComponentTransfer in="n" result="m"><feFuncA type="discrete" tableValues="0 1 1 1 0 1 1"/></feComponentTransfer><feComposite in="d" in2="m" operator="in"/></filter></svg>`);
        if (!document.getElementById('ev-ink'))
            document.body.appendChild(svg.firstChild);
        bar = h('div', 'ev-bar');
        bar.hidden = true;
        document.body.appendChild(bar);
        ghost = h('img', 'ev-ghost');
        ghost.hidden = true;
        document.body.appendChild(ghost);
        fileInput = h('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/*';
        fileInput.hidden = true;
        document.body.appendChild(fileInput);
        buildPanel();
        bindLayer();
        // 历史地图里不显示标签：进出历史时重新判断
        let tl = document.body.classList.contains('tl-on');
        new MutationObserver(() => {
            const on = document.body.classList.contains('tl-on');
            if (on === tl)
                return;
            tl = on;
            if (on && S.open)
                toggle(false);
            else
                render();
            notify();
        }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    function clearDom() { for (const e of els.values())
        e.remove(); els.clear(); for (const e of pinEls.values())
        e.remove(); pinEls.clear(); }
    const inHistory = () => document.body.classList.contains('tl-on') || !!(G.Timeline && G.Timeline.on);
    // 面板能不能出现：没有世界、正在编辑地图、在看球体、在历史地图里时不出现
    const onTerrain = () => !cfg.suffix && !!app?.map?.terrain3d?.active;
    function blockedNow() {
        if (cfg.blocked)
            return !app || cfg.blocked();
        return !app || !app.data || onTerrain() || (G.Studio && G.Studio.isOpen) || ($('globeWrap') && !$('globeWrap').hidden) || inHistory();
    }
    // 地图上的标签要不要藏：上面几种情况，再加上创作者自己选了“隐藏”
    function hiddenNow() { return blockedNow() || !!S.doc.hidden; }
    function blockHtml(it, b, i) {
        const editing = S.editing === it.id, picked = editing && S.picked === i ? ' picked' : '';
        const st = `left:${(b.x * 100).toFixed(3)}%;top:${(b.y * 100).toFixed(3)}%;width:${((b.w || 0.6) * 100).toFixed(3)}%;`;
        if (b.type === 'photo') {
            const src = photoUrl(b.photo);
            return `<div class="ev-pblock ev-f-${b.filter || 'none'}${b.border === 'none' ? '' : ' bordered'}${picked}" data-b="${i}" style="${st}transform:rotate(${b.r || 0}deg)"><img src="${esc(src)}" alt="" draggable="false">${editing ? '<i class="ev-grip" title="拖动；点一下选中后按 Delete 删除"></i><i class="ev-bdel in" data-del="' + i + '" title="删除这张照片">×</i>' : ''}</div>`;
        }
        const font = `font-family:${fontStack(b.font || 'SpecialElite')};font-size:${(b.fs || 1).toFixed(3)}em;color:${b.color || '#1f1d1b'};`;
        const cls = 'ev-block' + (b.type === 'stamp' ? ' ev-stamp' : '') + (b.color === '#f3efe6' ? ' light' : '') + (/(SpecialElite|CourierPrime|CutiveMono)/.test(b.font || '') ? ' typed' : '') + picked;
        const rot = b.r ? `transform:rotate(${b.r}deg);` : '';
        const at = `left:${(b.x * 100).toFixed(3)}%;top:${(b.y * 100).toFixed(3)}%`;
        return `<div class="${cls}" data-b="${i}" style="${st}${font}${rot}"${editing ? ' contenteditable="true" spellcheck="false"' : ''}>${b.html || ''}</div>${editing ? `<i class="ev-grip" data-g="${i}" style="${at}" title="拖动这段文字；点一下选中后按 Delete 删除"></i><i class="ev-bdel" data-del="${i}" style="${at}" title="删除这段">×</i>` : ''}`;
    }
    function itemInner(it) {
        const a = assetOf(it);
        let html = '';
        if (it.kind === 'frame' && a) {
            const w = a.window || { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, src = it.photo ? photoUrl(it.photo.id) : '';
            html += `<div class="ev-window ev-f-${(it.photo && it.photo.filter) || 'none'}" style="left:${w.x * 100}%;top:${w.y * 100}%;width:${w.w * 100}%;height:${w.h * 100}%">${src ? `<img src="${esc(src)}" alt="" draggable="false">` : '<span>放照片</span>'}</div>`;
        }
        if (it.kind === 'photo') {
            const src = photoUrl(it.photo && it.photo.id);
            html += `<div class="ev-photo-solo${it.photo && it.photo.cut ? ' cut' : ''} ev-f-${(it.photo && it.photo.filter) || 'none'}">${src ? `<img src="${esc(src)}" alt="" draggable="false">` : ''}</div>`;
        }
        else if (a)
            html += `<img class="ev-img" src="${BASE}assets/${a.file}" alt="" draggable="false">`;
        (it.blocks || []).forEach((b, i) => { html += blockHtml(it, b, i); });
        return html;
    }
    // 有效层级：贴在纸上的东西紧跟在纸上方；夹子在它夹住的最上一张纸上方
    function stacking() {
        const z = new Map();
        for (const it of items())
            if (!it.on && !it.binds)
                z.set(it.id, it.z || 0);
        for (const it of items())
            if (it.binds)
                z.set(it.id, Math.max(...it.binds.map(b => z.get(b) ?? 0)) + 0.6);
        for (const it of items())
            if (it.on)
                z.set(it.id, (z.get(it.on) ?? 0) + 0.3 + (it.z || 0) * 1e-6);
        return [...items()].sort((a, b) => (z.get(a.id) ?? 0) - (z.get(b.id) ?? 0));
    }
    // 图钉钉在地图上：放下时多大，就跟着地图一起放大缩小（记住放下那一刻的地图比例 vs 与当时的屏幕大小 k0）
    const pinKAt = zr => Math.round(Math.max(0.5, Math.min(1.05, 0.62 + 0.13 * Math.log2(Math.max(1, zr)))) * 20) / 20;
    function pinStamp(p) { const m = M(); if (!m)
        return p; p.vs = m.view.s; p.k0 = pinKAt(m.zoomRel ? m.zoomRel() : 4); return p; }
    function pinDims(p) {
        const a = catById.get(p.style) || catById.get('pin-01-red') || { w: 160, h: 160, tipX: 80, tipY: 144, file: '' }, m = M();
        // 旧存档里的图钉没有记过比例：按「全图放大三倍」时的大小算
        const vs = p.vs || (m && m.fitScale ? m.fitScale() * 3 : 1), k0 = p.k0 || pinKAt(3);
        const sc = clamp(k0 * (p.size || 1) * (m ? m.view.s / vs : 1), 0.12, 4);
        return { a, sc, pw: a.w * PIN_SCALE * sc, ph: a.h * PIN_SCALE * sc };
    }
    let lastV = null, lastPinPos = null;
    function render() {
        if (!layer)
            return;
        const V = view(), hide = hiddenNow();
        {
            const v = hide || !V;
            if (layer.hidden !== v)
                layer.hidden = v;
        }
        if (panel) {
            const v = !S.open || blockedNow();
            if (panel.hidden !== v)
                panel.hidden = v;
        }
        syncHiddenUi();
        if (!cfg.noWall)
            document.body.classList.toggle('ev-wallmode', !hide && !!S.doc.wall && S.doc.wall.on);
        if (layer.hidden) {
            if (!bar.hidden)
                bar.hidden = true;
            return;
        }
        layer.classList.toggle('ev-live', S.open);
        layer.classList.toggle('ev-threadmode', S.open && S.mode === 'thread');
        layer.classList.toggle('ev-drawing', S.open && !!S.markTool);
        if (!cfg.noWall)
            applyWall();
        if (!cfg.noWall && S.doc.wall && S.doc.wall.on) { // 地图上下露出墙面（地图横向循环，只有南北两头会露出来）
            const top = V.v.y, bottom = V.v.y + app.data.H * V.v.s;
            wallTop.style.height = Math.max(0, top) + 'px';
            wallBottom.style.top = Math.min(V.m.vh, bottom) + 'px';
            wallBottom.style.height = Math.max(0, V.m.vh - bottom) + 'px';
        }
        const live = new Set();
        const order = stacking();
        const pos = new Map(); // id → {sx, sy, k, px}
        order.forEach((it, idx) => {
            live.add(it.id);
            let e = els.get(it.id);
            if (!e) {
                e = h('div', 'ev-item');
                e.dataset.id = it.id;
                papersEl.appendChild(e);
                els.set(it.id, e);
                e._sig = '';
            }
            const sig = JSON.stringify([it.asset, it.blocks, it.photo, S.editing === it.id, S.editing === it.id ? S.picked : null, it.photo && S.photos.get(it.photo.id) ? 1 : 0, (it.blocks || []).map(b => b.photo && S.photos.get(b.photo) ? 1 : 0)]);
            if (S.dirtyAll || e._sig !== sig) {
                const typing = S.editing === it.id && !S.dirtyAll && e.contains(document.activeElement) && document.activeElement.isContentEditable;
                if (!typing)
                    e.innerHTML = itemInner(it);
                e._sig = sig;
            }
            const clip = isClip(it);
            e.className = 'ev-item ev-k-' + it.kind + (clip ? ' ev-clip' + (it.binds ? ' bound' : ' loose') : '') + (it.asset ? ' ev-a-' + it.asset.replace(/[^a-z0-9-]/gi, '') : '') + (S.sel && S.sel.type === 'item' && S.sel.id === it.id ? ' sel' : '') + (S.editing === it.id ? ' editing' : '') + (DARK_PAPER.has(it.asset) ? ' dark' : '') + (assetOf(it) && assetOf(it).translucent ? ' translucent' : '');
            const parent = it.on ? itemById(it.on) : it.binds ? itemById(it.binds[0]) : null;
            const k = parent && pos.has(parent.id) ? pos.get(parent.id).k : wrapK(V, it.x);
            const [sx, sy] = toScreen(V, it.x, it.y, k);
            const ph = it.h * V.v.s, pw = ph * aspectOf(it);
            pos.set(it.id, { sx, sy, k, px: ph });
            const tiny = ph < MIN_PX || sx + pw < -pw || sx - pw > V.m.vw + pw || sy + ph < -ph || sy - ph > V.m.vh + ph;
            e.style.display = tiny ? 'none' : '';
            e.style.zIndex = String(idx + 1);
            if (!tiny) {
                e.style.width = pw.toFixed(1) + 'px';
                e.style.height = ph.toFixed(1) + 'px';
                e.style.fontSize = (it.kind === 'prop' ? ph / 12 : ph / 50).toFixed(3) + 'px';
                e.style.transform = `translate(${(sx - pw / 2).toFixed(1)}px,${(sy - ph / 2).toFixed(1)}px) rotate(${(it.r || 0).toFixed(2)}deg)`;
                // 阴影：纸越大离墙越“远”，阴影随屏幕大小微调；光从左上来
                const d = Math.max(2, Math.min(14, ph * 0.018)), b = Math.max(2, Math.min(18, ph * 0.022));
                e.style.setProperty('--sh', `${(d * 0.8).toFixed(1)}px ${d.toFixed(1)}px ${b.toFixed(1)}px`);
            }
        });
        for (const [id, e] of els)
            if (!live.has(id)) {
                e.remove();
                els.delete(id);
            }
        S.dirtyAll = false;
        renderMarks(V);
        // 新图钉放下时的屏幕大小：全图时约七成，放大后回到原大；放下后跟着地图缩放（见 pinDims）
        S.pinK = pinKAt(V.m.zoomRel ? V.m.zoomRel() : 4);
        const threadsOf = new Map();
        for (const t of threads())
            for (const id of [t.a, t.b]) {
                if (!threadsOf.has(id))
                    threadsOf.set(id, []);
                threadsOf.get(id).push(t);
            }
        const pinPos = new Map(), livePins = new Set();
        for (const p of pins()) {
            livePins.add(p.id);
            const { a, sc, pw, ph } = pinDims(p);
            let e = pinEls.get(p.id);
            if (!e) {
                e = h('div', 'ev-pin');
                e.dataset.pin = p.id;
                pinsEl.appendChild(e);
                pinEls.set(p.id, e);
                e._sig = '';
            }
            // 缠线：每根线在钉身上绕两圈（线多时一圈），一层层往下叠
            const tl = threadsOf.get(p.id) || [];
            const shaft = Math.max(3 * sc, (a.tip.y - a.anchor.y) * ph);
            const per = tl.length <= 2 ? 2 : 1, total = Math.min(6, tl.length * per);
            const step = total ? clamp(shaft * 0.78 / total, 1.15 * sc, 2.2 * sc) : 0;
            const rx = 4.3 * sc, ry = 1.55 * sc, ax = a.anchor.x * pw, ay0 = a.anchor.y * ph;
            const loops = [];
            for (let i = 0; i < total; i++)
                loops.push({ y: ay0 - step * 0.35 + i * step, t: tl[Math.min(tl.length - 1, Math.floor(i / per))] });
            const label = p.label || '';
            const sig = [p.style, pw.toFixed(1), loops.map(L => (L.t.color || 'red') + L.y.toFixed(1)).join(','), label].join('|');
            if (e._sig !== sig) {
                e.innerHTML = `<img src="${BASE}assets/${a.file}" alt="" draggable="false" style="width:${pw}px;height:${ph}px">`
                    + (loops.length ? `<svg class="ev-wrapfront" width="${pw}" height="${ph}" viewBox="0 0 ${pw} ${ph}" style="stroke-width:${(1.5 * sc).toFixed(2)}">${loops.map(L => `<path d="M${(ax - rx).toFixed(2)} ${L.y.toFixed(2)} A${rx.toFixed(2)} ${ry.toFixed(2)} 0 0 0 ${(ax + rx).toFixed(2)} ${L.y.toFixed(2)}" style="stroke:${(THREAD[L.t.color] || THREAD.red)[1]}"/>`).join('')}</svg>` : '')
                    + (label ? `<span class="ev-tag">${esc(label)}</span>` : '');
                e._sig = sig;
            }
            const host = p.on ? itemById(p.on) : null;
            const k = host && pos.has(host.id) ? pos.get(host.id).k : wrapK(V, p.x);
            const [sx, sy] = toScreen(V, p.x, p.y, k);
            const left = sx - a.tip.x * pw, top = sy - a.tip.y * ph;
            e.style.transform = `translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`;
            e.style.width = pw + 'px';
            e.style.height = ph + 'px';
            e.style.zIndex = String(Math.round(sy) + 100000);
            e.classList.toggle('sel', !!(S.sel && S.sel.type === 'pin' && S.sel.id === p.id));
            e.classList.toggle('from', S.threadFrom === p.id);
            const off = sx < -60 || sx > V.m.vw + 60 || sy < -80 || sy > V.m.vh + 60;
            e.style.display = off ? 'none' : '';
            const ends = new Map();
            for (const L of loops)
                ends.set(L.t.id, top + L.y);
            pinPos.set(p.id, { ax: left + ax, ay: top + ay0, k, sc, rx, ry, ends, loops: loops.map(L => ({ y: top + L.y, color: L.t.color })) });
        }
        for (const [id, e] of pinEls)
            if (!livePins.has(id)) {
                e.remove();
                pinEls.delete(id);
            }
        lastV = V;
        lastPinPos = pinPos;
        drawThreads(V, pinPos);
        placeSel(pos);
        placeBar(pos, pinPos);
    }
    /* ---------------- 手绘标注 ---------------- */
    const markBoxes = new Map();
    let filterBox = '';
    function markScreen(V, m) { const k = wrapK(V, m.x1); return [toScreen(V, m.x1, m.y1, k), toScreen(V, m.x2, m.y2, k), (m.pts || []).map(q => toScreen(V, q[0], q[1], k))]; }
    const hpos = P => `left:${P[0].toFixed(1)}px;top:${P[1].toFixed(1)}px`;
    function renderMarks(V) {
        markBoxes.clear();
        let html = '', hand = '';
        for (const m of marks()) {
            const [P1, P2, NS] = markScreen(V, m), u = S.pinK * (m.w || 1), all = [P1, P2, ...NS];
            if (Math.max(...all.map(p => p[0])) < -200 || Math.min(...all.map(p => p[0])) > V.m.vw + 200 || Math.max(...all.map(p => p[1])) < -200 || Math.min(...all.map(p => p[1])) > V.m.vh + 200)
                continue;
            const g = markPaths(m, P1, P2, u, NS), sw = 2.8 * u;
            let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
            for (const [x, y] of g.hit) {
                x0 = Math.min(x0, x);
                y0 = Math.min(y0, y);
                x1 = Math.max(x1, x);
                y1 = Math.max(y1, y);
            }
            markBoxes.set(m.id, { x0, y0, x1, y1, P1, P2 });
            const sel = S.sel && S.sel.type === 'mark' && S.sel.id === m.id, chalk = m.color === '#f1ece0';
            html += `<g class="ev-mark${sel ? ' sel' : ''}" data-mark="${m.id}" style="color:${m.color}">`
                + (sel ? `<path class="halo" d="${pd(g.hit)}" style="stroke-width:${(sw + 7).toFixed(1)}"/>` : '')
                + `<g class="ink" filter="url(#${chalk ? 'ev-chalk' : 'ev-marker'})" style="stroke-width:${sw.toFixed(2)}">${g.strokes.map(s => `<path d="${pd(s)}"/>`).join('')}</g>`
                + `<path class="hit${g.area ? ' area' : ''}" d="${pd(g.hit)}${g.area ? 'Z' : ''}" style="stroke-width:${Math.max(14, sw + 10).toFixed(1)}"/></g>`;
            if (sel && S.open) {
                if (isLine(m)) {
                    const Q = [P1, ...NS, P2];
                    hand += `<i class="ev-mh" data-h="a" style="${hpos(P1)}" title="拖动起点"></i><i class="ev-mh" data-h="b" style="${hpos(P2)}" title="${m.type === 'arrow' ? '拖动箭头' : '拖动终点'}"></i>`
                        + NS.map((q, i) => `<i class="ev-mh node" data-h="n${i}" style="${hpos(q)}" title="拖动节点；双击删掉这个节点"></i>`).join('')
                        + lineMids(m, Q).map((q, i) => `<i class="ev-mh add" data-h="i${i}" style="${hpos(q)}" title="拖动这里加一个节点来弯曲"></i>`).join('');
                }
                else
                    hand += `<i class="ev-mbox" style="left:${Math.min(P1[0], P2[0]).toFixed(1)}px;top:${Math.min(P1[1], P2[1]).toFixed(1)}px;width:${Math.abs(P2[0] - P1[0]).toFixed(1)}px;height:${Math.abs(P2[1] - P1[1]).toFixed(1)}px"></i><i class="ev-mh" data-h="a" style="left:${P1[0].toFixed(1)}px;top:${P1[1].toFixed(1)}px" title="拖动改大小"></i><i class="ev-mh" data-h="b" style="left:${P2[0].toFixed(1)}px;top:${P2[1].toFixed(1)}px" title="拖动改大小"></i>`;
            }
        }
        marksEl.setAttribute('width', V.m.vw);
        marksEl.setAttribute('height', V.m.vh);
        if (filterBox !== V.m.vw + 'x' + V.m.vh) {
            filterBox = V.m.vw + 'x' + V.m.vh;
            for (const id of ['ev-marker', 'ev-chalk']) {
                const f = $(id);
                if (f) {
                    f.setAttribute('x', '-40');
                    f.setAttribute('y', '-40');
                    f.setAttribute('width', String(V.m.vw + 80));
                    f.setAttribute('height', String(V.m.vh + 80));
                }
            }
        }
        marksEl.innerHTML = html;
        handlesEl.innerHTML = hand;
    }
    function toolPreview(key) {
        const t = MARK_TOOLS.find(x => x[0] === key);
        const m = Object.assign({ id: 'preview-' + key }, t[2]);
        const g = isLine(m) ? markPaths(m, [12, 42], [76, 16], 0.8) : m.type === 'glyph' ? markPaths(m, [24, 7], [66, 49], 0.8) : markPaths(m, [16, 9], [74, 47], 0.8);
        return `<g class="ink" style="stroke-width:2.4">${g.strokes.map(s => `<path d="${pd(s)}"/>`).join('')}</g>`;
    }
    /* ---------------- 线 ---------------- */
    // 线有松弛：受重力往下坠；越接近竖直，越坠不下去
    function threadPts(A, B, sag) {
        const L = Math.hypot(B.ax - A.ax, B.ay - A.ay), hf = 0.22 + 0.78 * Math.abs(B.ax - A.ax) / (L || 1);
        const n = Math.max(8, Math.min(90, Math.round(L / 8))), pts = [];
        for (let i = 0; i <= n; i++) {
            const t = i / n;
            pts.push([A.ax + (B.ax - A.ax) * t, A.ay + (B.ay - A.ay) * t + 4 * sag * L * hf * t * (1 - t)]);
        }
        return { pts, L, hf };
    }
    // 线从钉身上它那一圈的侧面离开，朝着另一头
    function threadEnd(P, tid, to) {
        const y = P.ends.get(tid) ?? P.ay;
        let ux = to[0] - P.ax, uy = to[1] - y;
        const l = Math.hypot(ux, uy) || 1;
        ux /= l;
        uy /= l;
        return { ax: P.ax + P.rx * ux, ay: y + P.ry * uy };
    }
    function strokePts(c, pts, dx, dy) { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x + dx, y + dy) : c.moveTo(x + dx, y + dy)); c.stroke(); }
    let threadPaths = [];
    function drawThreads(V, pinPos) {
        const m = V.m, dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.round(m.vw * dpr), hh = Math.round(m.vh * dpr);
        if (threadCv.width !== w || threadCv.height !== hh) {
            threadCv.width = w;
            threadCv.height = hh;
            threadCv.style.width = m.vw + 'px';
            threadCv.style.height = m.vh + 'px';
        }
        const c = threadCv.getContext('2d');
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.clearRect(0, 0, m.vw, m.vh);
        threadPaths = [];
        const tags = [];
        c.lineCap = 'round';
        c.lineJoin = 'round';
        for (const t of threads()) {
            const A0 = pinPos.get(t.a), B1 = pinPos.get(t.b);
            if (!A0 || !B1)
                continue;
            // 另一端取离起点最近的那一份（经度循环）
            const pb = pinById(t.b), kk = Math.round(((A0.ax - V.v.x) / V.v.s - pb.x) / V.W), shift = (kk - B1.k) * V.W * V.v.s;
            const B0 = shift ? Object.assign({}, B1, { ax: B1.ax + shift }) : B1;
            const A = threadEnd(A0, t.id, [B0.ax, B0.ay]), B = threadEnd(B0, t.id, [A0.ax, A0.ay]);
            const { pts, L, hf } = threadPts(A, B, t.sag ?? 0.07);
            threadPaths.push({ id: t.id, pts, A, B, L, hf });
            const sel = S.sel && S.sel.type === 'thread' && S.sel.id === t.id;
            const [dark, main] = THREAD[t.color] || THREAD.red;
            const k = clamp((A0.sc + B0.sc) / 2, 0.6, 1.8), n = pts.length - 1;
            // 投影：两端贴着钉身，中间离纸面最远，影子也落得最远最虚
            c.save();
            c.filter = `blur(${(1.4 * k).toFixed(1)}px)`;
            c.strokeStyle = 'rgba(0,0,0,.38)';
            c.lineWidth = 2.8 * k;
            c.beginPath();
            pts.forEach(([x, y], i) => { const tt = i / n, o = (1.2 + 6 * 4 * tt * (1 - tt)) * k; i ? c.lineTo(x + o * 0.5, y + o) : c.moveTo(x + o * 0.5, y + o); });
            c.stroke();
            c.restore();
            if (sel) {
                c.strokeStyle = 'rgba(255,255,255,.55)';
                c.lineWidth = 7 * k;
                strokePts(c, pts, 0, 0);
            }
            c.strokeStyle = dark;
            c.lineWidth = 3.1 * k;
            strokePts(c, pts, 0, 0);
            c.strokeStyle = main;
            c.lineWidth = 2 * k;
            strokePts(c, pts, 0, 0);
            // 捻线的纹路：亮、暗两组短斜纹错开排
            c.setLineDash([1.5 * k, 1.9 * k]);
            c.strokeStyle = 'rgba(255,255,255,.28)';
            c.lineWidth = 0.9 * k;
            strokePts(c, pts, -0.35 * k, -0.55 * k);
            c.lineDashOffset = 1.7 * k;
            c.strokeStyle = 'rgba(0,0,0,.3)';
            strokePts(c, pts, 0.35 * k, 0.55 * k);
            c.setLineDash([]);
            c.lineDashOffset = 0;
            if (t.label)
                tags.push([t, pts[Math.floor(pts.length / 2)]]);
        }
        // 钉身后面的半圈缠线（被图钉盖住的部分）
        for (const P of pinPos.values()) {
            if (!P.loops.length)
                continue;
            c.lineWidth = 1.5 * P.sc;
            for (const L of P.loops) {
                c.strokeStyle = (THREAD[L.color] || THREAD.red)[0];
                c.beginPath();
                c.ellipse(P.ax, L.y, P.rx, P.ry, 0, Math.PI, 2 * Math.PI);
                c.stroke();
            }
        }
        // 正在拉的线：跟着鼠标走
        if (S.open && S.threadFrom && S.cursor && pinPos.get(S.threadFrom)) {
            const P = pinPos.get(S.threadFrom), A = { ax: P.ax, ay: P.ay }, B = { ax: S.cursor[0], ay: S.cursor[1] };
            const { pts } = threadPts(A, B, 0.05);
            c.strokeStyle = (THREAD[S.threadColor] || THREAD.red)[1];
            c.globalAlpha = 0.75;
            c.lineWidth = 2 * P.sc;
            c.setLineDash([6, 5]);
            strokePts(c, pts, 0, 0);
            c.setLineDash([]);
            c.globalAlpha = 1;
        }
        // 线上的小纸旗
        for (const [t, [x, y]] of tags) {
            let e = pinsEl.querySelector(`[data-tlabel="${t.id}"]`);
            if (!e) {
                e = h('span', 'ev-tag ev-tlabel');
                e.dataset.tlabel = t.id;
                pinsEl.appendChild(e);
            }
            if (e.textContent !== t.label)
                e.textContent = t.label;
            e.style.transform = `translate(${x.toFixed(1)}px,${(y + 4).toFixed(1)}px) translate(-50%,0) rotate(${(((t.id.charCodeAt(t.id.length - 1) % 7) - 3) * 0.8).toFixed(1)}deg)`;
            e.dataset.live = '1';
        }
        pinsEl.querySelectorAll('[data-tlabel]').forEach(e => { if (!e.dataset.live || !threads().some(t => t.id === e.dataset.tlabel && t.label))
            e.remove();
        else
            delete e.dataset.live; });
    }
    let cursorRaf = 0;
    function redrawThreads() { if (cursorRaf)
        return; cursorRaf = requestAnimationFrame(() => { cursorRaf = 0; if (lastV && lastPinPos && !layer.hidden)
        drawThreads(lastV, lastPinPos); }); }
    /* ---------------- 选中框与工具条 ---------------- */
    function placeSel(pos) {
        const it = S.sel && S.sel.type === 'item' && itemById(S.sel.id);
        const p = it && pos.get(it.id);
        if (!it || !p || S.editing || p.px < MIN_PX || !S.open) {
            if (!selBox.hidden)
                selBox.hidden = true;
            return;
        }
        const ph = p.px, pw = ph * aspectOf(it);
        if (selBox.hidden)
            selBox.hidden = false;
        selBox.style.width = pw + 'px';
        selBox.style.height = ph + 'px';
        selBox.style.transform = `translate(${p.sx - pw / 2}px,${p.sy - ph / 2}px) rotate(${it.r || 0}deg)`;
        // 旋转把手默认在纸的上边外侧；那里被标签面板盖住、或出了画面上沿，就换到下边
        const ang = (it.r || 0) * Math.PI / 180, d = ph / 2 + 30, cr = M().cv.getBoundingClientRect(), pr = panel && !panel.hidden ? panel.getBoundingClientRect() : null;
        const blocked = (x, y) => { const cx = cr.left + x, cy = cr.top + y; return cy < cr.top + 10 || cy > cr.bottom - 10 || cx < cr.left + 10 || cx > cr.right - 10 || !!(pr && cx > pr.left - 10 && cx < pr.right + 10 && cy > pr.top - 10 && cy < pr.bottom + 10); };
        const flip = blocked(p.sx + Math.sin(ang) * d, p.sy - Math.cos(ang) * d) && !blocked(p.sx - Math.sin(ang) * d, p.sy + Math.cos(ang) * d);
        selBox.classList.toggle('flip', flip);
        S.rotFlip = flip;
    }
    function selRect(pos, pinPos) {
        if (!S.sel)
            return null;
        if (S.sel.type === 'item') {
            const it = itemById(S.sel.id), p = it && pos.get(it.id);
            if (!p)
                return null;
            const ph = p.px, pw = ph * aspectOf(it);
            if (S.editing)
                return { x: p.sx, top: p.sy - ph / 2, bottom: p.sy + ph / 2 };
            // 转过之后的外框，加上旋转把手（纸的上边再往外 30px）：工具条要整个让开，不能压住把手
            const ang = (it.r || 0) * Math.PI / 180, half = (Math.abs(Math.sin(ang)) * pw + Math.abs(Math.cos(ang)) * ph) / 2, d = ph / 2 + 30;
            const sg = S.rotFlip ? -1 : 1, hx = p.sx + sg * Math.sin(ang) * d, hy = p.sy - sg * Math.cos(ang) * d;
            return { x: p.sx, top: Math.min(p.sy - half, hy - 12), bottom: Math.max(p.sy + half + 14, hy + 12), hx };
        }
        if (S.sel.type === 'pin') {
            const P = pinPos.get(S.sel.id);
            return P && { x: P.ax, top: P.ay - 50 * P.sc, bottom: P.ay + 12 };
        }
        if (S.sel.type === 'thread') {
            const tp = threadPaths.find(t => t.id === S.sel.id);
            if (!tp)
                return null;
            const m = tp.pts[Math.floor(tp.pts.length / 2)];
            return { x: m[0], top: m[1] - 14, bottom: m[1] + 14 };
        }
        if (S.sel.type === 'mark') {
            const b = markBoxes.get(S.sel.id);
            return b && { x: (b.x0 + b.x1) / 2, top: b.y0 - 16, bottom: b.y1 + 16 };
        }
        return null;
    }
    function placeBar(pos, pinPos) {
        if (!S.open || !S.sel) {
            if (!bar.hidden)
                bar.hidden = true;
            return;
        }
        const r = selRect(pos, pinPos);
        if (!r) {
            if (!bar.hidden)
                bar.hidden = true;
            return;
        }
        const want = barHtml();
        if (bar._html !== want) {
            bar.innerHTML = want;
            bar._html = want;
        }
        if (bar.hidden)
            bar.hidden = false;
        const cr = M().cv.getBoundingClientRect(), bw = bar.offsetWidth, bh = bar.offsetHeight;
        let x = cr.left + r.x - bw / 2, y = cr.top + r.top - bh - 12;
        if (y < cr.top + 8)
            y = Math.min(cr.top + r.bottom + 12, cr.bottom - bh - 8);
        x = Math.max(cr.left + 8, Math.min(cr.right - bw - 8, x));
        bar.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
    }
    function fontOptions(cur) { return FONTS.map(([g, list]) => `<optgroup label="${g}">${list.map(([id, n]) => `<option value="${id}"${id === cur ? ' selected' : ''}>${n}</option>`).join('')}</optgroup>`).join(''); }
    const sizeCtl = (act, v, min, max) => `<span class="ev-size"><button data-act="${act}-" title="小一点">−</button><input type="range" data-act="${act}" min="${min}" max="${max}" step="0.05" value="${v}" title="大小"><button data-act="${act}+" title="大一点">+</button><b>${Math.round(v * 100)}%</b></span>`;
    function barHtml() {
        const s = S.sel;
        if (s.type === 'item') {
            const it = itemById(s.id);
            if (!it)
                return '';
            if (S.editing === it.id) {
                const bi = S.picked != null ? S.picked : S.focusBlock, b = bi != null && it.blocks && it.blocks[bi];
                const f = b && b.font ? b.font : S.ink.font, col = b && b.color ? b.color : S.ink.color;
                return `<span class="ev-bar-cap">写字 · 点纸面空白处新起一段</span>
          <select data-act="font" title="字体">${fontOptions(f)}</select>
          <button data-act="fs-" title="字小一点">A−</button><button data-act="fs+" title="字大一点">A+</button>
          <span class="ev-inks">${INKS.map(([c, n]) => `<button data-act="ink" data-v="${c}" title="${n}" class="${c === col ? 'on' : ''}" style="--c:${c}"></button>`).join('')}</span>
          <i class="ev-sep"></i><button data-act="redact" title="选中文字后涂黑">涂黑</button><button data-act="strike" title="选中文字后划掉">划掉</button>
          <button data-act="stamp" title="盖一枚印章">印章</button><button data-act="form" title="套一张档案表格">表格</button><button data-act="addphoto" title="贴一张照片到纸上">照片</button>
          ${b ? '<i class="ev-sep"></i><button data-act="blockdel" class="danger" title="删除这段（也可以点它左上角的方块选中，再按 Delete）">删除这段</button>' : ''}
          <i class="ev-sep"></i><button data-act="done" class="pri">完成</button>`;
            }
            if (isClip(it)) {
                if (it.binds)
                    return `<span class="ev-bar-cap" title="拖夹子＝整叠一起挪；按住 Alt 拖＝只挪夹子">${esc(assetOf(it)?.name || '夹子')} · 夹住 ${it.binds.length} 张</span><button data-act="flip">翻页</button><button data-act="unclip" title="松开，纸还留着">松开</button><button data-act="del" class="danger">删除</button>`;
                return `<span class="ev-bar-cap">${esc(assetOf(it)?.name || '夹子')} · 拖到纸上就夹住</span><button data-act="top">置顶</button><button data-act="dup">复制</button><button data-act="del" class="danger">删除</button>`;
            }
            if (it.kind === 'prop')
                return `<span class="ev-bar-cap">${esc(assetOf(it)?.name || '小物件')}</span><button data-act="edit">写字</button><button data-act="top">置顶</button><button data-act="bottom">置底</button><button data-act="dup">复制</button><button data-act="del" class="danger">删除</button>`;
            const g = groupOf(it), pinned = g.pins.length > 0, clipped = items().some(c => c.binds && c.binds.includes(it.id));
            const photoBtn = it.kind === 'frame' || it.kind === 'photo' ? `${it.kind === 'photo' && it.photo ? `<button data-act="pcut" title="${it.photo.cut ? '加一圈相纸白边' : '去掉白边，只留图片本身（透明 PNG 照着轮廓贴）'}">${it.photo.cut ? '加白边' : '去白边'}</button>` : ''}<button data-act="photo">${(it.photo) ? '换照片' : '放照片'}</button><select data-act="filter" title="照片效果">${FILTERS.map(([k, n]) => `<option value="${k}"${(it.photo && it.photo.filter || 'none') === k ? ' selected' : ''}>${n}</option>`).join('')}</select>` : '';
            return `<span class="ev-bar-cap"${clipped ? ' title="整叠一起挪；按住 Alt 拖可以把这张抽出来"' : ''}>${esc(it.kind === 'photo' ? '照片' : assetOf(it)?.name || '纸张')}${clipped ? ' · 夹在一叠里' : pinned ? ' · 已钉住' : ''}</span>
        <button data-act="edit" class="pri">写字</button>${photoBtn}
        <button data-act="top">置顶</button><button data-act="bottom">置底</button><button data-act="dup">复制</button><button data-act="del" class="danger">删除</button>`;
        }
        if (s.type === 'pin') {
            const p = pinById(s.id);
            if (!p)
                return '';
            return `<span class="ev-bar-cap">${esc(pinName(p))}</span>${sizeCtl('psize', p.size || 1, 0.4, 2.5)}
        <button data-act="thread" class="pri">拉线</button><button data-act="restyle" title="换一枚图钉">换钉</button>${p.on ? '<button data-act="unpin" title="从纸上拔下，留在地图上">拔下</button>' : ''}${p.label ? '<button data-act="unlabel" title="旧版标记带的名字">去掉名字</button>' : ''}<button data-act="del" class="danger">删除</button>`;
        }
        if (s.type === 'thread') {
            const t = threads().find(x => x.id === s.id);
            if (!t)
                return '';
            return `<span class="ev-bar-cap" title="上下拖线可以调松紧">线</span><span class="ev-inks">${Object.keys(THREAD).map(k => `<button data-act="tcolor" data-v="${k}" class="${t.color === k ? 'on' : ''}" style="--c:${THREAD[k][1]}"></button>`).join('')}</span>
        <input data-act="tlabel" value="${esc(t.label || '')}" placeholder="写在线上的关系" maxlength="40">
        <button data-act="sag-" title="拉紧">拉紧</button><button data-act="sag+" title="放松">放松</button><button data-act="del" class="danger">剪断</button>`;
        }
        if (s.type === 'mark') {
            const m = markById(s.id);
            if (!m)
                return '';
            return `<span class="ev-bar-cap">${markName(m)}</span><span class="ev-inks">${MARK_INKS.map(([c, n]) => `<button data-act="mcolor" data-v="${c}" title="${n}" class="${m.color === c ? 'on' : ''}" style="--c:${c}"></button>`).join('')}</span>
        <button data-act="mw-" title="细一点">细</button><button data-act="mw+" title="粗一点">粗</button>${m.type === 'glyph' ? '' : `<button data-act="mdash">${m.dash ? '改实线' : '改虚线'}</button>`}
        ${isLine(m) ? `${m.type === 'arrow' ? '<button data-act="mflip" title="箭头掉头">掉头</button>' : ''}<button data-act="mhead" title="${m.type === 'arrow' ? '去掉箭头，变成一条线' : '在终点加上箭头'}">${m.type === 'arrow' ? '去箭头' : '加箭头'}</button><button data-act="mbend" title="${m.bend || (m.pts && m.pts.length) ? '去掉所有弯曲和节点' : '弯一点；也可以拖线上的小加号加节点'}">${m.bend || (m.pts && m.pts.length) ? '拉直' : '弯一点'}</button>` : ''}<button data-act="redraw" title="换一种笔迹和画法">重画</button><button data-act="dup">复制</button><button data-act="del" class="danger">删除</button>`;
        }
        return '';
    }
    /* ---------------- 放置 ---------------- */
    function defaultH(a, V) {
        // 新放的纸约占屏幕高度 30%；小物件按真实比例相对纸张
        const screenH = V.m.vh;
        if (a.kind === 'paper' || a.kind === 'frame') {
            const base = a.id === 'receipt' ? 0.34 : a.id === 'index-card' || a.id === 'envelope' || a.id === 'sealed-letter' ? 0.2 : a.id === 'frame-filmstrip' ? 0.32 : a.id.startsWith('frame') ? 0.2 : 0.3;
            return screenH * base / V.v.s;
        }
        const g = a.group;
        const px = g === 'clip' ? 42 : g === 'smallpaper' ? 70 : a.id.includes('tape') || a.id.includes('washi') ? 34 : 46;
        return px * (a.h / Math.max(a.w, a.h)) / V.v.s * 1.6;
    }
    function sheetsAt(cx, cy, exceptIds) {
        const out = [];
        for (const e of document.elementsFromPoint(cx, cy)) {
            const ie = e.closest && e.closest('.ev-item');
            if (!ie)
                continue;
            const it = itemById(ie.dataset.id);
            if (it && isSheet(it) && !(exceptIds && exceptIds.has(it.id)) && !out.includes(it))
                out.push(it);
        }
        return out; // 从上到下
    }
    function clipPoint(c) { const e = els.get(c.id); if (!e || e.style.display === 'none')
        return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.62]; }
    function unhide() { if (S.doc.hidden) {
        S.doc.hidden = false;
        notify();
    } }
    function place(assetId, sx, sy, clientX, clientY) {
        const a = catById.get(assetId), V = view();
        if (!a || !V)
            return;
        unhide();
        const [gx, gy] = toGrid(sx, sy);
        commit();
        if (a.group === 'pin') {
            S.pinStyle = assetId;
            addPin(assetId, gx, gy, clientX, clientY);
            changed();
            return;
        }
        const kind = a.kind === 'frame' ? 'frame' : a.kind === 'paper' ? 'paper' : 'prop';
        const loose = kind === 'paper' || a.group === 'smallpaper';
        const it = { id: nid('i'), kind, asset: assetId, x: normX(gx), y: gy, h: defaultH(a, V) * (loose ? 0.9 + Math.random() * 0.2 : 1), r: kind === 'prop' ? (Math.random() * 16 - 8) : kind === 'paper' ? (Math.random() * 10 - 5) : (Math.random() * 6 - 3), z: maxZ() + 1, blocks: [] };
        if (kind === 'prop') {
            const under = sheetsAt(clientX, clientY);
            if (a.group === 'clip') {
                if (under.length) {
                    it.binds = under.map(u => u.id);
                    it.r = (under[0].r || 0) + (Math.random() * 4 - 2);
                    if (under.length > 1)
                        toast(`夹住了 ${under.length} 张；拖夹子就能整叠挪动`);
                }
                else
                    toast('夹子先放在地图上了；把它拖到纸上就会夹住');
            }
            else if (under.length)
                it.on = under[0].id;
        }
        items().push(it);
        S.sel = { type: 'item', id: it.id };
        changed();
    }
    // 插一枚图钉：不用起名字；落在纸上就钉住那张纸
    function addPin(style, gx, gy, clientX, clientY) {
        const under = clientX != null ? sheetsAt(clientX, clientY) : [];
        const p = { id: nid('p'), style, x: normX(gx), y: gy, on: under.length ? under[0].id : null, size: S.doc.pinSize || 1 };
        pinStamp(p);
        pins().push(p);
        S.sel = { type: 'pin', id: p.id };
        return p;
    }
    function connect(a, b) {
        if (a === b)
            return false;
        if (threads().some(t => (t.a === a && t.b === b) || (t.a === b && t.b === a))) {
            toast('这两枚图钉之间已经有一根线了');
            return false;
        }
        const t = { id: nid('t'), a, b, color: S.threadColor, label: '', sag: 0.07 };
        threads().push(t);
        return t;
    }
    // 绕线模式：在空白处一点，就插一枚图钉并把线绕过去
    function threadPinAt(sx, sy, cx, cy) {
        unhide();
        commit();
        const [gx, gy] = toGrid(sx, sy);
        const p = addPin(S.pinStyle, gx, gy, cx, cy);
        if (S.threadFrom && pinById(S.threadFrom))
            connect(S.threadFrom, p.id);
        S.threadFrom = p.id;
        S.sel = { type: 'pin', id: p.id };
        changed();
        foot();
    }
    async function addPhotoFile(file, sx, sy, clientX, clientY) {
        if (!file || !/^image\//.test(file.type))
            return;
        const expectedDoc = S.doc, expectedBoard = board?.key ?? null, expectedWorld = app?.data;
        let ph;
        try {
            ph = await readPhoto(file);
        }
        catch (e) {
            toast(e.message);
            return;
        }
        if (S.doc !== expectedDoc || (board?.key ?? null) !== expectedBoard || app?.data !== expectedWorld) {
            S.photos.delete(ph.id);
            photoDb.del(ph.id).catch(() => {});
            toast('视图已切换，已取消添加照片');
            return;
        }
        const V = view();
        if (!V)
            return;
        unhide();
        const [gx, gy] = toGrid(sx, sy);
        commit();
        const under = clientX != null ? sheetsAt(clientX, clientY) : [];
        const frame = under.find(u => u.kind === 'frame' && !u.photo);
        if (frame) {
            frame.photo = { id: ph.id, filter: 'none' };
            S.sel = { type: 'item', id: frame.id };
            changed();
            return;
        }
        const photo = { id: ph.id, filter: 'none' };
        const it = { id: nid('i'), kind: 'photo', asset: null, x: normX(gx), y: gy, h: V.m.vh * 0.24 / V.v.s, r: Math.random() * 6 - 3, z: maxZ() + 1, pw: ph.w, ph: ph.h, photo, blocks: [] };
        if (ph.alpha) {
            it.photo.cut = true;
            it.r = 0;
        } // 透明图：照着轮廓贴上去，不加相纸白边
        items().push(it);
        S.sel = { type: 'item', id: it.id };
        changed();
    }
    /* ---------------- 交互 ---------------- */
    let drag = null;
    let activeDragCancel = null;
    function cancelActiveDrag() {
        const cancel = activeDragCancel;
        activeDragCancel = null;
        if (cancel) cancel();
        drag = null;
    }
    function onWindowDrag(pointerId, mv, up, onCancel) {
        if (typeof pointerId === 'function') {
            onCancel = up;
            up = mv;
            mv = pointerId;
            pointerId = null;
        }
        cancelActiveDrag();
        let finished = false;
        const detach = () => {
            window.removeEventListener('pointermove', moveHandler);
            window.removeEventListener('pointerup', done);
            window.removeEventListener('pointercancel', done);
            if (activeDragCancel === abortDrag) activeDragCancel = null;
        };
        const abortDrag = () => {
            if (finished) return;
            finished = true;
            detach();
            if (typeof onCancel === 'function') onCancel({ type: 'pointercancel', pointerId });
            else drag = null;
        };
        const moveHandler = ev => {
            if (finished || (pointerId != null && ev.pointerId !== pointerId))
                return;
            mv(ev);
        };
        const done = ev => {
            if (finished || (pointerId != null && ev.pointerId !== pointerId))
                return;
            finished = true;
            detach();
            if (ev.type === 'pointercancel' && typeof onCancel === 'function')
                onCancel(ev);
            else
                up(ev);
        };
        activeDragCancel = abortDrag;
        window.addEventListener('pointermove', moveHandler);
        window.addEventListener('pointerup', done);
        window.addEventListener('pointercancel', done);
    }
    function bindLayer() {
        // 地图上：画标注、放置待放的素材、点线、绕线模式下插钉拉线
        stageEl().addEventListener('pointerdown', e => {
            if (!S.open || hiddenNow() || e.button > 0)
                return;
            if (S.markTool && !e.target.closest('.ev-mh')) {
                e.stopPropagation();
                e.preventDefault();
                if (S.editing)
                    exitEdit();
                startDrawMark(e);
                return;
            }
            if (e.target.closest('.ev-item, .ev-pin, .ev-selbox, .ev-mh, [data-mark]'))
                return;
            const [sx, sy] = stageXY(e);
            if (S.armed) {
                e.stopPropagation();
                e.preventDefault();
                const a = S.armed;
                S.armed = null;
                syncArmed();
                place(a, sx, sy, e.clientX, e.clientY);
                return;
            }
            const t = hitThread(sx, sy);
            if (t) {
                e.stopPropagation();
                e.preventDefault();
                if (S.editing)
                    exitEdit();
                S.sel = { type: 'thread', id: t };
                render();
                startSag(e, t);
                return;
            }
            if (S.mode === 'thread') {
                e.stopPropagation();
                e.preventDefault();
                threadPinAt(sx, sy, e.clientX, e.clientY);
                return;
            }
            if (S.editing) {
                exitEdit();
            }
            if (S.sel) {
                S.sel = null;
                render();
            }
            if (S.threadFrom) {
                S.threadFrom = null;
                S.cursor = null;
                render();
                foot();
            }
        }, true);
        stageEl().addEventListener('pointermove', e => {
            if (!S.open || !S.threadFrom) {
                if (S.cursor) {
                    S.cursor = null;
                    redrawThreads();
                }
                return;
            }
            S.cursor = stageXY(e);
            redrawThreads();
        });
        layer.addEventListener('pointerdown', onItemDown);
        layer.addEventListener('dblclick', e => {
            if (!S.open || S.mode === 'thread' || S.markTool)
                return;
            const ie = e.target.closest('.ev-item');
            if (!ie)
                return;
            const it = itemById(ie.dataset.id);
            if (!it)
                return;
            e.stopPropagation();
            e.preventDefault();
            if (it.binds)
                flipClip(it);
            else if (isSheet(it) || assetOf(it)?.group === 'smallpaper')
                enterEdit(it, e);
        });
        layer.addEventListener('wheel', e => {
            e.preventDefault();
            const m = M();
            if (!m)
                return;
            const [sx, sy] = stageXY(e), unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? m.vh : 1;
            const f = Math.exp(-Math.max(-240, Math.min(240, e.deltaY * unit)) * (e.ctrlKey ? 0.01 : 0.0025));
            m.stopMotion && m.stopMotion();
            m.setScaleAt(m.view.s * f, sx, sy);
            clearTimeout(wheelT);
            wheelT = setTimeout(() => m.scheduleFrame && m.scheduleFrame(), 140);
        }, { passive: false });
        layer.addEventListener('input', e => {
            const be = e.target.closest('.ev-block');
            if (!be || !S.editing)
                return;
            const it = itemById(S.editing), b = it && it.blocks[+be.dataset.b];
            if (!b)
                return;
            b.html = clean(be);
            schedulePersist(900);
        });
        layer.addEventListener('focusin', e => { const be = e.target.closest('.ev-block'); if (be) {
            S.focusBlock = +be.dataset.b;
            if (S.picked != null) {
                S.picked = null;
                be.parentNode.querySelectorAll('.picked').forEach(x => x.classList.remove('picked'));
            }
            bar._html = '';
            render();
        } });
        bar.addEventListener('pointerdown', e => { if (e.target.closest('button'))
            e.preventDefault(); if (e.target.matches('input[type=range]'))
            commit(); });
        bar.addEventListener('click', onBar);
        bar.addEventListener('change', onBar);
        bar.addEventListener('input', e => {
            if (!S.sel)
                return;
            const a = e.target.dataset.act;
            if (a === 'psize' && S.sel.type === 'pin') {
                const p = pinById(S.sel.id);
                if (p) {
                    p.size = +e.target.value;
                    const b = e.target.parentNode.querySelector('b');
                    if (b)
                        b.textContent = Math.round(p.size * 100) + '%';
                    bar._html = barHtml();
                    render();
                    schedSave();
                }
            }
            if (a === 'tlabel' && S.sel.type === 'thread') {
                const t = threads().find(x => x.id === S.sel.id);
                if (t) {
                    t.label = e.target.value.slice(0, 40);
                    bar._html = barHtml();
                    render();
                    schedSave();
                }
            }
        });
        bar.addEventListener('focusin', e => { if ((e.target.dataset.act || '') === 'tlabel')
            commit(); });
        // 把图片文件直接拖到地图上
        stageEl().addEventListener('dragover', e => { if (S.open && [...(e.dataTransfer?.items || [])].some(i => i.kind === 'file')) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        } });
        stageEl().addEventListener('drop', e => { if (!S.open)
            return; const f = [...(e.dataTransfer?.files || [])].find(f => /^image\//.test(f.type)); if (!f)
            return; e.preventDefault(); const [sx, sy] = stageXY(e); addPhotoFile(f, sx, sy, e.clientX, e.clientY); });
        document.addEventListener('paste', e => {
            if (!S.open || hiddenNow() || (document.activeElement && (document.activeElement.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))))
                return;
            const f = [...(e.clipboardData?.files || [])].find(f => /^image\//.test(f.type));
            if (!f)
                return;
            e.preventDefault();
            const m = M();
            addPhotoFile(f, m.vw / 2, m.vh / 2);
        });
        window.addEventListener('keydown', e => {
            if (!S.open || blockedNow() || e.isComposing || e.keyCode === 229 || document.querySelector('dialog[open]'))
                return;
            const ae = document.activeElement, inField = !!ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName), typing = !!ae && (ae.isContentEditable || inField);
            if (e.key === 'Escape') {
                if (e.defaultPrevented) return;
                if (S.editing) {
                    if (S.picked != null) {
                        S.picked = null;
                        S.dirtyAll = true;
                        render();
                    }
                    else
                        exitEdit();
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    return;
                }
                if (S.armed || S.threadFrom || S.markTool) {
                    S.armed = null;
                    S.threadFrom = null;
                    S.cursor = null;
                    S.markTool = null;
                    syncArmed();
                    if (S.tab === 'mark')
                        renderBody();
                    render();
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    return;
                }
                if (S.sel) {
                    S.sel = null;
                    render();
                    e.preventDefault();
                    e.stopImmediatePropagation();
                }
                return;
            }
            // 写字时删文字框：选中的框按 Delete 删掉；光标在空框里再按一次删除也会把框删掉
            if (S.editing && !inField && (e.key === 'Delete' || e.key === 'Backspace')) {
                const be = ae && ae.isContentEditable && ae.closest('.ev-block');
                if (be && S.picked == null) {
                    if (!be.textContent.replace(/[\u200b\s]/g, '')) {
                        e.preventDefault();
                        deleteBlock(+be.dataset.b);
                    }
                    return;
                }
                if (S.picked != null) {
                    e.preventDefault();
                    deleteBlock(S.picked);
                }
                return;
            }
            if (typing || e.repeat)
                return;
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                e.shiftKey ? redo() : undo();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
                e.preventDefault();
                redo();
                return;
            }
            if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel) {
                e.preventDefault();
                act('del');
            }
        });
        fileInput.addEventListener('change', async () => {
            const f = fileInput.files && fileInput.files[0];
            fileInput.value = '';
            if (!f || !fileInput._target)
                return;
            const tgt = fileInput._target;
            fileInput._target = null;
            const expectedDoc = S.doc, expectedBoard = board?.key ?? null, expectedWorld = app?.data;
            let ph;
            try {
                ph = await readPhoto(f);
            }
            catch (e) {
                toast(e.message);
                return;
            }
            if (S.doc !== expectedDoc || (board?.key ?? null) !== expectedBoard || app?.data !== expectedWorld) {
                S.photos.delete(ph.id);
                photoDb.del(ph.id).catch(() => {});
                toast('视图已切换，已取消替换照片');
                return;
            }
            const it = itemById(tgt.id);
            if (!it) {
                S.photos.delete(ph.id);
                photoDb.del(ph.id).catch(() => {});
                return;
            }
            commit();
            if (tgt.block) {
                it.blocks.push({ type: 'photo', photo: ph.id, x: 0.2, y: 0.18, w: 0.6, r: Math.random() * 6 - 3, filter: 'none' });
                S.dirtyAll = true;
            }
            else {
                it.photo = { id: ph.id, filter: (it.photo && it.photo.filter) || 'none' };
                if (it.kind === 'photo') {
                    it.pw = ph.w;
                    it.ph = ph.h;
                    if (ph.alpha)
                        it.photo.cut = true;
                }
            }
            changed(true);
        });
        window.addEventListener('resize', () => render());
    }
    let wheelT = 0;
    function schedSave() { schedulePersist(700); }
    function hitThread(sx, sy) {
        let best = null, bd = 8;
        for (const t of threadPaths)
            for (let i = 1; i < t.pts.length; i++) {
                const [x1, y1] = t.pts[i - 1], [x2, y2] = t.pts[i], dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy || 1;
                const u = Math.max(0, Math.min(1, ((sx - x1) * dx + (sy - y1) * dy) / L)), d = Math.hypot(sx - x1 - u * dx, sy - y1 - u * dy);
                if (d < bd) {
                    bd = d;
                    best = t.id;
                }
            }
        return best;
    }
    // 按住线上下拖：调松紧
    function startSag(e, tid) {
        const tp = threadPaths.find(x => x.id === tid), th = threads().find(x => x.id === tid);
        if (!tp || !th)
            return;
        const y0 = e.clientY, sag0 = th.sag;
        let moved = false, undoTok = null;
        onWindowDrag(e.pointerId, ev => {
            if (!moved && Math.abs(ev.clientY - y0) < 4)
                return;
            if (!moved) {
                moved = true;
                undoTok = commit();
            }
            const [, y] = stageXY(ev), mid = (tp.A.ay + tp.B.ay) / 2;
            th.sag = clamp((y - mid) / (tp.L * tp.hf || 1), 0, 0.45);
            render();
        }, () => { if (moved)
            changed(); }, () => {
            if (moved) {
                th.sag = sag0;
                rollbackCommit(undoTok);
                render();
            }
        });
    }
    function onItemDown(e) {
        if (!S.open || e.button > 0)
            return;
        const [sx, sy] = stageXY(e);
        const bdel = e.target.closest('.ev-bdel');
        if (bdel && S.editing) {
            e.stopPropagation();
            e.preventDefault();
            deleteBlock(+bdel.dataset.del);
            return;
        }
        const handle = e.target.closest('.ev-rot, .ev-scale');
        if (handle && S.sel && S.sel.type === 'item') {
            startHandle(e, handle.classList.contains('ev-rot') ? 'rot' : 'scale');
            return;
        }
        const grip = e.target.closest('.ev-grip');
        if (grip && S.editing) {
            startGrip(e, grip);
            return;
        }
        const mh = e.target.closest('.ev-mh');
        if (mh && S.sel && S.sel.type === 'mark') {
            startMarkHandle(e, mh.dataset.h);
            return;
        }
        const me = e.target.closest('[data-mark]');
        if (me && S.mode === 'thread') {
            e.stopPropagation();
            e.preventDefault();
            threadPinAt(sx, sy, e.clientX, e.clientY);
            return;
        }
        if (me && S.editing === null) {
            const m = markById(me.dataset.mark);
            if (!m)
                return;
            e.stopPropagation();
            e.preventDefault();
            S.sel = { type: 'mark', id: m.id };
            render();
            startMoveMark(e, m);
            return;
        }
        const pe = e.target.closest('.ev-pin');
        if (pe) {
            const p = pinById(pe.dataset.pin);
            if (!p)
                return;
            e.stopPropagation();
            e.preventDefault();
            if (S.editing)
                exitEdit();
            if (S.mode === 'thread' || S.threadFrom) {
                pinThreadDown(e, p);
                return;
            }
            S.sel = { type: 'pin', id: p.id };
            render();
            startMove(e, { items: [], pins: [p] }, { pin: p }); // 拖图钉只挪这一枚；落到纸上就钉住那张纸
            return;
        }
        const ie = e.target.closest('.ev-item');
        if (!ie)
            return;
        const it = itemById(ie.dataset.id);
        if (!it)
            return;
        if (S.editing !== it.id && !S.armed) {
            const th = hitThread(sx, sy);
            if (th) {
                e.stopPropagation();
                e.preventDefault();
                if (S.editing)
                    exitEdit();
                S.sel = { type: 'thread', id: th };
                render();
                startSag(e, th);
                return;
            }
        }
        if (S.editing === it.id) {
            const pb = e.target.closest('.ev-pblock');
            if (pb) {
                e.preventDefault();
                if (document.activeElement && document.activeElement.blur)
                    document.activeElement.blur();
                S.picked = +pb.dataset.b;
                S.focusBlock = null;
                S.dirtyAll = true;
                render();
                return;
            }
            if (e.target.closest('.ev-block'))
                return; // 正在写字
            e.preventDefault();
            addBlockAt(it, ie, e);
            return;
        }
        if (S.editing)
            exitEdit();
        e.stopPropagation();
        e.preventDefault();
        if (S.armed && catById.get(S.armed)) {
            const a = S.armed;
            S.armed = null;
            syncArmed();
            place(a, sx, sy, e.clientX, e.clientY);
            return;
        }
        if (S.mode === 'thread') {
            threadPinAt(sx, sy, e.clientX, e.clientY);
            return;
        }
        S.sel = { type: 'item', id: it.id };
        render();
        if (it.on) {
            startMove(e, { items: [it], pins: pins().filter(p => p.on === it.id) }, { decor: it });
            return;
        }
        if (isClip(it)) {
            // 夹住的夹子：拖它就是整叠一起挪；按住 Alt（或 Shift）只挪夹子本身，松手后夹住落点下的纸
            if (it.binds && !(e.altKey || e.shiftKey)) {
                startMove(e, groupOf(it));
                return;
            }
            startMove(e, { items: [it], pins: [] }, { clip: it });
            return;
        }
        const inStack = items().some(c => c.binds && c.binds.includes(it.id));
        if (inStack && e.altKey) {
            startMove(e, { items: [it, ...items().filter(d => d.on === it.id)], pins: pins().filter(p => p.on === it.id) }, { pullOut: it });
            return;
        }
        startMove(e, groupOf(it), { join: true }); // 钉住、夹住的纸都能拖：图钉、夹子跟着一起走
    }
    function startMove(e, group, opt) {
        opt = opt || {};
        const m = M(), start = stageXY(e), orig = { items: group.items.map(i => [i, i.x, i.y]), pins: group.pins.map(p => [p, p.x, p.y]) };
        let moved = false, undoTok = null;
        drag = { pointer: e.pointerId };
        onWindowDrag(e.pointerId, ev => {
            if (!drag || ev.pointerId !== drag.pointer)
                return;
            const [x, y] = stageXY(ev), dx = (x - start[0]) / m.view.s, dy = (y - start[1]) / m.view.s;
            if (!moved && Math.hypot(x - start[0], y - start[1]) < 3)
                return;
            if (!moved) {
                moved = true;
                undoTok = commit();
                layer.classList.add('ev-dragging');
            }
            for (const [i, x0, y0] of orig.items) {
                i.x = x0 + dx;
                i.y = y0 + dy;
            }
            for (const [p, x0, y0] of orig.pins) {
                p.x = x0 + dx;
                p.y = y0 + dy;
            }
            render();
        }, ev => {
            layer.classList.remove('ev-dragging');
            drag = null;
            if (!moved)
                return;
            for (const [i] of orig.items)
                i.x = normX(i.x);
            for (const [p] of orig.pins)
                p.x = normX(p.x);
            const exclude = new Set(orig.items.map(([i]) => i.id));
            if (opt.pin) {
                const under = sheetsAt(ev.clientX, ev.clientY, exclude);
                opt.pin.on = under.length ? under[0].id : null;
            }
            if (opt.decor) {
                const under = sheetsAt(ev.clientX, ev.clientY, exclude);
                opt.decor.on = under.length ? under[0].id : null;
            }
            if (opt.clip) {
                const c = opt.clip, pt = clipPoint(c), under = pt ? sheetsAt(pt[0], pt[1]) : [];
                if (under.length) {
                    const was = (c.binds || []).length;
                    c.binds = under.map(u => u.id);
                    if (!was || was !== c.binds.length)
                        toast(`夹住了 ${c.binds.length} 张；现在拖夹子或任意一张，整叠一起走`);
                }
                else if (c.binds) {
                    delete c.binds;
                    toast('夹子松开了');
                }
            }
            if (opt.pullOut) {
                for (const c of items())
                    if (c.binds) {
                        c.binds = c.binds.filter(b => b !== opt.pullOut.id);
                        if (!c.binds.length)
                            delete c.binds;
                    }
                toast('这张从那一叠里抽出来了');
            }
            if (opt.join) { // 把纸塞到夹子底下：夹子就把它一起夹住
                let joined = 0;
                for (const c of items()) {
                    if (!isClip(c) || c.on || exclude.has(c.id))
                        continue;
                    const pt = clipPoint(c);
                    if (!pt)
                        continue;
                    const add = sheetsAt(pt[0], pt[1]).filter(u => exclude.has(u.id) && !(c.binds || []).includes(u.id));
                    if (add.length) {
                        c.binds = (c.binds || []).concat(add.map(u => u.id));
                        joined += add.length;
                    }
                }
                if (joined)
                    toast('夹进了这一叠');
            }
            changed();
        }, () => {
            layer.classList.remove('ev-dragging');
            drag = null;
            if (!moved)
                return;
            for (const [i, x0, y0] of orig.items) {
                i.x = x0;
                i.y = y0;
            }
            for (const [p, x0, y0] of orig.pins) {
                p.x = x0;
                p.y = y0;
            }
            rollbackCommit(undoTok);
            render();
        });
    }
    function startHandle(e, kind) {
        e.stopPropagation();
        e.preventDefault();
        const it = itemById(S.sel.id), m = M();
        if (!it)
            return;
        const r = selBox.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const r0 = it.r || 0, h0 = it.h, a0 = Math.atan2(e.clientY - cy, e.clientX - cx), d0 = Math.hypot(e.clientX - cx, e.clientY - cy) || 1;
        const undoTok = commit();
        onWindowDrag(e.pointerId, ev => {
            if (kind === 'rot') {
                let r = r0 + (Math.atan2(ev.clientY - cy, ev.clientX - cx) - a0) * 180 / Math.PI;
                if (ev.shiftKey)
                    r = Math.round(r / 15) * 15;
                it.r = ((r + 540) % 360) - 180;
            }
            else {
                const k = Math.hypot(ev.clientX - cx, ev.clientY - cy) / d0;
                it.h = Math.max(8 / m.view.s, Math.min(h0 * 6, h0 * k));
            }
            render();
        }, () => changed(), () => {
            it.r = r0;
            it.h = h0;
            rollbackCommit(undoTok);
            render();
        });
    }
    function startGrip(e, grip) {
        e.stopPropagation();
        e.preventDefault();
        const it = itemById(S.editing), ie = els.get(S.editing);
        if (!it || !ie)
            return;
        const idx = grip.dataset.g != null ? +grip.dataset.g : +grip.closest('[data-b]').dataset.b, b = it.blocks[idx];
        if (!b)
            return;
        const toLocal = ev => localXY(it, ie, ev.clientX, ev.clientY);
        const [lx0, ly0] = toLocal(e), bx = b.x, by = b.y, c0 = [e.clientX, e.clientY];
        let moved = false, undoTok = null;
        onWindowDrag(e.pointerId, ev => {
            if (!moved && Math.hypot(ev.clientX - c0[0], ev.clientY - c0[1]) < 3)
                return;
            if (!moved) {
                moved = true;
                undoTok = commit();
            }
            const [lx, ly] = toLocal(ev);
            b.x = Math.max(-0.1, Math.min(1, bx + lx - lx0));
            b.y = Math.max(-0.1, Math.min(1, by + ly - ly0));
            S.dirtyAll = true;
            render();
        }, () => {
            if (moved) {
                changed(true);
                return;
            }
            // 点一下方块：把这段当成一个整体选中，按 Delete 就删掉
            if (document.activeElement && document.activeElement.blur)
                document.activeElement.blur();
            S.picked = idx;
            S.focusBlock = null;
            S.dirtyAll = true;
            bar._html = '';
            render();
        }, () => {
            if (moved) {
                b.x = bx;
                b.y = by;
                rollbackCommit(undoTok);
                S.dirtyAll = true;
                render();
            }
        });
    }
    function deleteBlock(i) {
        const it = itemById(S.editing);
        if (!it || !it.blocks || !it.blocks[i])
            return;
        const ie = els.get(it.id);
        if (ie)
            ie.querySelectorAll('.ev-block').forEach(be => { const b = it.blocks[+be.dataset.b]; if (b)
                b.html = clean(be); });
        commit();
        it.blocks.splice(i, 1);
        S.picked = null;
        S.focusBlock = null;
        if (document.activeElement && document.activeElement.blur)
            document.activeElement.blur();
        bar._html = '';
        changed(true);
    }
    // 屏幕点 → 纸面比例坐标（考虑旋转）
    function localXY(it, ie, clientX, clientY) {
        const r = ie.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const w = parseFloat(ie.style.width), hh = parseFloat(ie.style.height), a = -(it.r || 0) * Math.PI / 180;
        const dx = clientX - cx, dy = clientY - cy, x = dx * Math.cos(a) - dy * Math.sin(a), y = dx * Math.sin(a) + dy * Math.cos(a);
        return [x / w + 0.5, y / hh + 0.5];
    }
    /* 绕线：点一枚钉，再点下一枚（或空白处，自动插钉），线就一路绕过去；也可以从一枚钉直接拖到另一枚 */
    function pinThreadDown(e, p) {
        const from = S.threadFrom;
        if (from && from !== p.id) {
            commit();
            const t = connect(from, p.id);
            S.threadFrom = S.mode === 'thread' ? p.id : null;
            S.sel = t ? { type: 'thread', id: t.id } : { type: 'pin', id: p.id };
            changed();
            foot();
            return;
        }
        if (from === p.id) {
            S.threadFrom = null;
            S.cursor = null;
            render();
            foot();
            return;
        }
        S.threadFrom = p.id;
        S.sel = { type: 'pin', id: p.id };
        render();
        foot();
        const c0 = [e.clientX, e.clientY];
        let moved = false;
        onWindowDrag(e.pointerId, ev => { if (!moved && Math.hypot(ev.clientX - c0[0], ev.clientY - c0[1]) > 6)
            moved = true; S.cursor = stageXY(ev); redrawThreads(); }, ev => {
            if (!moved)
                return;
            const over = document.elementsFromPoint(ev.clientX, ev.clientY).map(x => x.closest && x.closest('.ev-pin')).find(Boolean);
            if (over && over.dataset.pin !== p.id) {
                commit();
                const t = connect(p.id, over.dataset.pin);
                S.threadFrom = S.mode === 'thread' ? over.dataset.pin : null;
                if (t)
                    S.sel = { type: 'thread', id: t.id };
                changed();
                foot();
                return;
            }
            if (!over && !(ev.target && ev.target.closest && ev.target.closest('.ev-panel, .ev-bar'))) {
                const [sx, sy] = stageXY(ev);
                threadPinAt(sx, sy, ev.clientX, ev.clientY);
                if (S.mode !== 'thread') {
                    S.threadFrom = null;
                    render();
                }
            }
        }, () => {
            S.cursor = null;
            redrawThreads();
        });
    }
    /* ---------------- 画标注 ---------------- */
    function startDrawMark(e) {
        const tool = MARK_TOOLS.find(t => t[0] === S.markTool);
        if (!tool)
            return;
        unhide();
        const [sx, sy] = stageXY(e), [gx, gy] = toGrid(sx, sy), s = M().view.s;
        const undoTok = commit();
        // 每一笔随机一种手势（箭头头形、起笔、圈的绕法、符号的歪斜），点「重画」再换
        const m = Object.assign({ id: nid('m'), x1: normX(gx), y1: gy, color: S.markColor, w: S.markW, k: tool[0], var: Math.floor(Math.random() * 60), seed: (Math.random() * 4294967296) >>> 0 }, clone(tool[2]));
        m.x2 = m.x1;
        m.y2 = m.y1;
        marks().push(m);
        S.sel = { type: 'mark', id: m.id };
        let moved = false;
        onWindowDrag(e.pointerId, ev => {
            const [x, y] = stageXY(ev);
            let dx = (x - sx) / s, dy = (y - sy) / s;
            if (!moved && Math.hypot(x - sx, y - sy) < 6)
                return;
            moved = true;
            if (!isLine(m) && ev.shiftKey) {
                const d = Math.max(Math.abs(dx), Math.abs(dy));
                dx = Math.sign(dx || 1) * d;
                dy = Math.sign(dy || 1) * d;
            }
            m.x2 = m.x1 + dx;
            m.y2 = m.y1 + dy;
            render();
        }, () => {
            if (!moved) { // 只点了一下：放一个默认大小的
                if (isLine(m)) {
                    m.x2 = m.x1 + 120 / s;
                    m.y2 = m.y1 - 64 / s;
                }
                else if (m.type === 'glyph') {
                    const ratio = GLYPHS[m.g]?.ratio || 1, hh = 50, ww = Math.max(26, hh * ratio);
                    m.x1 = normX(gx - ww / 2 / s);
                    m.y1 = gy - hh / 2 / s;
                    m.x2 = m.x1 + ww / s;
                    m.y2 = m.y1 + hh / s;
                }
                else {
                    m.x1 = normX(gx - 62 / s);
                    m.y1 = gy - 44 / s;
                    m.x2 = m.x1 + 124 / s;
                    m.y2 = gy + 44 / s;
                }
            }
            normMark(m);
            changed();
        }, () => {
            const list = marks();
            const idx = list.indexOf(m);
            if (idx >= 0) list.splice(idx, 1);
            if (S.sel && S.sel.id === m.id) S.sel = null;
            rollbackCommit(undoTok);
            render();
        });
    }
    function normMark(m) {
        if (!isLine(m)) {
            const lo = Math.min(m.x1, m.x2), hi = Math.max(m.x1, m.x2), y0 = Math.min(m.y1, m.y2), y1 = Math.max(m.y1, m.y2);
            m.x1 = lo;
            m.x2 = hi;
            m.y1 = y0;
            m.y2 = y1;
        }
        const d = normX(m.x1) - m.x1;
        m.x1 += d;
        m.x2 += d;
        if (m.pts)
            for (const q of m.pts)
                q[0] += d;
    }
    function startMoveMark(e, m) {
        const s = M().view.s, c0 = stageXY(e), o = [m.x1, m.y1, m.x2, m.y2], op = clone(m.pts || []), hadPts = !!m.pts;
        let moved = false, undoTok = null;
        onWindowDrag(e.pointerId, ev => {
            const [x, y] = stageXY(ev);
            if (!moved && Math.hypot(x - c0[0], y - c0[1]) < 3)
                return;
            if (!moved) {
                moved = true;
                undoTok = commit();
                layer.classList.add('ev-dragging');
            }
            const dx = (x - c0[0]) / s, dy = (y - c0[1]) / s;
            m.x1 = o[0] + dx;
            m.y1 = o[1] + dy;
            m.x2 = o[2] + dx;
            m.y2 = o[3] + dy;
            if (m.pts)
                m.pts = op.map(q => [q[0] + dx, q[1] + dy]);
            render();
        }, () => { layer.classList.remove('ev-dragging'); if (moved) {
            normMark(m);
            changed();
        } }, () => {
            layer.classList.remove('ev-dragging');
            if (!moved) return;
            [m.x1, m.y1, m.x2, m.y2] = o;
            if (hadPts) m.pts = op;
            else delete m.pts;
            rollbackCommit(undoTok);
            render();
        });
    }
    let lastNodeTap = null;
    function startMarkHandle(e, which) {
        e.stopPropagation();
        e.preventDefault();
        const m = markById(S.sel.id);
        if (!m)
            return;
        const s = M().view.s, c0 = stageXY(e), o = [m.x1, m.y1, m.x2, m.y2], [g0x, g0y] = toGrid(c0[0], c0[1]);
        const origPts = m.pts ? clone(m.pts) : null, origBend = m.bend;
        // 节点坐标与 x1 同一圈（经度循环）
        const near = gx => gx + Math.round((m.x1 - gx) / worldW()) * worldW();
        let node = null;
        if (which[0] === 'n') {
            node = +which.slice(1);
            const now = Date.now();
            if (lastNodeTap && lastNodeTap.id === m.id && lastNodeTap.i === node && now - lastNodeTap.t < 380) { // 双击删节点
                lastNodeTap = null;
                commit();
                m.pts.splice(node, 1);
                if (!m.pts.length)
                    delete m.pts;
                changed();
                return;
            }
            lastNodeTap = { id: m.id, i: node, t: now };
        }
        const undoTok = commit();
        if (which[0] === 'i') { // 从「+」拖出一个新节点
            const i = +which.slice(1);
            m.pts = m.pts || [];
            m.pts.splice(i, 0, [near(g0x), g0y]);
            m.bend = 0;
            node = i;
        }
        const n0 = node != null ? m.pts[node].slice() : null;
        onWindowDrag(e.pointerId, ev => {
            const [x, y] = stageXY(ev), dx = (x - c0[0]) / s, dy = (y - c0[1]) / s;
            if (node != null) {
                m.pts[node] = [n0[0] + dx, n0[1] + dy];
            }
            else if (which === 'a') {
                m.x1 = o[0] + dx;
                m.y1 = o[1] + dy;
            }
            else if (which === 'b') {
                m.x2 = o[2] + dx;
                m.y2 = o[3] + dy;
            }
            render();
        }, () => { normMark(m); changed(); }, () => {
            [m.x1, m.y1, m.x2, m.y2] = o;
            if (origPts) m.pts = origPts;
            else delete m.pts;
            if (origBend === undefined) delete m.bend;
            else m.bend = origBend;
            rollbackCommit(undoTok);
            render();
        });
    }
    /* ---------------- 写字 ---------------- */
    function enterEdit(it, e) {
        if (S.editing === it.id)
            return;
        exitEdit(true);
        it.blocks = it.blocks || [];
        S.editing = it.id;
        S.sel = { type: 'item', id: it.id };
        S.focusBlock = null;
        S.picked = null;
        const a = assetOf(it);
        if (!S.ink.manual) {
            S.ink.font = ERA_FONT[a && a.era] || (it.kind === 'prop' ? 'Caveat' : 'SpecialElite');
            S.ink.color = DARK_PAPER.has(it.asset) ? '#f3efe6' : '#1f1d1b';
        }
        S.dirtyAll = true;
        render();
        const ie = els.get(it.id);
        if (e && ie && !it.blocks.length)
            addBlockAt(it, ie, e);
        const m = M();
        if (m && m.flyTo) {
            const want = 0.72 * m.vh / it.h, rel = want / m.fitScale();
            if (m.view.s < want * 0.8 || m.view.s > want * 2.2)
                m.flyTo(it.x, it.y, rel);
        }
    }
    function exitEdit(quiet) {
        cancelActiveDrag();
        if (!S.editing)
            return;
        const it = itemById(S.editing), ie = els.get(S.editing);
        if (it && ie)
            ie.querySelectorAll('.ev-block').forEach(be => { const b = it.blocks[+be.dataset.b]; if (b)
                b.html = clean(be); });
        if (it)
            it.blocks = (it.blocks || []).filter(b => b.type !== 'text' || (b.html || '').replace(/<[^>]+>|&nbsp;/g, '').trim());
        S.editing = null;
        S.focusBlock = null;
        S.picked = null;
        S.dirtyAll = true;
        if (!quiet)
            changed(true);
    }
    function addBlockAt(it, ie, e) {
        const [lx, ly] = localXY(it, ie, e.clientX, e.clientY);
        commit();
        const b = { type: 'text', x: Math.max(0.02, Math.min(0.9, lx)), y: Math.max(0.01, Math.min(0.95, ly - 0.012)), w: Math.max(0.2, Math.min(0.92, 0.96 - lx)), font: S.ink.font, fs: S.ink.fs, color: S.ink.color, html: '' };
        it.blocks.push(b);
        S.focusBlock = it.blocks.length - 1;
        S.picked = null;
        S.dirtyAll = true;
        render();
        focusBlock(it, it.blocks.length - 1);
    }
    function focusBlock(it, i) {
        setTimeout(() => { const ie = els.get(it.id), be = ie && ie.querySelector(`.ev-block[data-b="${i}"]`); if (!be)
            return; be.focus(); const r = document.createRange(); r.selectNodeContents(be); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, 20);
    }
    // 只保留换行、涂黑与划线
    function clean(node) {
        const out = [];
        const walk = n => {
            for (const c of n.childNodes) {
                if (c.nodeType === 3)
                    out.push(esc(c.nodeValue));
                else if (c.nodeType === 1) {
                    const tag = c.tagName;
                    if (tag === 'BR')
                        out.push('<br>');
                    else if (tag === 'S' || tag === 'STRIKE') {
                        out.push('<s>');
                        walk(c);
                        out.push('</s>');
                    }
                    else if (tag === 'SPAN' && c.classList.contains('ev-redact')) {
                        out.push('<span class="ev-redact">');
                        walk(c);
                        out.push('</span>');
                    }
                    else if (tag === 'DIV' || tag === 'P') {
                        if (out.length && out[out.length - 1] !== '<br>')
                            out.push('<br>');
                        walk(c);
                    }
                    else
                        walk(c);
                }
            }
        };
        walk(node);
        return out.join('').replace(/(<br>)+$/, '');
    }
    function wrapSelection(tagHtml) {
        const s = getSelection();
        if (!s.rangeCount || s.isCollapsed) {
            toast('先在纸上选中要处理的文字');
            return;
        }
        const r = s.getRangeAt(0), be = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer.closest('.ev-block') : r.commonAncestorContainer.parentElement.closest('.ev-block');
        if (!be)
            return;
        const w = document.createElement(tagHtml === 's' ? 's' : 'span');
        if (tagHtml !== 's')
            w.className = 'ev-redact';
        w.appendChild(r.extractContents());
        r.insertNode(w);
        s.removeAllRanges();
        const it = itemById(S.editing), b = it && it.blocks[+be.dataset.b];
        if (b) {
            commit();
            b.html = clean(be);
            schedSave();
        }
    }
    /* ---------------- 工具条动作 ---------------- */
    function onBar(e) {
        const t = e.target.closest('[data-act]');
        if (!t)
            return;
        const a = t.dataset.act;
        if (e.type === 'click' && (t.tagName === 'SELECT' || t.tagName === 'INPUT'))
            return;
        if (e.type === 'change' && !(t.tagName === 'SELECT')) {
            if (t.type === 'range') {
                renderList();
            }
            return;
        }
        act(a, t);
    }
    function act(a, t) {
        cancelActiveDrag();
        const s = S.sel;
        if (!s)
            return;
        if (s.type === 'item') {
            const it = itemById(s.id);
            if (!it)
                return;
            const bi = S.editing === it.id ? (S.picked != null ? S.picked : S.focusBlock) : null, blk = bi != null ? it.blocks[bi] : null;
            switch (a) {
                case 'edit':
                    enterEdit(it);
                    toast('点纸面空白处开始写；选中文字可以涂黑或划掉');
                    return;
                case 'done':
                    exitEdit();
                    render();
                    return;
                case 'blockdel':
                    if (bi != null)
                        deleteBlock(bi);
                    return;
                case 'font':
                    S.ink.font = t.value;
                    S.ink.manual = true;
                    if (blk) {
                        commit();
                        blk.font = t.value;
                        changed(true);
                        refocus(it);
                    }
                    else
                        bar._html = '';
                    render();
                    return;
                case 'fs-':
                case 'fs+': {
                    const k = a === 'fs+' ? 1.15 : 1 / 1.15;
                    S.ink.fs = Math.max(0.4, Math.min(6, S.ink.fs * k));
                    if (blk) {
                        commit();
                        blk.fs = Math.max(0.4, Math.min(8, (blk.fs || 1) * k));
                        changed(true);
                        refocus(it);
                    }
                    return;
                }
                case 'ink':
                    S.ink.color = t.dataset.v;
                    S.ink.manual = true;
                    if (blk) {
                        commit();
                        blk.color = t.dataset.v;
                        changed(true);
                        refocus(it);
                    }
                    bar._html = '';
                    render();
                    return;
                case 'redact':
                    wrapSelection('redact');
                    return;
                case 'strike':
                    wrapSelection('s');
                    return;
                case 'stamp': {
                    commit();
                    const txt = /[\u4e00-\u9fff]/.test(app.names?.world || '中') ? '绝 密' : 'CONFIDENTIAL';
                    it.blocks.push({ type: 'stamp', x: 0.52, y: 0.06, w: 0.4, font: 'ZCOOLQingKe', fs: 2.2, color: '#a3221c', r: -9, html: txt });
                    S.focusBlock = it.blocks.length - 1;
                    S.picked = null;
                    changed(true);
                    focusBlock(it, it.blocks.length - 1);
                    return;
                }
                case 'form': {
                    commit();
                    const f = S.ink.font, c = S.ink.color === '#f3efe6' ? '#f3efe6' : '#1f1d1b';
                    const rows = ['档案编号', '姓名 / 代号', '所属 / 身份', '最后出现地点', '关联人物', '备注'];
                    it.blocks.push({ type: 'text', x: 0.08, y: 0.06, w: 0.84, font: f, fs: 1.25, color: c, html: '内部资料　仅供查阅' });
                    rows.forEach((r, i) => it.blocks.push({ type: 'text', x: 0.08, y: 0.14 + i * 0.075, w: 0.84, font: f, fs: 0.95, color: c, html: `${r}：＿＿＿＿＿＿＿＿＿＿＿＿` }));
                    changed(true);
                    return;
                }
                case 'addphoto':
                    fileInput._target = { id: it.id, block: true };
                    fileInput.click();
                    return;
                case 'photo':
                    fileInput._target = { id: it.id };
                    fileInput.click();
                    return;
                case 'filter':
                    if (it.photo) {
                        commit();
                        it.photo.filter = t.value;
                        changed(true);
                    }
                    return;
                case 'pcut':
                    if (it.photo) {
                        commit();
                        it.photo.cut = !it.photo.cut;
                        changed(true);
                    }
                    return;
                case 'top':
                    commit();
                    it.z = maxZ() + 1;
                    for (const c of items())
                        if (c.binds && c.binds.includes(it.id))
                            c.z = it.z;
                    changed();
                    return;
                case 'bottom':
                    commit();
                    it.z = Math.min(...items().map(i => i.z || 0)) - 1;
                    changed();
                    return;
                case 'dup': {
                    commit();
                    const c = clone(it);
                    c.id = nid('i');
                    c.x = normX(it.x + 18 / M().view.s);
                    c.y = it.y + 18 / M().view.s;
                    c.z = maxZ() + 1;
                    delete c.binds;
                    if (c.v != null)
                        c.v = (Math.random() * 4294967296) >>> 0;
                    items().push(c);
                    S.sel = { type: 'item', id: c.id };
                    changed(true);
                    return;
                }
                case 'del':
                    commit();
                    exitEdit(true);
                    deleteItem(it);
                    S.sel = null;
                    changed(true);
                    return;
                case 'flip':
                    flipClip(it);
                    return;
                case 'unclip':
                    commit();
                    delete it.binds;
                    it.x = normX(it.x + 30 / M().view.s);
                    changed();
                    toast('夹子松开了，纸还留在原处');
                    return;
            }
        }
        if (s.type === 'pin') {
            const p = pinById(s.id);
            if (!p)
                return;
            switch (a) {
                case 'psize-':
                case 'psize+':
                    commit();
                    p.size = clamp(Math.round(((p.size || 1) + (a === 'psize+' ? 0.15 : -0.15)) * 20) / 20, 0.4, 2.5);
                    changed();
                    return;
                case 'thread':
                    S.threadFrom = p.id;
                    render();
                    foot();
                    toast('点另一枚图钉，或在空白处点一下自动插钉');
                    return;
                case 'restyle': {
                    const list = cat.props.filter(x => x.group === 'pin').map(x => x.id);
                    if (!list.length) return;
                    commit();
                    p.style = list[(list.indexOf(p.style) + 1) % list.length];
                    changed();
                    return;
                }
                case 'unpin':
                    commit();
                    p.on = null;
                    changed();
                    return;
                case 'unlabel':
                    commit();
                    delete p.label;
                    changed();
                    return;
                case 'del':
                    commit();
                    deletePin(p);
                    S.sel = null;
                    changed();
                    return;
            }
        }
        if (s.type === 'thread') {
            const th = threads().find(x => x.id === s.id);
            if (!th)
                return;
            switch (a) {
                case 'tcolor':
                    commit();
                    th.color = t.dataset.v;
                    S.threadColor = th.color;
                    syncThreadColor();
                    changed();
                    return;
                case 'sag-':
                    commit();
                    th.sag = Math.max(0, (th.sag ?? 0.07) - 0.03);
                    changed();
                    return;
                case 'sag+':
                    commit();
                    th.sag = Math.min(0.45, (th.sag ?? 0.07) + 0.03);
                    changed();
                    return;
                case 'del':
                    commit();
                    S.doc.threads = threads().filter(x => x !== th);
                    S.sel = null;
                    changed();
                    return;
            }
        }
        if (s.type === 'mark') {
            const m = markById(s.id);
            if (!m)
                return;
            switch (a) {
                case 'mcolor':
                    commit();
                    m.color = t.dataset.v;
                    S.markColor = m.color;
                    changed();
                    if (S.tab === 'mark')
                        renderBody();
                    return;
                case 'mw-':
                case 'mw+':
                    commit();
                    m.w = clamp(Math.round(((m.w || 1) * (a === 'mw+' ? 1.25 : 0.8)) * 100) / 100, 0.5, 3);
                    changed();
                    return;
                case 'mdash':
                    commit();
                    m.dash = !m.dash;
                    changed();
                    return;
                case 'mflip':
                    commit();
                    [m.x1, m.y1, m.x2, m.y2] = [m.x2, m.y2, m.x1, m.y1];
                    m.bend = -(m.bend || 0);
                    if (m.pts)
                        m.pts.reverse();
                    normMark(m);
                    changed();
                    return;
                case 'mbend':
                    commit();
                    if (m.bend || (m.pts && m.pts.length)) {
                        m.bend = 0;
                        delete m.pts;
                    }
                    else
                        m.bend = 0.34;
                    changed();
                    return;
                case 'mhead':
                    commit();
                    m.type = m.type === 'arrow' ? 'line' : 'arrow';
                    delete m.wave;
                    changed();
                    return;
                case 'redraw':
                    commit();
                    m.seed = ((m.seed || 0) + 0x9e3779b9) >>> 0;
                    m.var = ((m.var || 0) + 1 + Math.floor(Math.random() * 58)) % 60;
                    changed();
                    return;
                case 'dup': {
                    commit();
                    const c = clone(m), d = 20 / M().view.s;
                    c.id = nid('m');
                    c.x1 += d;
                    c.x2 += d;
                    c.y1 += d;
                    c.y2 += d;
                    if (c.pts)
                        c.pts = c.pts.map(q => [q[0] + d, q[1] + d]);
                    c.var = Math.floor(Math.random() * 60);
                    normMark(c);
                    marks().push(c);
                    S.sel = { type: 'mark', id: c.id };
                    changed();
                    return;
                }
                case 'del':
                    commit();
                    S.doc.marks = marks().filter(x => x !== m);
                    S.sel = null;
                    changed();
                    return;
            }
        }
    }
    function refocus(it) { if (S.focusBlock != null && S.picked == null)
        focusBlock(it, S.focusBlock); }
    function flipClip(c) {
        // 翻页：最上面那张翻到这一叠的最下面
        const papers = c.binds.map(itemById).filter(Boolean).sort((a, b) => (b.z || 0) - (a.z || 0));
        if (papers.length < 2) {
            toast('这个夹子只夹着一张纸');
            return;
        }
        commit();
        const minZ = Math.min(...papers.map(p => p.z || 0));
        papers[0].z = minZ - 0.5;
        const sorted = papers.slice(1).concat(papers[0]);
        sorted.reverse().forEach((p, i) => { p.z = minZ + i; });
        changed();
    }
    /* ---------------- 墙面模式 ---------------- */
    function applyWall() {
        const w = S.doc.wall || {}, on = !!w.on;
        const stage = stageEl();
        if (on) {
            stage.style.setProperty('--ev-wall', `url("${new URL(BASE + 'assets/wall/' + (w.tex || 'wall-cork') + '.webp', location.href).href}")`);
        }
        layer.classList.toggle('ev-lamp', on && w.lamp !== false);
    }
    document.addEventListener('pointermove', e => { if (!layer || !layer.classList.contains('ev-lamp'))
        return; const r = layer.getBoundingClientRect(); layer.style.setProperty('--lx', (e.clientX - r.left) + 'px'); layer.style.setProperty('--ly', (e.clientY - r.top) + 'px'); }, { passive: true });
    /* ---------------- 面板 ---------------- */
    function buildPanel() {
        panel = h('aside', 'ev-panel');
        panel.id = 'evPanel' + (cfg.suffix || '');
        if (cfg.panelClass)
            panel.classList.add(cfg.panelClass);
        panel.hidden = true;
        panel.innerHTML = `<header class="ev-head"><div class="ev-title"><b>标签</b><span lang="en">EVIDENCE</span></div><button class="ev-eye" id="evEye" data-p="show"></button><button class="ev-x" data-p="close" title="收起面板（标签仍留在地图上）">✕</button></header>
      <div class="ev-hidden-note" id="evHiddenNote" hidden>地图上的标签已隐藏<button data-p="show">显示</button></div>
      <div class="ev-modes"><button data-p="mode" data-v="select" class="on">摆放</button><button data-p="mode" data-v="thread">绕线</button>
        <span class="ev-tcolors">${Object.keys(THREAD).map(k => `<button data-p="tcolor" data-v="${k}" style="--c:${THREAD[k][1]}" class="${k === 'red' ? 'on' : ''}" title="线的颜色"></button>`).join('')}</span></div>
      <nav class="ev-tabs">${TABS.map(([k, n]) => `<button data-p="tab" data-v="${k}"${k === 'paper' ? ' class="on"' : ''}>${n}</button>`).join('')}</nav>
      <div class="ev-body" id="evBody"></div>
      <footer class="ev-foot" id="evFoot"></footer>`;
        document.body.appendChild(panel);
        panel.addEventListener('click', e => {
            const b = e.target.closest('[data-p]');
            if (!b)
                return;
            const p = b.dataset.p, v = b.dataset.v;
            if (p === 'close')
                return toggle(false);
            if (p === 'mode') {
                S.mode = v;
                S.threadFrom = null;
                S.cursor = null;
                if (S.editing)
                    exitEdit();
                S.sel = null;
                if (v === 'thread') {
                    S.markTool = null;
                    S.armed = null;
                    syncArmed();
                    if (S.tab === 'mark')
                        renderBody();
                }
                panel.querySelectorAll('[data-p=mode]').forEach(x => x.classList.toggle('on', x.dataset.v === v));
                foot();
                render();
                return;
            }
            if (p === 'tcolor') {
                S.threadColor = v;
                syncThreadColor();
                if (S.sel && S.sel.type === 'thread')
                    act('tcolor', b);
                return;
            }
            if (p === 'tab') {
                const switched = S.tab !== v;
                S.tab = v;
                if (v !== 'mark' && S.markTool) {
                    S.markTool = null;
                    syncArmed();
                    render();
                }
                panel.querySelectorAll('[data-p=tab]').forEach(x => x.classList.toggle('on', x.dataset.v === v));
                renderBody();
                if (switched)
                    panel.querySelector('#evBody').scrollTop = 0;
                return;
            }
            if (p === 'wall') {
                commit();
                S.doc.wall = Object.assign({ on: false, tex: 'wall-cork', lamp: true }, S.doc.wall);
                if (v === 'on')
                    S.doc.wall.on = !S.doc.wall.on;
                else if (v === 'lamp')
                    S.doc.wall.lamp = !S.doc.wall.lamp;
                else {
                    S.doc.wall.tex = v;
                    S.doc.wall.on = true;
                }
                changed();
                renderBody();
                return;
            }
            if (p === 'show') {
                setHidden(!S.doc.hidden);
                return;
            }
            if (p === 'mtool') {
                S.markTool = S.markTool === v ? null : v;
                S.armed = null;
                if (S.markTool && S.mode === 'thread') {
                    S.mode = 'select';
                    S.threadFrom = null;
                    panel.querySelectorAll('[data-p=mode]').forEach(x => x.classList.toggle('on', x.dataset.v === 'select'));
                }
                syncArmed();
                renderBody();
                render();
                return;
            }
            if (p === 'mcolor') {
                S.markColor = v;
                if (S.sel && S.sel.type === 'mark')
                    act('mcolor', b);
                else
                    renderBody();
                return;
            }
            if (p === 'mw') {
                S.markW = +v;
                const m = S.sel && S.sel.type === 'mark' && markById(S.sel.id);
                if (m) {
                    commit();
                    m.w = S.markW;
                    changed();
                }
                renderBody();
                return;
            }
            if (p === 'pinall') {
                commit();
                for (const q of pins()) {
                    q.size = S.doc.pinSize || 1;
                    pinStamp(q);
                }
                changed();
                toast('地图上的图钉都换成了这个大小（以现在的视野为准）');
                return;
            }
            if (p === 'rm') {
                e.stopPropagation();
                removeEntry(b.dataset.k, b.dataset.id);
                return;
            }
            if (p === 'go') {
                goTo(b.dataset.k, b.dataset.id);
                return;
            }
            if (p === 'photo') {
                const m = M();
                fileInput._target = null;
                const inp = h('input');
                inp.type = 'file';
                inp.accept = 'image/*';
                inp.onchange = () => { const f = inp.files && inp.files[0]; if (f)
                    addPhotoFile(f, m.vw / 2, m.vh / 2); };
                inp.click();
                return;
            }
        });
        panel.addEventListener('input', e => {
            if (e.target.dataset.p === 'pinsize') {
                S.doc.pinSize = +e.target.value;
                const o = panel.querySelector('[data-o=pinsize]');
                if (o)
                    o.textContent = Math.round(S.doc.pinSize * 100) + '%';
                schedSave();
            }
        });
        panel.addEventListener('pointerdown', e => {
            const t = e.target.closest('[data-asset]');
            if (!t || e.button > 0)
                return;
            e.preventDefault();
            const id = t.dataset.asset, a = catById.get(id), start = [e.clientX, e.clientY];
            let dragging = false;
            onWindowDrag(e.pointerId, ev => {
                if (!dragging && Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) > 6) {
                    dragging = true;
                    ghost.src = `${BASE}assets/${a.thumb}`;
                    ghost.hidden = false;
                    ghost.classList.toggle('pin', a.group === 'pin');
                    ghost.style.width = a.group === 'pin' ? (40 * (S.doc.pinSize || 1)) + 'px' : '';
                }
                if (dragging)
                    ghost.style.transform = `translate(${ev.clientX}px,${ev.clientY}px) translate(-50%,-${a.group === 'pin' ? 92 : 50}%)`;
            }, ev => {
                ghost.hidden = true;
                if (a.group === 'pin')
                    S.pinStyle = id;
                if (!dragging) {
                    S.armed = S.armed === id ? null : id;
                    S.markTool = null;
                    syncArmed();
                    return;
                }
                const r = M().cv.getBoundingClientRect();
                if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)
                    return;
                const over = document.elementFromPoint(ev.clientX, ev.clientY);
                if (over && over.closest('.ev-panel, .ev-bar'))
                    return;
                place(id, ev.clientX - r.left, ev.clientY - r.top, ev.clientX, ev.clientY);
            }, () => {
                ghost.hidden = true;
            });
        });
        syncHiddenUi();
    }
    function syncThreadColor() { if (!panel) return; panel.querySelectorAll('[data-p=tcolor]').forEach(x => x.classList.toggle('on', x.dataset.v === S.threadColor)); }
    function syncHiddenUi() {
        const eye = panel && panel.querySelector('#evEye');
        if (!eye)
            return;
        const hid = !!S.doc.hidden, want = hid ? 'off' : 'on';
        if (eye.dataset.state !== want) {
            eye.dataset.state = want;
            eye.innerHTML = (hid ? EYE_OFF : EYE) + `<span>${hid ? '显示标签' : '隐藏标签'}</span>`;
            eye.title = hid ? '把地图上的标签显示回来' : '暂时隐藏地图上的全部标签（不会删除）';
            eye.classList.toggle('off', hid);
            panel.querySelector('#evHiddenNote').hidden = !hid;
        }
    }
    function syncArmed() {
        panel.querySelectorAll('[data-asset]').forEach(x => x.classList.toggle('armed', x.dataset.asset === S.armed));
        stageEl().classList.toggle('ev-armed', !!S.armed);
        stageEl().classList.toggle('ev-drawing', !!S.markTool);
        foot();
    }
    function foot() {
        const f = panel && panel.querySelector('#evFoot');
        if (!f)
            return;
        const a = S.armed && catById.get(S.armed), tool = S.markTool && MARK_TOOLS.find(t => t[0] === S.markTool);
        if (document.documentElement.classList.contains('m-app')) {
            f.textContent = a ? `点地图放下「${a.name}」，再点素材可取消。`
                : tool ? `在地图上${tool[3] === 'glyph' ? '点一下' : '拖动'}画「${toolName(tool)}」，再点笔停用。`
                    : S.mode === 'thread' ? (S.threadFrom ? '点下一枚图钉接线，点空白处插钉。' : '点图钉开始绕线，点空白处插钉。')
                        : '点选素材，再点地图放下。双击纸张写字。';
            return;
        }
        f.textContent = a ? `在地图上点一下，放下「${a.name}」· Esc 取消`
            : tool ? `在地图上${tool[3] === 'glyph' ? '点一下放下，或按住拖出大小，画' : '按住拖动画'}「${toolName(tool)}」；可以连着画 · Esc 或再点一下这支笔停下`
                : S.mode === 'thread' ? (S.threadFrom ? '点下一枚图钉，或在空白处点一下自动插钉；线会一路绕下去 · Esc 结束这一串' : '点一枚图钉开始（或在空白处点一下插钉），也可以从一枚钉直接拖到另一枚')
                    : '拖到地图上，或点一下再到地图上点位置。双击纸张写字；图片可直接拖进地图或粘贴。';
    }
    function thumb(a) { return `<button class="ev-th ev-g-${a.group || a.kind}${S.armed === a.id ? ' armed' : ''}" data-asset="${a.id}" title="${esc(a.name)}"><img src="${BASE}assets/${a.thumb}" alt="" draggable="false"><span>${esc(a.name)}</span></button>`; }
    function renderBody() {
        const body = panel && panel.querySelector('#evBody');
        if (!body || !cat)
            return;
        body.classList.toggle('is-list', S.tab === 'list');
        if (S.tab === 'paper') {
            body.innerHTML = Object.entries(cat.eras).map(([k, n]) => { const list = cat.papers.filter(p => p.era === k); return list.length ? `<h4>${esc(n)}</h4><div class="ev-grid">${list.map(thumb).join('')}</div>` : ''; }).join('');
        }
        else if (S.tab === 'frame') {
            body.innerHTML = `<div class="ev-grid">${cat.frames.map(thumb).join('')}</div><button class="ev-wide" data-p="photo">导入一张照片…</button><p class="ev-note">把相框放到地图上，选中它点「放照片」；也可以把图片文件直接拖进地图、或复制后按 Ctrl+V。</p>`;
        }
        else if (S.tab === 'wall') {
            const w = Object.assign({ on: false, tex: 'wall-cork', lamp: true }, S.doc.wall);
            body.innerHTML = `<button class="ev-wide${w.on ? ' on' : ''}" data-p="wall" data-v="on">${w.on ? '关闭侦探墙模式' : '开启侦探墙模式'}</button>
        <div class="ev-grid walls">${cat.walls.map(x => `<button class="ev-th${w.on && w.tex === x.id ? ' armed' : ''}" data-p="wall" data-v="${x.id}"><img src="${BASE}assets/${x.thumb}" alt=""><span>${esc(x.name)}</span></button>`).join('')}</div>
        <button class="ev-wide${w.lamp ? ' on' : ''}" data-p="wall" data-v="lamp">台灯光：${w.lamp ? '开' : '关'}</button>
        <p class="ev-note">侦探墙模式下，地图像一张印出来的大图，四周露出墙面，台灯的光跟着鼠标走。</p>`;
        }
        else if (S.tab === 'mark') {
            body.innerHTML = MARK_GROUPS.map(([gk, gn]) => `<h4>${gn}</h4><div class="ev-grid marks${gk === 'glyph' ? ' glyphs' : ''}">${MARK_TOOLS.filter(t => t[3] === gk).map(t => `<button class="ev-th ev-tool${S.markTool === t[0] ? ' armed' : ''}" data-p="mtool" data-v="${t[0]}" title="${toolName(t)}" style="color:${S.markColor}"><svg viewBox="0 0 90 56" aria-hidden="true">${toolPreview(t[0])}</svg><span>${toolName(t)}</span></button>`).join('')}</div>`).join('') + `
        <h4>笔色</h4><div class="ev-swatches">${MARK_INKS.map(([c, n]) => `<button data-p="mcolor" data-v="${c}" class="${S.markColor === c ? 'on' : ''}" style="--c:${c}" title="${n}"><i></i>${n}</button>`).join('')}</div>
        <h4>粗细</h4><div class="ev-seg">${[[0.7, '细'], [1, '中'], [1.5, '粗']].map(([w, n]) => `<button data-p="mw" data-v="${w}" class="${S.markW === w ? 'on' : ''}">${n}</button>`).join('')}</div>
        <p class="ev-note">选一支笔，在地图上按住拖动画出来（符号点一下就放）；可以连着画，Esc 或再点一下这支笔就停。每一笔的手势都不一样，不满意点「重画」换一种。线和箭头：拖两头改方向，拖线上的小加号加节点、拖节点弯曲，双击节点删掉；圈、框和符号拖对角改大小，按住 Shift 画正的。</p>`;
        }
        else if (S.tab === 'list') {
            renderList(true);
            return;
        }
        else {
            const list = cat.props.filter(p => p.group === S.tab);
            const ps = S.doc.pinSize || 1;
            body.innerHTML = `<div class="ev-grid props${S.tab === 'pin' ? ' pins' : ''}">${list.map(thumb).join('')}</div>`
                + (S.tab === 'pin' ? `<div class="ev-sizer"><span>新图钉大小</span><input type="range" data-p="pinsize" min="0.4" max="2.5" step="0.05" value="${ps}"><b data-o="pinsize">${Math.round(ps * 100)}%</b></div><button class="ev-wide" data-p="pinall">地图上所有图钉都用这个大小</button>
            <p class="ev-note">图钉不用起名字，拖上去就插好。钉在纸上，纸就跟着它；选中一枚可以单独调大小。切到「绕线」，依次点图钉（或空白处）就一路拉线。</p>`
                    : S.tab === 'clip' ? '<p class="ev-note">把夹子拖到一张或几张叠在一起的纸上就夹住了；之后拖夹子或这叠里任意一张，整叠一起走。把纸塞到夹子底下也会被夹进去。按住 Alt 拖夹子只挪夹子，按住 Alt 拖纸把它抽出来；双击夹子翻页。</p>' : '');
        }
        foot();
    }
    function sheetTitle(it) { const b = (it.blocks || []).find(b => (b.type === 'text' || b.type === 'stamp') && b.html); const t = b ? b.html.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) : ''; return t || (it.kind === 'photo' ? '照片' : assetOf(it)?.name || '纸张'); }
    const COLOR_OF = s => /red/.test(s) ? '#c0272d' : /yellow|brass|gold/.test(s) ? '#c49a1d' : /blue/.test(s) ? '#2f5bb3' : /green/.test(s) ? '#2f8a4a' : /white|pearl-white/.test(s) ? '#e6e1d6' : /black/.test(s) ? '#222' : '#9a9a9a';
    function renderList(force) {
        if (!panel || panel.hidden || (S.tab !== 'list' && !force))
            return;
        const body = panel.querySelector('#evBody');
        if (!body || S.tab !== 'list')
            return;
        const row = (k, id, dot, text, sub) => `<div class="ev-row" role="button" tabindex="0" data-p="go" data-k="${esc(k)}" data-id="${esc(id)}">${dot}<span class="ev-row-t">${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><button class="ev-rm" data-p="rm" data-k="${esc(k)}" data-id="${esc(id)}" title="删除">×</button></div>`;
        const sec = (name, list, empty) => `<h4>${name} · ${list.length}</h4>${list.length ? list.join('') : `<p class="ev-note">${empty}</p>`}`;
        const sheets = items().filter(isSheet), props = items().filter(i => !isSheet(i));
        const where = it => it.on ? `贴在「${sheetTitle(itemById(it.on) || {})}」上` : '地图上';
        const pinNo = new Map(pins().map((p, i) => [p.id, i + 1]));
        const pinLabel = p => p ? `${p.label || pinName(p)} #${pinNo.get(p.id)}` : '?';
        const customLabels = (!cfg.noWall && app && Array.isArray(app.customLabels)) ? app.customLabels : [];
        const insTier = (cl) => G0.Inscribe ? `${G0.Inscribe.presetLabel(cl.preset)} · ${G0.Inscribe.tierLabel(cl.minLv, cl.maxLv)} · ${cl.pts?.length >= 2 ? '曲线' + cl.pts.length + '点' : '单点'}` : '';
        const html = [
            ...(!cfg.noWall ? [sec('地图嵌字', customLabels.map(cl => row('inscribe', cl.id, `<i style="--c:${cl.color || '#5f88a8'}"></i>`, cl.text || '（未命名）', insTier(cl))), '还没有自定义嵌字，可在左侧工具栏打开「嵌字」添加。')] : []),
            sec('纸张与照片', sheets.map(it => { const pinned = pins().some(p => p.on === it.id), clipped = items().some(c => c.binds && c.binds.includes(it.id)); return row('item', it.id, '<i class="sq"></i>', sheetTitle(it), [it.kind === 'photo' ? '照片' : assetOf(it)?.name, clipped ? '夹在一叠里' : '', pinned ? '已钉住' : ''].filter(Boolean).join(' · ')); }), '地图上还没有纸张。'),
            sec('图钉', pins().map(p => { const n = threads().filter(t => t.a === p.id || t.b === p.id).length, host = p.on && itemById(p.on); return row('pin', p.id, `<i style="--c:${COLOR_OF(p.style)}"></i>`, pinLabel(p), [host ? `钉在「${sheetTitle(host)}」上` : '地图上', n ? `${n} 根线` : '', Math.round((p.size || 1) * 100) + '%'].filter(Boolean).join(' · ')); }), '还没有图钉。'),
            sec('线', threads().map(t => row('thread', t.id, `<i class="ln" style="--c:${(THREAD[t.color] || THREAD.red)[1]}"></i>`, t.label || `${pinLabel(pinById(t.a))} — ${pinLabel(pinById(t.b))}`, t.label ? `${pinLabel(pinById(t.a))} — ${pinLabel(pinById(t.b))}` : '')), '还没有拉线。'),
            sec('标注', marks().map(m => row('mark', m.id, `<i class="ln" style="--c:${m.color}"></i>`, markName(m), '')), '还没有箭头、线、圈或符号。'),
            sec('夹具与小物件', props.map(it => row('item', it.id, '<i class="sq prop"></i>', assetOf(it)?.name || '小物件', isClip(it) ? (it.binds ? `夹住 ${it.binds.length} 张` : '没夹东西') : where(it))), '还没有夹子、胶带或小纸件。'),
        ].join('');
        body.innerHTML = html;
        foot();
    }
    function goTo(k, id) {
        if (k === 'inscribe') {
            if (G0.Inscribe)
                G0.Inscribe.openFor(id, true);
            return;
        }
        const m = M();
        let x, y, sel;
        if (k === 'pin') {
            const p = pinById(id);
            if (!p)
                return;
            x = p.x;
            y = p.y;
            sel = { type: 'pin', id };
        }
        else if (k === 'item') {
            const it = itemById(id);
            if (!it)
                return;
            x = it.x;
            y = it.y;
            sel = { type: 'item', id };
        }
        else if (k === 'thread') {
            const t = threads().find(q => q.id === id), a = t && pinById(t.a), b = t && pinById(t.b);
            if (!a || !b)
                return;
            let bx = b.x;
            const W = worldW();
            if (Math.abs(bx - a.x) > W / 2)
                bx += bx > a.x ? -W : W;
            x = normX((a.x + bx) / 2);
            y = (a.y + b.y) / 2;
            sel = { type: 'thread', id };
        }
        else if (k === 'mark') {
            const q = markById(id);
            if (!q)
                return;
            x = normX((q.x1 + q.x2) / 2);
            y = (q.y1 + q.y2) / 2;
            sel = { type: 'mark', id };
        }
        unhide();
        if (S.editing)
            exitEdit(true);
        S.sel = sel;
        m.flyTo(x, y, Math.max(3, m.zoomRel ? Math.min(8, m.zoomRel()) : 5));
        render();
    }
    function removeEntry(k, id) {
        if (k === 'inscribe') {
            if (G0.Inscribe)
                G0.Inscribe.removeById(id);
            renderList();
            return;
        }
        commit();
        if (k === 'pin') {
            const p = pinById(id);
            if (p)
                deletePin(p);
        }
        else if (k === 'item') {
            const it = itemById(id);
            if (it) {
                if (S.editing === id)
                    exitEdit(true);
                deleteItem(it);
            }
        }
        else if (k === 'thread')
            S.doc.threads = threads().filter(t => t.id !== id);
        else if (k === 'mark')
            S.doc.marks = marks().filter(m => m.id !== id);
        if (S.sel && S.sel.id === id)
            S.sel = null;
        changed(true);
    }
    function setHidden(hid) {
        if (!app || !app.data)
            return;
        hid = !!hid;
        if (hid === !!S.doc.hidden) {
            notify();
            return;
        }
        commit();
        S.doc.hidden = hid;
        if (hid) {
            exitEdit(true);
            S.sel = null;
            S.armed = null;
            S.markTool = null;
            S.threadFrom = null;
            S.cursor = null;
            syncArmed();
            toast('地图上的标签已隐藏；点「显示标签」就回来');
        }
        changed();
        if (S.open)
            renderBody();
    }
    /* ---------------- 对外 ---------------- */
    function toggle(open) {
        if (!app || !app.data || !panel)
            return;
        const want = open === undefined ? !S.open : !!open;
        if (want && onTerrain()) return;
        if (want && inHistory()) {
            toast('历史地图里不显示标签；回到地图再打开');
            notify();
            return;
        }
        if (want === S.open) {
            notify();
            return;
        }
        S.open = want;
        panel.hidden = !want;
        if (!want) {
            exitEdit();
            S.sel = null;
            S.armed = null;
            S.threadFrom = null;
            S.cursor = null;
            S.markTool = null;
            syncArmed();
        }
        else {
            renderBody();
        }
        document.body.classList.toggle(cfg.suffix ? 'ev-open' + cfg.suffix : 'ev-open', want);
        if (want)
            (cfg.onOpen ? cfg.onOpen() : (G0.Evidence && G0.Evidence._hookOpen && G0.Evidence._hookOpen()));
        render();
        notify();
    }
    const count = () => items().length + pins().length + threads().length + marks().length;
    function notify() { if (cfg.notify) {
        cfg.notify({ open: S.open, hidden: !!S.doc.hidden, count: count() });
        return;
    } try {
        if (window.parent !== window)
            window.parent.postMessage({ channel: 'daylight-atlas', type: 'evidence', scope: board?.site.kind, place: board?.name, open: S.open, hidden: !!S.doc.hidden, count: count(), terrain: onTerrain(), history: inHistory() }, location.origin);
    }
    catch (_) { } }
    let toastTimer = 0;
    function toast(s) { const t = $('toast'); if (!t)
        return; t.textContent = s; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 3200); }
    function fromMarkers(markers) {
        const d = emptyDoc();
        for (const m of markers || [])
            d.pins.push({ id: 'p' + (d.seq++).toString(36), style: 'pin-01-red', x: m.x, y: m.y, on: null, label: m.n || '' });
        return d;
    }
    function load(doc, markers) {
        cancelActiveDrag();
        cancelPending();
        missingPhotos.clear();
        if (board) switchBoard(null);
        exitEdit(true);
        clearDom();
        S.doc = normDoc(doc && doc.v === 1 ? clone(doc) : fromMarkers(markers));
        if (!cfg.suffix) {
            TOWNS = S.doc.towns && typeof S.doc.towns === 'object' ? S.doc.towns : {};
            delete S.doc.towns;
        }
        S.sel = null;
        S.armed = null;
        S.threadFrom = null;
        S.markTool = null;
        S.cursor = null;
        S.undo = [];
        undoTokens.length = 0;
        S.redo = [];
        S.dirtyAll = true;
        for (const id of photoIds())
            photoUrl(id);
        render();
        renderBody();
        notify();
    }
    // 兼容旧存档：单独钉在地图上、写了名字的图钉同时记成旧版“标记”
    function markers() { return world.doc.pins.filter(p => !p.on && p.label).map(p => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, n: p.label })); }
    async function photosFor(doc) {
        const out = {};
        if (!doc)
            return out;
        const ids = new Set();
        for (const d of [doc, ...Object.values(doc.towns || {})])
            for (const it of (d && d.items) || []) {
                if (it.photo?.id)
                    ids.add(it.photo.id);
                for (const b of it.blocks || [])
                    if (b.type === 'photo' && b.photo)
                        ids.add(b.photo);
            }
        const missing = [];
        for (const id of ids) {
            const v = S.photos.get(id) || await photoDb.get(id);
            if (v)
                out[id] = v;
            else
                missing.push(id);
        }
        if (missing.length)
            throw new Error('笔记有 ' + missing.length + ' 张照片在本机存储中缺失（如 ' + missing[0] + '），已停止导出以免生成缺图文件；请删除这些笔记或重新添加照片');
        return out;
    }
    async function importPhotos(map, doc) {
        // map 缺失/为空时不跳过校验：笔记引用了照片却没图随文件来，仍要明确失败。
        if (!map || typeof map !== 'object') map = {};
        const remap = new Map();
        const validIds = new Set();
        const writtenIds = [];
        const rollbackWritten = async () => {
            for (const target of writtenIds.reverse()) {
                S.photos.delete(target);
                await photoDb.del(target).catch(() => false);
            }
        };
        try {
            for (const [id, v] of Object.entries(map)) {
                if (!/^ph[a-z0-9]+$/.test(id) || typeof v !== 'string' || v.length > 25 * 1024 * 1024 || !/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(v)) continue;
                validIds.add(id);
                const prior = S.photos.get(id) || await photoDb.get(id);
                if (prior === v) {
                    missingPhotos.delete(id);
                    S.photos.set(id, v);
                    continue;
                }
                // 导入副本可能与旧档共享照片编号，不能用新图覆盖其他世界的笔记。
                const target = prior ? 'ph' + crypto.randomUUID().replaceAll('-', '') : id;
                if (await photoDb.put(target, v) !== target) throw Error('照片保存失败，导入已停止');
                writtenIds.push(target);
                if (target !== id) remap.set(id, target);
                if (typeof missingPhotos !== 'undefined') missingPhotos.delete(target);
                S.photos.set(target, v);
            }
            if (doc)
                for (const page of [doc, ...Object.values(doc.towns || {})]) {
                    for (const item of page?.items || []) {
                        if (item.photo && remap.has(item.photo.id)) item.photo.id = remap.get(item.photo.id);
                        for (const block of item.blocks || [])
                            if (block.type === 'photo' && remap.has(block.photo)) block.photo = remap.get(block.photo);
                    }
                }
            // 核对最终引用：文件里引用了照片但图没随文件来（或条目无效跳过）时明确失败，不静默缺图
            if (doc) {
                const missing = [];
                for (const page of [doc, ...Object.values(doc.towns || {})])
                    for (const item of page?.items || []) {
                        const refs = [];
                        if (item.photo) refs.push(item.photo.id);
                        for (const b of item.blocks || [])
                            if (b.type === 'photo') refs.push(b.photo);
                        for (const id of refs) {
                            if (missing.includes(id)) continue;
                            // 文件里有该条目但格式无效被跳过时优先判缺失，不拿会话缓存/库里旧图顶替（损坏条目不得静默通过）。
                            if (Object.hasOwn(map, id) && !validIds.has(id)) { missing.push(id); continue; }
                            if (S.photos.get(id) || validIds.has(id)) continue;
                            if (await photoDb.get(id)) continue;
                            missing.push(id);
                        }
                    }
                if (missing.length)
                    throw new Error('导入文件缺失 ' + missing.length + ' 张笔记照片（如 ' + missing[0] + '），已停止导入以免生成缺图笔记');
            }
        } catch (err) {
            await rollbackWritten();
            throw err;
        }
    }
    async function init(a) {
        app = a;
        if (!init._unloadBound && typeof window !== 'undefined' && window.addEventListener) {
            init._unloadBound = true;
            window.addEventListener('pagehide', flushPending);
            window.addEventListener('beforeunload', flushPending);
        }
        try {
            cat = await fetch(BASE + 'assets/catalog.json').then(r => r.json());
        }
        catch (e) {
            console.warn('标签素材目录读取失败', e);
            cat = { eras: {}, papers: [], frames: [], props: [], walls: [] };
        }
        for (const k of ['papers', 'frames', 'props', 'walls'])
            for (const x of (cat && cat[k]) || []) {
                if (CN[x.id])
                    x.name = CN[x.id];
                catById.set(x.id, x);
            }
        build();
        render();
    }
    // 城图上的标签：按城存在世界标签里（随世界存档、世界文件导出），不进世界地图的撤销栈
    let TOWNS = {};
    function townDoc(key) {
        const doc = board?.key === key ? S.doc : TOWNS[key];
        return doc ? clone(doc) : null;
    }
    function rememberTown(key, doc) {
        if (doc && (doc.items.length || doc.pins.length || doc.threads.length || doc.marks.length || doc.hidden))
            TOWNS[key] = doc;
        else delete TOWNS[key];
    }
    function saveTown(key, doc) {
        const normalized = doc ? normDoc(clone(doc)) : null;
        rememberTown(key, normalized);
        if (board && board.key === key) {
            exitEdit(true);
            clearDom();
            S.doc = normDoc(normalized ? clone(normalized) : emptyDoc());
            S.sel = null;
            S.dirtyAll = true;
            render();
            renderBody();
            notify();
        }
        schedulePersist(500);
    }
    function addWorldPin(opts) {
        if (!opts || !Number.isFinite(+opts.x) || !Number.isFinite(+opts.y)) return null;
        const targetDoc = world.doc;
        const p = { id: 'p' + (targetDoc.seq++).toString(36), style: world.pinStyle || 'pin-01-red', x: +opts.x, y: +opts.y, on: null, label: String(opts.label || opts.title || '').slice(0, 500) };
        if (!board) pinStamp(p);
        targetDoc.pins.push(p);
        if (!board) {
            S.dirtyAll = true;
            render();
            renderList();
            notify();
        }
        schedulePersist(300);
        return p;
    }
    function snapshot() {
        if (board) rememberTown(board.key, S.doc);
        return Object.assign(clone(world.doc), Object.keys(TOWNS).length ? { towns: clone(TOWNS) } : {});
    }
    function switchBoard(next) {
        cancelActiveDrag();
        exitEdit(true);
        clearDom();
        if (board) rememberTown(board.key, S.doc);
        if (saveT) flushPending();
        const prevOpen = S.open;
        if (board && !next) world.open = prevOpen;
        board = next;
        // 世界面板的开关、选项和撤销栈在实景期间原样保留，并在切回时保持最新的开关态。照片资源共享。
        S = board ? { ...world, doc: normDoc(TOWNS[board.key] ? clone(TOWNS[board.key]) : emptyDoc()), open: prevOpen,
            tab: S.tab === 'wall' ? 'paper' : S.tab, mode: 'select', undo: [], redo: [],
            armed: null, sel: null, threadFrom: null, cursor: null, markTool: null } : world;
        S.dirtyAll = true;
        cfg.noWall = !!board;
        document.body.classList.toggle(cfg.suffix ? 'ev-open' + cfg.suffix : 'ev-open', S.open);
        if (panel) panel.hidden = !S.open;
        if (board) {
            document.body.classList.remove('ev-wallmode');
            if (layer) layer.classList.remove('ev-lamp');
        }
        if (panel) {
            const title = panel.querySelector('.ev-title');
            if (title) {
                title.firstChild.textContent = board ? (board.site.kind === 'city' ? '城市标签' : '实景标签') : '标签';
                title.lastChild.textContent = board ? board.name : 'EVIDENCE';
                title.title = board ? board.name : '';
                title.style.overflow = 'hidden';
                title.style.textOverflow = 'ellipsis';
            }
            const wallTab = panel.querySelector('[data-p=tab][data-v=wall]');
            if (wallTab) wallTab.style.display = board ? 'none' : '';
            panel.querySelectorAll('[data-p=tab],[data-p=mode]').forEach(b =>
                b.classList.toggle('on', b.dataset.v === S[b.dataset.p]));
        }
        for (const id of photoIds()) photoUrl(id);
        syncThreadColor();
        renderBody();
        syncArmed();
        notify();
    }
    function sync() {
        if (!cfg.suffix && panel) {
            const d = app.map.detail;
            const target = d?.active && d.regionFade > 0 && d.camera ? d.selectedLayer : undefined;
            if (board?.layer !== target || board?.site !== target?.site)
                switchBoard(target ? new G.DetailLabels(d, target) : null);
            if (board) board.camera = d.camera;
        }
        render();
    }
    function terrainChanged() {
        cancelActiveDrag();
        if (onTerrain() && S.open) toggle(false);
        else { render(); notify(); }
    }
    let onOpenHook = null;
    return { init, toggle, terrainChanged, load, flush: flushPending, cancelPending, setHidden, snapshot, markers, addWorldPin, photosFor, importPhotos, townDoc, saveTown, setOnOpen: f => { onOpenHook = f; }, _hookOpen: () => onOpenHook && onOpenHook(), _setTowns: t => { TOWNS = {}; if (t && typeof t === 'object' && !Array.isArray(t)) { for (const [tk, tv] of Object.entries(t)) { if (tk !== '__proto__' && tk !== 'constructor' && tk !== 'prototype' && tv && typeof tv === 'object') TOWNS[tk] = normDoc(clone(tv)); } } }, sync, refreshList: () => renderList(), handleShortcut: op => { if (!S.open || blockedNow() || document.querySelector('dialog[open]')) return false; if (op === 'undo') { undo(); return true; } if (op === 'redo') { redo(); return true; } if (op === 'delete' && S.sel) { act('del'); return true; } return false; }, get isOpen() { return S.open; }, get hidden() { return !!S.doc.hidden; }, get count() { return count(); }, get _S() { return S; } };
    }
    G0.makeEvidence = makeEvidence;
    G0.Evidence = makeEvidence(G0, {});
})(window);
