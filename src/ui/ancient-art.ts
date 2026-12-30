// Atlas vignettes. Keep the root collar on the real site and hit-test the painted silhouette.
declare var AncientArt: {
    width(id: string, radius: number): number;
    draw(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        id: string,
        radius: number,
        wash: number,
        form: number
    ): {
        box: [number, number, number, number];
        contains(x: number, y: number): boolean;
    };
    icon(id: string): string;
};

(function (G: typeof globalThis) {
    'use strict';
    const bark = '#623e2e',
        honey = '#e9a955',
        glint = '#fff4b2',
        jade = '#164d47',
        spring = '#97c866';
    const chalk = '#fff2ce',
        clay = '#a05737',
        salt = '#dac2ad';
    const mother = 'magic-worldtree';
    type Ink = string | CanvasGradient;
    function vignette(c: CanvasRenderingContext2D, id: string, form: number) {
        const { sample, count, jitter, phase } = LandmarkKits.variation(form);
        c.lineJoin = 'round';
        c.lineCap = 'round';
        function shape(d: string | Path2D, fill: Ink, stroke = '', weight = 1) {
            const path = typeof d === 'string' ? new Path2D(d) : d;
            if (fill) {
                c.fillStyle = fill;
                c.fill(path);
            }
            if (stroke) {
                c.strokeStyle = stroke;
                c.lineWidth = weight;
                c.stroke(path);
            }
        }
        function oval(x: number, y: number, w: number, h: number, fill: Ink, stroke = '', weight = 1, angle = 0) {
            const d = new Path2D();
            d.ellipse(x, y, w, h, angle, 0, 2 * Math.PI);
            shape(d, fill, stroke, weight);
        }
        function star(x: number, y: number, r: number) {
            c.save();
            c.translate(x, y);
            c.scale(r, r);
            shape('M0 -1 Q.12 -.1 .8 0 Q.12 .1 0 1 Q-.12 .1 -.8 0 Q-.12 -.1 0 -1', glint);
            c.restore();
        }
        function tuft(x: number, y: number, w: number, light: string, shadow: string) {
            c.save();
            c.translate(x, y);
            c.scale(w, w * 0.63);
            // Irregular cloud edge and three tiers of reflected leaf light.
            shape(
                'M-1 -.09 Q-1 -.36 -.73 -.4 Q-.73 -.81 -.41 -.73 Q-.3 -1.11 .01 -.88 Q.32 -1 .49 -.61 Q.92 -.7 .84 -.32 Q1.17 -.12 .9 .16 Q.94 .42 .63 .43 Q.51 .81 .25 .65 Q-.01 1 -.3 .65 Q-.59 .78 -.67 .48 Q-1.15 .37 -1 -.09',
                shadow,
                jade,
                0.06
            );
            const glow = c.createLinearGradient(0, -1, 0.35, 0.5);
            glow.addColorStop(0, light);
            glow.addColorStop(1, shadow);
            shape(
                'M-.98 -.12 Q-.99 -.41 -.66 -.35 Q-.77 -.72 -.38 -.68 Q-.25 -1.08 .03 -.79 Q.32 -.94 .47 -.53 Q.86 -.67 .82 -.28 Q1.02 .1 .49 .04 Q.21 .53 -.03 .24 Q-.21 .46 -.4 .18 Q-.78 .38 -.98 -.12',
                glow
            );
            for (let i = 0; i < 17; i++) {
                const a = i * 2.4,
                    r = 0.77 * Math.sqrt(i / 17),
                    u = r * Math.cos(a),
                    v = r * Math.sin(a) - 0.14;
                oval(
                    u,
                    v,
                    0.116,
                    0.058,
                    i % 5 === 0 ? (v < -0.15 ? glint : honey) : v < 0.08 ? light : shadow,
                    '',
                    1,
                    Math.cos(a) * 0.7
                );
            }
            c.restore();
        }
        function tree() {
            const formType = LandmarkKits.treeCrown(form),
                lean = 12 * jitter(2);
            // Keep the hollow at the actual coordinate. The three crowns grow into
            // a broad parasol, a high spire, or two distinct leaders.
            const { ridges, grove } = LandmarkKits.treeRoots(form);
            const px = (x: number) => 100 + x * 9.15;
            const py = (y: number) => 149 + y * 2.78;
            grove.sort((a, b) => a[1] - b[1]);
            function saplings(front: boolean) {
                for (const [x, y, r] of grove) {
                    if ((y > 0) !== front) continue;
                    const u = px(x), v = py(y);
                    oval(u, v, 10 * r, 3 * r, '#25493659');
                    shape(`M${u} ${v}v${-8 * r}`, '', bark, r * 1.6);
                    tuft(u, v - 8 * r, r * 8.5, r > 0.72 ? '#c6cc66' : '#89b869', '#28583b');
                }
            }
            c.save();
            c.translate(100, 149);
            c.scale(1, 0.31);
            const shade = c.createRadialGradient(0, 0, 11, 0, 0, 97);
            shade.addColorStop(0, '#142c2ccc');
            shade.addColorStop(0.62, '#26472c89');
            shade.addColorStop(1, '#35542800');
            oval(0, 0, 97, 97, shade);
            c.restore();
            saplings(false);
            for (const ridge of ridges) {
                const path = new Path2D();
                for (const [x, y, h] of ridge) path.lineTo(px(x), py(y) - h * 7);
                c.lineCap = 'round';
                shape(path, '', '#47342a', 2.1);
                for (let i = 1; i < ridge.length; i++) {
                    const [x, y, h] = ridge[i], [a, b, z, r] = ridge[i - 1];
                    const edge = `M${px(a)} ${py(b) - z * 7} L${px(x)} ${py(y) - 7 * h}`;
                    shape(edge + ` L${px(x)} ${py(y)} L${px(a)} ${py(b)}Z`, bark);
                    shape(edge, '', '#915739', 7.5 * r);
                    shape(edge, '', honey, 2 * r);
                }
            }
            for (const [x, y, w] of [
                [48, 61, 24],
                [129, 45, 28],
                [86, 39, 27],
                [146, 75, 30],
                [58, 78, 27]
            ])
                tuft(x, y, w, '#60b081', '#174c46');
            shape(
                'M59 151 C91 143 99 110 71 91 Q46 87 28 67 Q51 80 70 80 L59 51 Q74 76 98 89 Q92 62 82 38 L107 69 L119 26 Q109 60 109 84 Q133 70 143 49 L133 77 L175 61 Q147 87 123 95 C99 118 125 145 142 150 L107 145 L94 150Z',
                bark,
                '#442d27',
                2.1
            );
            shape(
                'M56 154 Q90 142 88 111 Q94 118 91 132 Q106 100 62 85 C142 103 78 153 117 167 Q94 166 92 144Z',
                '#ad693b',
                bark,
                1.5
            );
            shape(
                'M136 156 C77 139 150 91 83 58 Q116 90 102 116 Q102 93 59 82 Q109 89 94 130 Q80 162 72 161 C117 154 95 129 109 110 Q96 145 136 156',
                honey,
                bark,
                1
            );
            shape(
                'M99 144 C93 125 120 117 114 94 Q107 84 160 69 Q129 88 122 97 Q121 111 114 120 Q112 133 133 146 C115 141 108 139 110 127 Q103 134 112 150Z',
                '#925133',
                bark
            );
            shape(
                'M87 155 Q98 150 100 138 M110 117 Q122 104 116 95 Q138 74 151 75 M115 136 Q118 150 139 152 M51 148 Q72 148 82 137',
                '',
                glint,
                1.3
            );
            saplings(true);
            shape('M96 150 Q94 137 102 131 Q109 138 107 150Z', '#3f3124', honey, 2);
            shape('M99 149 Q98 142 102 137 Q105 143 104 149Z', glint);
            for (const x of [22, 28, 42, 49, 55, 65, 129, 138, 150, 155, 160, 173, 178]) {
                if (sample(109 + x) < 0.21 || (formType === 'spire' && (x < 34 || x > 163))) continue;
                const y = 107 + Math.sin(x * 1.32 + phase) * 15 + 6 * jitter(300 + x);
                shape(`M${x + 4} 66 Q${x - 5} 91 ${x} ${y}`, '', '#20634c', 1.28);
                oval(x, y + 1, 1.9, 3.2, '#ffce51', '#815525', 0.85);
                if (x % 2) star(x - 4, y + 7, 2.7);
            }
            const clusters = [
                [26, 76, 19],
                [53, 66, 24],
                [69, 46, 23],
                [99, 31, 29],
                [131, 41, 26],
                [168, 67, 24],
                [143, 65, 24],
                [120, 50, 24],
                [86, 57, 20],
                [43, 82, 19],
                [73, 73, 17],
                [151, 78, 20],
                [109, 70, 13]
            ];
            if (formType === 'broad') {
                clusters[3] = [98, 53, 33];
                clusters.push([39, 54, 26], [159, 54, 25], [116, 42, 26]);
            } else if (formType === 'spire') {
                clusters[3] = [99, 31, 35];
                clusters.push([93, 43, 31], [116, 36, 24]);
            } else {
                clusters[3] = [101, 62, 21];
                clusters.push([67, 31, 26], [133, 36, 26]);
            }
            clusters.forEach(([u, v, size], i) => {
                const r = size * (1 + 0.12 * jitter(54 + i));
                const offset = (90 - v) / 63;
                const spread = formType === 'spire' ? 0.76 : 1;
                const x = Math.max(
                    r + 4,
                    Math.min(196 - r, 100 + (u - 100) * spread + lean * offset + 5 * jitter(12 + i))
                );
                const y = Math.max(0.77 * r + 5, v + 5 * jitter(32 + i) + (formType === 'broad' ? 6 : 0));
                tuft(x, y, r, i % 3 ? '#7ec669' : '#58b387', i % 3 ? '#12624f' : '#17544e');
                tuft(
                    x - r * 0.29,
                    y - r * 0.34,
                    r * 0.59,
                    i % 3 ? '#c5db6d' : '#8dc96e',
                    i % 2 ? '#37865b' : '#238570'
                );
                if (i % 2) star(x + r * 0.21, y - r * 0.28, r * 0.27);
            });
            tuft(64, 146, 10, spring, jade);
            tuft(133, 149, 9, spring, jade);
            if (formType === 'fork') {
                star(67 + lean, 14, 7.8);
                star(133 + lean, 19, 6.5);
            } else star(100 + lean, formType === 'spire' ? 12 : 26, 8.8);
            for (const [x, y] of [
                [36, 47],
                [114, 94],
                [70, 109],
                [151, 38],
                [132, 14],
                [177, 118]
            ])
                star(x, y, 4.5);
        }

        // A common platform, water line and cleft rock family ties together the other formations.
        function shelf(x: number, y: number, r: number, h: number, top: string) {
            const d = new Path2D();
            for (let j = 0; j < 2; j++)
                for (let i = 0; i < 9; i++) {
                    const a = ((j ? 8 - i : i) * Math.PI) / 8;
                    d.lineTo(x + (j ? 0.85 : 1) * r * Math.cos(a), y + r * 0.32 * Math.sin(a) - j * h);
                }
            d.closePath();
            shape(d, clay, bark, 2);
            for (let i = -3; i <= 3; i++) {
                const u = i * 0.258,
                    v = Math.sqrt(1 - u * u) * r * 0.32;
                shape(`M${x + r * u} ${y + v} l${-u * r * 0.15} ${-h}`, '', i % 2 ? '#e1a45e' : '#7c3f2b', r * 0.069);
            }
            oval(x, y - h, 0.875 * r, r * 0.32, top, bark, 1.65);
            oval(x, y - h, 0.82 * r, r * 0.29, '', chalk, 1.35);
        }
        function water(x: number, y: number, r: number) {
            oval(x, y, r, 0.4 * r, '#22637a', '#315261', 1.8);
            oval(x + 1, y - 1, r * 0.87, 0.32 * r, '#4bb6b5', '#bce9d4', 1.6);
            shape(`M${x - r * 0.62} ${y}q${r * 0.14} ${-r * 0.16} ${r * 0.55} ${-r * 0.18}`, '', chalk, 2);
        }
        function rock(x: number, y: number, w: number, h: number, stone = false) {
            c.save();
            c.translate(x, y);
            c.scale(w, h);
            shape(
                'M-1 0 L-.43 -.39 L-.23 -.84 L.27 -1 L.6 -.36 L1 -.06 L.03 .04Z',
                stone ? salt : '#bd7853',
                bark,
                1.7 / w
            );
            shape('M-.91 -.01 L-.35 -.42 L-.18 -.81 L.25 -.98 L-.03 -.43 L.01 -.06Z', stone ? chalk : '#ffcf82');
            shape('M.2 -.82 L.51 -.33 L.88 -.09 L.37 -.16Z', stone ? '#8b8a91' : bark);
            c.restore();
        }
        function basin(brine: boolean) {
            const { rim, pool, crags, gate } = LandmarkKits.basinProfile(form, brine);
            if (!brine) water(100, 79, 92);
            shelf(100, 84, 79, 13, brine ? salt : '#85994e');
            if (brine) {
                oval(100, 71, 60, 21, '#d9ad81', bark, 1.3);
                oval(100, 71, 54, 18, '#fff1cf', chalk, 2);
            }
            water(100, 71, pool * 10.5);
            if (!brine) {
                const bend = 75 * Math.cos(gate),
                    start = 100 + bend * 0.35,
                    end = 100 + bend;
                const dx = jitter(69) * 6,
                    span = 10.1 + 4 * jitter(70);
                const bank = (s: number) =>
                    `C${start + dx + s * span} 89 ${end + dx + s * span * 0.74} 97 ${end + s * (span + 1.9)} 107`;
                shape(
                    `M${start - span} 82${bank(-1)}L${end + span + 1.9} 107C${end + dx + span * 0.74} 97 ${start + dx + span} 89 ${start + span} 82`,
                    '#4bb6b5'
                );
                for (const s of [-1, 1]) shape(`M${start + span * s} 82${bank(s)}`, '', '#bce9d4', 1.55);
            }
            const heights = rim.concat(crags).sort((a, b) => a.y - b.y);
            for (const p of heights) {
                const x = 100 + p.x * 10.25,
                    y = 73 + 4.36 * p.y;
                const w = Math.min(p.w * 9.61, Math.min(x, 200 - x) - 4);
                const h = Math.min(9.34 * p.h + 2.6, y - 7);
                if (!brine && crags.includes(p)) shelf(x, y, w * 1.23, 6.8, spring);
                rock(x, y - (crags.includes(p) && !brine ? 6 : 0), w, h, brine);
            }
        }
        if (id === mother) {
            tree();
            return;
        }
        oval(100, 91, 86, 22, '#34482b45');
        switch (id) {
            case 'magic-spine':
                shelf(100, 73, 90, 11, '#a0a551');
                for (let i = -3; i <= 3; i++) {
                    const x = 100 + i * 23,
                        y = 86 + 9 * Math.sin(i * 0.83 + phase),
                        h = 64 - i * i * 4.7 + 5 * jitter(5 + i);
                    const d = `M${x - 4} ${y + 4} q-23 ${-h * 0.42} -7 ${-h} q19 ${h * 0.05} 22 ${h * 0.72}`;
                    shape(d, '', bark, 12);
                    shape(d, '', '#deb477', 8);
                    shape(d, '', chalk, 5);
                    rock(x - 10, y - h + 8, 7, 16, true);
                    oval(x - 8, y - h + 3, 8, 6, '#ffe3a5', bark, 1.6);
                }
                break;
            case 'magic-ringsea':
                basin(false);
                break;
            case 'magic-saltbasin':
                basin(true);
                break;
            case 'magic-sails':
                for (let i = 2; i >= -2; i--) {
                    const x = 99 + i * 31,
                        y = 84 - i * 8 + 3 * jitter(8 + i),
                        h = 67 - i * i * 7 + 6 * jitter(4 + i);
                    shelf(x, y, 29, 9, spring);
                    shape(`M${x - 18} ${y}l32 ${-h}l5 ${h - 4}l-26 7Z`, '#e8b572', bark, 2.3);
                    shape(`M${x + 14} ${y - h}l5 ${h - 4}l-21 6Z`, clay);
                    rock(x - 10, y, 11, h * 0.53);
                }
                break;
            case 'magic-terrace':
                for (let i = 0, steps = count(1, 4, 6); i < steps; i++) {
                    const r = 88 - (i * 68) / steps;
                    shelf(
                        100 + 6 * Math.sin(i + phase),
                        91 - (i * 70) / steps,
                        r,
                        70 / steps,
                        i % 2 ? spring : '#76964a'
                    );
                    shape(`M94 ${88 - (i * 88) / steps + r * 0.29}l-3 22q5 -6 17 0l-3 -22`, '#85d9d6', chalk, 2);
                }
                water(100 + 6 * Math.sin(count(1, 4, 6) - 1 + phase), 21, 15);
                break;
            case 'magic-pearls':
                for (const i of [0, -1, 1, -2, 2]) {
                    const y = 54 + 10 * i * i + 7 * jitter(3 + i),
                        r = 39 - 9 * Math.abs(i) + 3 * jitter(9 + i);
                    shelf(100 + i * 35, y, r, 14, '#dbb575');
                    water(100 + i * 35, y - 14, r * 0.6);
                    star(105 + i * 35, y - 19, r * 0.28);
                }
                break;
            case 'magic-shatter':
                water(99, 75, 93);
                const islands = [];
                for (let i = 0, n = count(1, 5, 8); i < n; i++) {
                    const angle = phase + (2 * Math.PI * i) / n,
                        x = 100 + 62 * Math.cos(angle),
                        y = 76 + 32 * Math.sin(angle);
                    islands.push([
                        x,
                        y,
                        Math.min(191 / n + 3 * jitter(5 + i), 95 - Math.abs(x - 100)),
                        Math.min(y - 10, 25 + 8 * Math.sin(i * 3.6 + phase))
                    ]);
                }
                islands.push([99, 72, 27, 41]);
                for (const [x, y, r, h] of islands.sort((a, b) => a[1] - b[1])) {
                    shelf(x, y, r, h, spring);
                    rock(x - 4, y - h, r * 0.34, Math.min(y - h - 4, h * (0.62 + 0.19 * jitter(Math.round(x)))));
                }
                break;
            case 'magic-greatrift':
                for (let i = 0; i < 4; i++) shelf(63 + i * 32, 45 + 12 * i, 33, 31 + i * 4 + 6 * jitter(2 + i), spring);
                shape('M22 59 Q69 38 93 69 L162 85 L186 110 Q133 85 76 88Z', '#307b88', chalk, 2);
                for (let i = 0; i < 4; i++)
                    shelf(37 + i * 32, 74 + 12 * i + 4 * jitter(7 + i), 32, 21 + 4 * jitter(12 + i), spring);
                break;
        }
    }

    function render(id: string, form: number) {
        const tree = id === mother;
        const cv = document.createElement('canvas'),
            h = tree ? 180 : 132;
        cv.width = 600;
        cv.height = h * 3;
        const c = cv.getContext('2d')!;
        c.scale(3, 3);
        vignette(c, id, form);
        // Separate the edge from snow, sand and dark forest without outlining every tiny leaf.
        const stamp = document.createElement('canvas');
        stamp.width = cv.width;
        stamp.height = cv.height;
        const g = stamp.getContext('2d')!;
        if (!tree) {
            for (let i = 0; i < 12; i++) g.drawImage(cv, 6 * Math.cos((i * Math.PI) / 6), 6 * Math.sin((i * Math.PI) / 6));
            g.globalCompositeOperation = 'source-in';
            g.fillStyle = '#fff6dcdf';
            g.fillRect(0, 0, cv.width, cv.height);
            g.globalCompositeOperation = 'source-over';
        }
        g.drawImage(cv, 0, 0);
        const pixels = g.getImageData(0, 0, cv.width, cv.height).data;
        const alpha = new Uint8Array(cv.width * cv.height);
        for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[4 * i + 3];
        return { stamp, alpha, h };
    }
    const cache = new Map<string, ReturnType<typeof render>>();
    function sprite(id: string, form: number) {
        const key = id + '/' + form;
        const saved = cache.get(key);
        if (saved) return saved;
        const item = render(id, form);
        if (cache.size >= 24) cache.delete(cache.keys().next().value!);
        cache.set(key, item);
        return item;
    }
    function width(id: string, radius: number) {
        const k = Math.sqrt(Math.max(radius, 0));
        return id === mother ? Math.min(230, 44 + 10.8 * k) : Math.min(112, 22 + 5.5 * k);
    }
    G.AncientArt = {
        width,
        icon(id) {
            return sprite(id, 0).stamp.toDataURL();
        },
        draw(c, x, y, id, radius, wash, form) {
            const { stamp, alpha, h } = sprite(id, form);
            const w = width(id, radius),
                height = (w * h) / 200;
            const left = x - w * 0.5,
                top = y - w * (id === mother ? 0.75 : 0.35);
            c.save();
            c.globalAlpha *= 1 - 0.27 * (wash || 0);
            c.imageSmoothingQuality = 'high';
            c.drawImage(stamp, left, top, w, height);
            c.restore();
            return {
                box: [left, top, left + w, top + height],
                contains(sx, sy) {
                    const i = Math.floor(((sx - left) / w) * stamp.width),
                        j = Math.floor(((sy - top) / height) * stamp.height);
                    return i >= 0 && j >= 0 && i < stamp.width && j < stamp.height && alpha[j * stamp.width + i] > 40;
                }
            };
        }
    };
})(globalThis);
