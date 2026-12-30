// Local +X goes from one surveyed landing to the next. Homes open onto the -Y edge.
const CityWalkways = (function () {
    'use strict';
    const { min, max, ceil, abs, hypot, atan2 } = Math;
    const timber = { deck: 0xc99d69, alternate: 0xb98c5e, frame: 0x644736, rail: 0xe6b46a, arch: 0x9d6543 };
    const shell = { deck: 0xcad8b9, alternate: 0xaac6b4, frame: 0x315d60, rail: 0xf4d496, arch: 0x50918c };

    // z is surveyed elevation, h is construction height. The shader exaggerates only z.
    type Station = { x: number; z: number; h: number };
    type Joint = { point: TerracePoint; arms: number; radius: number; walksOnly: boolean };
    const key = (p: TerracePoint) => [p.x, p.y, p.z].join(',');

    function strip(
        m: WonderMesh,
        color: number,
        a: Station,
        b: Station,
        y0: number,
        h0: number,
        y1: number,
        h1: number
    ) {
        const p: WonderPoint = [a.x, y0, a.h + h0],
            q: WonderPoint = [b.x, y0, b.h + h0],
            r: WonderPoint = [b.x, y1, b.h + h1],
            s: WonderPoint = [a.x, y1, a.h + h1];
        m.level(a.z);
        m.point(color, p);
        m.level(b.z);
        m.point(color, q);
        m.point(color, r);
        m.point(color, r);
        m.level(a.z);
        m.point(color, s);
        m.point(color, p);
    }

    // A single soffit runs below the treads. Close each sawtooth with two triangular cheeks.
    function floor(m: WonderMesh, a: Station, b: Station, r: number, paint: typeof shell, steps = false) {
        const length = b.x - a.x;
        const n = steps
            ? max(1, min(ceil(abs(b.z - a.z) / 0.23), Math.floor(length / 0.29)))
            : max(1, Math.round(length / 0.64));
        strip(m, paint.frame, a, b, r, -0.4, -r, -0.4);
        for (const y of [-r, r]) strip(m, paint.frame, a, b, y, 0, y, -0.4);
        let prev = a;
        for (let i = 1; i <= n; i++) {
            const t = i / n;
            const next = { x: a.x + t * length, z: a.z + t * (b.z - a.z), h: a.h + t * (b.h - a.h) };
            const color = i % 2 ? paint.deck : paint.alternate;
            if (steps && b.z !== a.z) {
                const up = b.z > a.z;
                const low = up ? prev : next;
                const high = up ? next : prev;
                const nose = { ...high, x: low.x };
                strip(m, color, nose, high, -r, 0, r, 0);
                strip(m, paint.arch, low, nose, -r, 0, r, 0);
                for (const y of [-r, r]) {
                    m.level(high.z);
                    m.point(paint.frame, [high.x, y, high.h]);
                    m.point(paint.frame, [low.x, y, high.h]);
                    m.level(low.z);
                    m.point(paint.frame, [low.x, y, low.h]);
                }
            } else strip(m, color, prev, next, -r, 0, r, 0);
            prev = next;
        }
    }

    function girder(m: WonderMesh, color: number, a: Station, b: Station, y: number, w: number, d: number) {
        strip(m, color, a, b, y - w, 0, y + w, 0);
        strip(m, color, a, b, y - w, -d, y - w, 0);
        strip(m, color, a, b, y + w, 0, y + w, -d);
        strip(m, color, a, b, y + w, -d, y - w, -d);
    }

    // Tied arches keep the street beneath the span clear of piers.
    function rail(m: WonderMesh, a: Station, b: Station, y: number, paint: typeof shell, bridge: boolean) {
        const length = b.x - a.x;
        if (length < 0.5) return;
        const n = bridge ? 2 * max(2, ceil(length / 6)) : ceil(length / 3);
        girder(m, paint.rail, { ...a, h: a.h + 1.12 }, { ...b, h: b.h + 1.12 }, y, 0.086, 0.14);
        let previous = a;
        for (let i = 0; i <= n; i++) {
            const t = i / n;
            const x = a.x + t * length,
                z = a.z + t * (b.z - a.z),
                h = a.h + t * (b.h - a.h);
            const rise = min(4.6, length * 0.26) * 4 * t * (1 - t);
            m.level(z);
            const abutment = bridge && (i === 0 || i === n);
            const size = abutment ? 0.34 : 0.19;
            m.box(paint.frame, x, y, h - 0.32, size, size, bridge ? max(1.4, 0.45 + rise) : 1.4);
            if (!bridge) continue;
            if (abutment) m.box(paint.rail, x, y, h + 1.06, 0.4, 0.4, 0.26, 0, 0.16, 0.16);
            const arch = { x, z, h: h + rise + 0.28 };
            if (i) girder(m, paint.arch, previous, arch, y, 0.15, 0.28);
            previous = arch;
        }
    }

    function build(
        m: WonderMesh,
        links: readonly TerraceLink[],
        cave: boolean,
        heightAt: (x: number, y: number) => number
    ): void {
        const paint = cave ? timber : shell;
        const joints = new Map<string, Joint>();
        const stairLandings = new Set<string>();
        for (const link of links) {
            for (const point of [link.a, link.b]) {
                const id = key(point);
                if (link.kind === 'stair' && !link.entry) stairLandings.add(id);
                const joint = joints.get(id) ?? { point, radius: 0, arms: 0, walksOnly: true };
                joint.arms++;
                joint.radius = max(joint.radius, link.width / 2);
                joint.walksOnly &&= link.kind === 'walk';
                joints.set(id, joint);
            }
        }
        for (const { point, arms, radius, walksOnly } of joints.values()) {
            if (arms < 2) continue;
            m.aim({ ...point, angle: 0 }, undefined, 0, 0, 0);
            m.level(point.z);
            // Slightly raised shared landing covers the outside corner of angled spans.
            const r = radius * (walksOnly ? 1.12 : 1.26);
            m.ring(paint.frame, 0, 0, -0.08, r, -0.4, r * 0.82, 8);
            m.ring(paint.deck, 0, 0, -0.08, r, 0.12, r, 8);
            if (stairLandings.has(key(point))) {
                // The flights beside the rock bear on a trestle cut to the
                // surveyed ground. Keep its feet planted at every relief scale.
                for (const s of [-1, 1]) {
                    const x = s * r * 0.4;
                    const ground = heightAt(point.x + x, point.y);
                    for (let j = 0; j < 6; j++) {
                        const p = (j * Math.PI) / 3,
                            q = ((j + 1) * Math.PI) / 3;
                        const foot = (a: number): WonderPoint => [x + 0.42 * Math.cos(a), 0.42 * Math.sin(a), -0.25];
                        const top = (a: number): WonderPoint => [x + 0.28 * Math.cos(a), 0.28 * Math.sin(a), -0.28];
                        m.level(ground);
                        m.point(paint.frame, foot(p));
                        m.point(paint.frame, foot(q));
                        m.level(point.z);
                        m.point(paint.frame, top(p));
                        m.point(paint.frame, top(p));
                        m.level(ground);
                        m.point(paint.frame, foot(q));
                        m.level(point.z);
                        m.point(paint.frame, top(q));
                    }
                }
            }
        }
        for (const { a, b, width, kind, entry } of links) {
            const dx = b.x - a.x,
                dy = b.y - a.y,
                len = hypot(dx, dy);
            if (len < 0.01) continue;
            m.aim({ x: a.x, y: a.y, angle: atan2(dy, dx) }, undefined, 0, 0, 0);
            const r = width / 2;
            const approach = (p: TerracePoint, rail = false) => {
                const joint = joints.get(key(p));
                if (!joint || joint.arms === 1) return 0;
                if (joint.walksOnly && joint.arms === 2) return min(len * 0.28, joint.radius * 0.23);
                // Keep posts outside the approach to a branching stair or crossing.
                return rail ? min(len * 0.4, joint.radius + 0.12) : min(len * 0.28, joint.radius * 0.53);
            };
            const start = { x: approach(a), z: entry ? heightAt(a.x, a.y) : a.z, h: entry ? 0.18 : 0 };
            const end = { x: len - approach(b), z: b.z, h: 0 };
            const stair = kind === 'stair';
            const pad = min(len * 0.32, r * 1.36);
            const from = stair ? { ...start, x: Math.max(start.x, min(len * 0.5, pad)) } : start;
            const to = stair ? { ...end, x: Math.min(end.x, Math.max(len * 0.5, len - pad)) } : end;
            if (stair) {
                floor(m, start, from, r, paint);
                floor(m, to, end, r, paint);
            }
            floor(m, from, to, r, paint, stair);
            for (const p of [start, end]) {
                m.level(p.z);
                m.box(paint.frame, p.x, 0, p.h - 0.51, 0.32, width, 0.5);
            }
            const spanX = to.x - from.x;
            const deckAt = (x: number) => {
                if (Math.abs(spanX) < 1e-6) return { x, z: (from.z + to.z) * 0.5, h: (from.h + to.h) * 0.5 };
                const t = (x - from.x) / spanX;
                return {
                    x,
                    z: from.z + (to.z - from.z) * t,
                    h: from.h + (to.h - from.h) * t
                };
            };
            const left = stair ? from : deckAt(approach(a, true));
            const right = stair ? to : deckAt(len - approach(b, true));
            rail(m, left, right, r - 0.1, paint, kind === 'bridge');
            if (kind !== 'walk') rail(m, left, right, 0.1 - r, paint, kind === 'bridge');
            else if (len > 5.5) {
                // Only full bays project from a rock. The short landings are supported by the stairs.
                m.level(a.z);
                m.beam(paint.frame, [len / 2, -5.3, -2.7], [len / 2, r - 0.2, -0.28], 0.22);
            }
        }
    }
    return { build };
})();
