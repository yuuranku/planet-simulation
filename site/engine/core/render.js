/* 视口栅格渲染：按屏幕分辨率逐像素采样世界场，缩放时叠加分形细节，保证放大不糊。 */
(function (G) {
    'use strict';
    const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    function lut(stops, lo, hi, n = 256) {
        const s = stops.map(([v, c]) => [v, hex(c)]), out = new Uint8Array(n * 3);
        for (let k = 0; k < n; k++) {
            const v = lo + (hi - lo) * k / (n - 1);
            let c = s[s.length - 1][1];
            if (v <= s[0][0])
                c = s[0][1];
            else
                for (let j = 1; j < s.length; j++)
                    if (v <= s[j][0]) {
                        const t = (v - s[j - 1][0]) / (s[j][0] - s[j - 1][0]);
                        c = s[j - 1][1].map((a, m) => a + (s[j][1][m] - a) * t);
                        break;
                    }
            out[k * 3] = c[0];
            out[k * 3 + 1] = c[1];
            out[k * 3 + 2] = c[2];
        }
        return { out, lo, hi, n, stops };
    }
    // 二分二至的魔潮随纬度错相。只改变此时的强度，全年宜居度仍取年均场。
    // 平面与球面共用地貌边界、经线接缝、海岸裁切和涡心旋向。
    // 与高程、坡向共用采样坐标。先定地表材质，再由正常的晕渲、降雪、河网和等高线完成地图。
    function realmPainter(world, topic) {
        const {M, P} = world, {W,H, surface:{zone,strength}}=M;
        const compo=topic==='compo', sphere=topic==='globe', step=2*Math.PI/W;
        const noise=G.Noise.simplex3(M.seed ^ 0x4d4f5250);
        const unit=x=>Math.max(0,Math.min(1,x));
        const soft=x=>{const t=unit(x);return t*t*(3-2*t);};
        const eyes=M.sites.filter(s=>s.metrics.region===1).map(({x,y,metrics:m})=>({
            x,y, ...m, sin:Math.sin(y*step), cos:Math.cos(y*step), scale:1/(step*m.radius)
        }));
        // 在两格之间只混合实际有覆盖的地貌，避免用最近格的编号截出方边。
        return (gx,gy,row,land,rgb,h) => {
            const ix=Math.floor(gx-.5), x0=ix<0?W-1:ix, x1=x0===W-1?0:x0+1;
            const a=row.r0+x0, b=row.r0+x1, c=row.r1+x0, d=row.r1+x1;
            if (!(zone[a]|zone[b]|zone[c]|zone[d])) return false;
            const tx=gx-.5-ix, ty=row.ty;
            const ka=strength[a]*(1-tx)*(1-ty), kb=strength[b]*tx*(1-ty);
            const kc=strength[c]*(1-tx)*ty, kd=strength[d]*tx*ty;
            const hi=Math.max(ka,kb,kc,kd);
            const id=zone[hi===ka?a:hi===kb?b:hi===kc?c:d];
            if (!hi || (id===1)===land) return false;
            const power=((zone[a]===id?ka:0)+(zone[b]===id?kb:0)+(zone[c]===id?kc:0)+(zone[d]===id?kd:0))/255;
            const sin=Math.sin(gy*step), cos=Math.cos(gy*step);
            const u=16*sin*Math.cos(gx*step), v=16*sin*Math.sin(gx*step), w=16*cos;
            const broad=noise(u,v,w), fold=noise(u*2.2+broad*.45,v*2.2+8,w*2.2);
            const grit=noise(u*5.8,v*5.8+fold*.42,w*5.8);
            const dust=noise(u*14+grit*.38,v*14,w*14+3);
            // 噪声只扰动中间的过渡带。强度趋零时，色差也必须连续归零。
            const fringe=Math.min(1-power,power*2);
            let mix=soft(power*1.34+fringe*(.27*grit+.14*dust))* (compo ? .58 : .88);
            let r,g,bl;
            if (id===1) {
                // 海眼的深色主体来自下切的海床；以不同螺距的断续流纹表现表层剪切。
                for (const eye of eyes) {
                    if (Math.abs(gy-eye.y)>eye.radius*1.8) continue;
                    const angle=(gx-eye.x)*step, radial=sin*Math.cos(angle);
                    if (radial*eye.sin+cos*eye.cos<.95) continue;
                    const x=sin*Math.sin(angle)*eye.scale, y=(radial*eye.cos-cos*eye.sin)*eye.scale;
                    const dist=Math.hypot(x,y);
                    if (dist>1.6) continue;
                    const phi=Math.atan2(y,x)+eye.phase;
                    const eddy=dist*(1+.13*Math.sin(phi*2)+.09*fold)+.022*grit;
                    const theta=phi+eye.spin*((3.4+.55*Math.cos(eye.phase))*Math.log1p(7*Math.max(0,eddy))+.23*grit+.08*dust);
                    const depth=unit(-h/10000), core=Math.exp(-eddy*eddy*29);
                    const shear=soft(dist*11)*soft((1.05-dist)*1.8);
                    const crest=soft((Math.cos(theta*2+.42*Math.sin(phi))-.45)*1.9);
                    const spray=soft((Math.sin(5*theta+2.2*dist+grit)-.76)*4.5);
                    const foam=(.7*crest+.35*spray)*shear*unit(.68+grit*.55+dust*.39);
                    const light=(sphere ? .80 : 1)*(foam*94+fold*12+grit*7);
                    r=93-42*depth-29*core+light;
                    g=169-42*depth-43*core+light*.84;
                    bl=190-29*depth-40*core+light*.67;
                    mix=unit(Math.sqrt(power)*(compo ? .6 : 1.13));
                    break;
                }
                if (r===undefined) return false;
            } else {
                const z=unit(h/3500), ridge=soft(1-Math.abs(fold+.18*grit)*1.7);
                let rock=broad*20+grit*12+dust*5+z*19;
                switch(id) {
                    case 2: { // 暖色熔岩台地，深色玄武岩脊，熔流只露在少数沟槽。
                        const basalt=ridge*soft(.64+power*.44-grit*.24);
                        const seam=soft(1-Math.abs(2*broad+.25*fold+.07*dust)*6.5)*soft(power*1.6-.27)*soft(.94+.29*grit+.28*dust);
                        const scree=soft(1-Math.abs(grit+.25*dust)*3.4)*ridge;
                        rock-=scree*18;
                        r=205+rock*.7-basalt*62+seam*70;
                        g=124+rock-basalt*38+seam*40;
                        bl=75+rock*.78-basalt*9-seam*44;
                        break;
                    }
                    case 3: {
                        const ice=14*grit+26*ridge+10*dust;
                        r=124+ice+42*z; g=194+ice*.66+23*z; bl=222+ice*.43+14*z;
                        break;
                    }
                    case 4: r=162+rock+ridge*35; g=140+rock+ridge*35; bl=178+rock+ridge*38; break;
                    case 5: r=65+rock; g=135+rock; bl=91+rock*.66; break;
                    case 6: r=99+rock+ridge*25; g=77+rock; bl=124+rock; break;
                    case 7: r=110+rock; g=126+rock-27*ridge; bl=120+rock+13*ridge; break;
                    case 8: { // 风化荒地，灰褐裸岩与浅色冲沟，沿山谷保留原来的明暗。
                        const cut=soft(1-Math.abs(grit+.23*dust)*4.3);
                        const shale=rock*.77-ridge*32+fold*14+cut*(8+13*ridge);
                        const rim=1-soft(power);
                        r=172+shale+56*rim; g=161+shale+43*rim; bl=154+shale+6*rim;
                        mix*=.91+.09*ridge;
                        break;
                    }
                }
                if (sphere) {
                    const dim=id===3 ? .98 : .83;
                    r*=dim; g*=dim; bl*=dim;
                }
            }
            rgb[0]+=(r-rgb[0])*mix;
            rgb[1]+=(g-rgb[1])*mix;
            rgb[2]+=(bl-rgb[2])*mix;
            return true;
        };
    }
    // 母树使用地形原有的山体光照。叶簇只改变林地材质，根谷间保留原生土色与水道。
    function forestSurface(tree, topic) {
        const orbital=topic==='globe', amount=orbital ? .83 : topic==='compo' ? .42 : .62;
        const R=tree.radius, noise=G.Noise.simplex2(tree.seed ^ 0x6f616b);
        return (gx,gy,col) => {
            const y=gy-.5;
            if (Math.abs(y-tree.y)>1.55*R) return false;
            const delta=gx-.5-tree.x, u=(delta-Math.round(delta/tree.W)*tree.W)*tree.cos/R;
            if (Math.abs(u)>1.55) return false;
            const p=G.WorldTree.sample(tree,gx-.5,y);
            if (!p) return false;
            const v=(y-tree.y)/R;
            const grove=noise(9*u,9*v)*.55+noise(24*u,24*v)*.3+noise(74*u,74*v)*.15;
            const wet=Math.min(1, Math.max(0,p.crown*(1.25+.38*grove)+p.root*.16*Math.max(0,1.26-u*u-v*v)));
            if (wet<.005) return false;
            const blend=amount*wet*(2-wet);
            const light=grove*43+noise(45*u,45*v)*10+12*p.crown;
            const r=orbital ? 35 : 105, g=orbital ? 85 : 159, b=orbital ? 46 : 93;
            col[0]+=(r+light-col[0])*blend;
            col[1]+=(g+light*.89-col[1])*blend;
            col[2]+=(b+light*.46-col[2])*blend;
            return true;
        };
    }
    function magicTide(M, y, season) {
        if (M.settings.flow !== 'tide') return 1;
        const phase = season * Math.PI / 2;
        return 1 + 0.26 * Math.sin(phase) * Math.cos(Math.PI * y) +
            0.16 * Math.cos(phase) * Math.sin(Math.PI * y);
    }
    const RAMPS = {
        magic: lut([[0,'#11182f'], [19,'#30275e'], [35,'#574594'], [48,'#3666a2'],
            [60,'#188c9b'], [73,'#5ec8be'], [88,'#f4ca77'], [100,'#fff4d1']], 0, 100),
        land: lut([[0, '#a9d18a'], [150, '#bcd98f'], [450, '#dfe29c'], [900, '#efd796'], [1500, '#e6b878'], [2200, '#d09062'], [3000, '#ae7452'], [3900, '#94705e'], [4800, '#d9d2cc'], [5600, '#f7f5f2']], 0, 6000),
        sea: lut([[-7000, '#86bcdc'], [-4500, '#93c6e2'], [-2500, '#a6d2ea'], [-900, '#b9ddee'], [-180, '#cbe7f3'], [0, '#d7eef6']], -7000, 0),
        agri: lut([[0, '#f6f1df'], [0.2, '#e9d697'], [0.45, '#bfbe69'], [0.7, '#739844'], [1, '#366539']], 0, 1),
        habit: lut([[0, '#f2ece4'], [0.2, '#d5ded5'], [0.45, '#9fcabf'], [0.7, '#559d98'], [1, '#236268']], 0, 1),
        veg: lut([[0, '#eee2c8'], [0.25, '#d3d598'], [0.5, '#99bb75'], [0.75, '#579352'], [1, '#245f40']], 0, 1),
        pop: lut([[0, '#f6f1e8'], [1, '#f4dfb4'], [2, '#f2b46a'], [3, '#e07a46'], [4, '#b8403c'], [5, '#6e1d3c']], 0, 5),
        smonsoon: lut([[-5, '#954b25'], [-2.5, '#cd8353'], [-1, '#eed0a8'], [0, '#f5f1e4'], [1, '#aed9cc'], [2.5, '#479894'], [5, '#185974']], -5, 5),
        scurrent: lut([[-5, '#8fbdcc'], [-2, '#c1dde3'], [-0.5, '#dce9eb'], [0, '#ebf2ef'], [0.5, '#f2ebe3'], [2, '#eed5c6'], [5, '#dda99a']], -5, 5),
        sprecip: lut([[0, '#f3e6c4'], [40, '#ece0a4'], [120, '#c4df9c'], [260, '#7cc8ae'], [500, '#4c9ad4'], [900, '#3561bd'], [1500, '#2b3f93']], 0, 1500),
        stemp: lut([[-45, '#323a8f'], [-25, '#5774cc'], [-8, '#9fc4ec'], [3, '#d8ecf2'], [12, '#f4f1c6'], [20, '#f6cd82'], [28, '#ec8d55'], [36, '#c9433d'], [44, '#8a1b35']], -45, 44)
    };
    // ---------- 地图风格（栅格部分）：分层设色、海色、湖色、海岸线色、晕渲强度、后期色调 ----------
    const STYLES = {
        // 默认：原版分层设色与海色不变，只做细节优化——湖泊按深度由浅入深、岸线稍轻、外海去斑驳、外海散布测绘十字、晕渲略清晰
        default: { lakeDepth: lut([[0, '#b4dbef'], [0.3, '#a0cfe8'], [0.65, '#84badf'], [1, '#6ea7d3']], 0, 1),
            coastA: 0.62, lakeEdge: '#5c8cb0', lakeEdgeA: 0.55, shade: 0.68, contourA: 0.85, seaSmooth: true, cross: '#f6fbfe', crossDeep: '#6a9cc4' },
        antique: { land: lut([[0, '#e9dcb6'], [300, '#e2cf9f'], [900, '#d6b783'], [1800, '#c39a68'], [3000, '#a87e58'], [4500, '#c9b79b'], [5600, '#efe6d4']], 0, 6000),
            sea: lut([[-7000, '#a9b9ac'], [-3000, '#bcc8b7'], [-600, '#cdd5c1'], [0, '#dde0cb']], -7000, 0), lake: '#b9c7b6', coast: '#5a4026', shade: 0.75, bg: '#e8dcc0', post: 'paper' },
        modern: { land: lut([[0, '#f7f8f7'], [600, '#f6f7f5'], [2500, '#efeee9'], [4500, '#ebeae8'], [5600, '#fafafa']], 0, 6000),
            sea: lut([[-7000, '#96bae9'], [-2000, '#a6c7f6'], [0, '#b5d2fc']], -7000, 0), lake: '#abcaf7', coast: '#9abfe8',
            shade: .16, shMin: .94, shMax: 1.04, contourA: .12, bg: '#f7f8f7' },
        nautical: { land: lut([[0, '#f2e2ae'], [1000, '#ecd9a2'], [3000, '#e1cc96'], [5600, '#f4ecd8']], 0, 6000),
            sea: lut([[-7000, '#cfe3ee'], [-1000, '#dceaf2'], [-200, '#e8f2f6'], [-30, '#b9d9e8'], [0, '#a6cfe2']], -7000, 0), lake: '#b9d9e8', coast: '#2c2a26', shade: 0.4, bg: '#f4f0e4', post: 'bands' },
        blueprint: { land: lut([[0, '#2f6aa8'], [2000, '#3a76b4'], [5600, '#5a92c8']], 0, 6000), sea: lut([[-7000, '#0f2f5a'], [0, '#1a4478']], -7000, 0),
            lake: '#1a4478', coast: '#e8f2ff', shade: 0.9, bg: '#0f2f5a', post: 'blueprint' },
        ink: { land: lut([[0, '#ece7dc'], [600, '#d9d3c6'], [1800, '#b8b0a2'], [3500, '#8f877b'], [5600, '#e9e6e0']], 0, 6000),
            sea: lut([[-7000, '#e2e2dc'], [0, '#efeeea']], -7000, 0), lake: '#e4e3dd', coast: '#3b3732', shade: 1.15, bg: '#f2efe8', post: 'ink' },
        night: { land: lut([[0, '#2c3a2e'], [500, '#344030'], [1500, '#4a4535'], [3000, '#5a4e42'], [4500, '#6e6a66'], [5600, '#a7a7ab']], 0, 6000),
            sea: lut([[-7000, '#0b1422'], [-2000, '#0f1c2e'], [0, '#16283d']], -7000, 0), lake: '#16283d', coast: '#5e7d99', shade: 0.7, bg: '#0b1422', post: 'night' },
        // 政区图：陆地按国家平涂粉彩（相邻国错色），海洋浅青蓝分深浅带，几乎不晕渲
        political: { political: true, sea: lut([[-7000, '#9ccbe8'], [-3000, '#a9d4ee'], [-900, '#b6dcf1'], [-150, '#c4e4f4'], [0, '#cfe9f6']], -7000, 0),
            lake: '#a9d4ee', coast: '#5b8db3', shade: 0.06, bg: '#cfe9f6' },
        // 晕渲底图（导出用）：白色陆地只留山体明暗，深蓝海面沿岸泛起一圈柔光，石板灰湖面，黑色岸线
        relief: { land: lut([[0, '#e9e9e9'], [6000, '#ececec']], 0, 6000), sea: lut([[-7000, '#12284a'], [-3500, '#142b4f'], [-1200, '#172f56'], [0, '#1b355f']], -7000, 0),
            lake: '#525c6b', coast: '#0b0b0d', coastA: 1, lakeEdge: '#0b0b0d', lakeEdgeA: 1, shade: 1.35, shMin: 0.36, shMax: 1.14, contourA: 0, seaSmooth: true, glow: '#4a6184', bg: '#12284a' },
        reliefGray: { land: lut([[0, '#e9e9e9'], [6000, '#ececec']], 0, 6000), sea: lut([[-7000, '#26282d'], [-3500, '#292b30'], [-1200, '#2d2f35'], [0, '#32353b']], -7000, 0),
            lake: '#5c5f66', coast: '#0b0b0d', coastA: 1, lakeEdge: '#0b0b0d', lakeEdgeA: 1, shade: 1.35, shMin: 0.36, shMax: 1.14, contourA: 0, seaSmooth: true, glow: '#6c7078', bg: '#26282d' }
    };
    // ---------- 综合地图（地形水系 × 植被覆盖）：春水纸色底、按群系的淡水彩、暖褐晕渲、海岸外三道水线 ----------
    const COMPO = {
        paper: '#ebe1c8',
        // 群系水彩（与 BIOMES 同序）：手绘地图集的淡彩，绿是林、黄是草、赭是沙，冷灰是冻原与高山
        bio: ['#f3f1ea', '#d6d8c2', '#b4c2a0', '#e2dcab', '#c3cd9b', '#a8bb93', '#d9d2a0', '#e8d8aa', '#efd59c', '#e3d196', '#c2cc8f', '#a3b884', '#d2cab8', '#94ad85', '#c3c394'],
        // 分层设色：低处随群系，抬升后渐入暖赭、再入岩灰
        hyp: [[700, null], [1600, '#d8c49a'], [2800, '#c7ab84'], [4200, '#b7a690']],
        sea: lut([[-7000, '#93adb3'], [-3500, '#a2bbbd'], [-1200, '#b2c8c6'], [-200, '#c3d5cf'], [0, '#d1dfd6']], -7000, 0),
        lake: '#aec7c4', coast: '#5a4a32', wave: '#5b7c80', shore: '#e6eadf', lift: '#f3eee2'
    };
    const CURRENT_INK = { warm: '#bc492e', cold: '#25669b', neutral: '#718b90', threshold: 0.35 };
    const analyticalTopics = new Set(['magic', 'koppen', 'biome', 'soil', 'basin', 'agri', 'habit', 'veg', 'smonsoon', 'scurrent', 'sprecip', 'stemp']);
    const thematicStyle = {
      sea: lut([[-7000, '#c7d8df'], [-900, '#d6e3e7'], [0, '#e2eced']], -7000, 0),
      lake: '#b4cdd6', coast: '#718a91', coastA: 0.54, lakeEdge: '#7c989f',
      shade: 0.21, shMin: 0.91, shMax: 1.06, contourA: 0, bg: '#e7eff0'
    };
    const HUM_OK = { country: 1, province: 1, govern: 1, system: 1, culture: 1, language: 1, religion: 1, species: 1, dejure: 1 };
    function hsl(h, s, l) {
        const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
        return [f(0) * 255, f(8) * 255, f(4) * 255];
    }
    function catPalette(n, s = 0.5, l = 0.74, seed = 0) {
        const out = new Uint8Array(Math.max(1, n) * 3);
        for (let k = 0; k < n; k++) {
            const h = (k * 137.508 + seed * 53) % 360, ll = l + ((k * 7) % 3 - 1) * 0.04, c = hsl(h, s, ll);
            out[k * 3] = c[0];
            out[k * 3 + 1] = c[1];
            out[k * 3 + 2] = c[2];
        }
        return out;
    }
    // 35 层（原 23 层）：档界按平方递增，低地最密，平原丘陵也分得出高低。第 6、12、18… 层恰与原第 4、8、12… 层（原计曲线）重合，
    // 计曲线改为每 6 层一条，粗线位置与旧版相同，其间加密细线
    const CONTOUR_MAJOR = 6;
    function contourLevels(maxElevation = 6000, n = 35) {
        return Array.from({ length: n }, (_, i) => {
            const t = (i + 1) / (n + 1);
            return Math.max(5, Math.round(maxElevation * t * t));
        });
    }
    // Roll the bright end of the land ramp into paper white, retaining slope
    // differences that would otherwise all clamp to the same RGB value.
    function reliefLight(shade, topChannel, elevation) {
        const peak = shade * topChannel;
        if (peak <= 225 || elevation <= 3900)
            return shade;
        const blend = Math.min(1, (elevation - 3900) / 1700);
        const soft = (225 - 30 * Math.expm1(-(peak - 225) / 30)) / topChannel;
        return shade + (soft - shade) * blend * blend * (3 - 2 * blend);
    }
    function seaRampIndex(depth, banded) {
        const e = banded && depth <= -30 ? (depth > -200 ? -100 : depth > -1000 ? -600 : -3000) : depth;
        return Math.max(0, Math.min(255, ((Math.min(-1, e) + 7000) / 7000 * 255) | 0)) * 3;
    }
    // Three 3×3 box passes factor into the same seven-tap kernel on each axis.
    // Evaluate requested cells only, so a single painted bay never filters the whole world.
    function seaDepthSampler(heightAt, width, height) {
        const weights = [1, 3, 6, 7, 6, 3, 1].map(n => n / 27);
        const edgeWeights = new Map();
        function weightsAt(y) {
            if (y >= 3 && y < height - 3)
                return weights;
            if (edgeWeights.has(y))
                return edgeWeights.get(y);
            let taps = [0, 0, 0, 1, 0, 0, 0];
            for (let pass = 0; pass < 3; pass++) {
                const next = Array(7).fill(0);
                for (let i = 0; i < 7; i++)
                    if (taps[i]) {
                        const row = y + i - 3, lo = row > 0 ? -1 : 0, hi = row + 1 < height ? 1 : 0;
                        for (let j = lo; j <= hi; j++)
                            next[i + j] += taps[i] / (hi - lo + 1);
                    }
                taps = next;
            }
            edgeWeights.set(y, taps);
            return taps;
        }
        const horiz = new Float32Array(width * 8), hRows = new Int32Array(width * 8);
        const result = new Float32Array(width * 2), rRows = new Int32Array(width * 2);
        function horizontal(x, y) {
            const i = (y & 7) * width + x;
            if (hRows[i] !== y + 1) {
                let v = 0;
                for (let j = 0; j < 7; j++) {
                    const z = heightAt((x + j - 3 + width) % width, y);
                    v += (z < 0 ? z : -2) * weights[j];
                }
                horiz[i] = v;
                hRows[i] = y + 1;
            }
            return horiz[i];
        }
        return (x, y) => {
            const i = (y & 1) * width + x;
            if (rRows[i] !== y + 1) {
                const wy = weightsAt(y);
                let sum = 0;
                for (let j = Math.max(0, 3 - y); j < Math.min(7, height - y + 3); j++)
                    sum += horizontal(x, y + j - 3) * wy[j];
                result[i] = sum;
                rRows[i] = y + 1;
            }
            return result[i];
        };
    }
    function blurOpenDepth(field, W, H) {
        const A = Float32Array.from(field), T = new Float32Array(W * H);
        for (let pass = 0; pass < 4; pass++) {
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    const r = y * W;
                    let sum = 0;
                    for (let d = -2; d <= 2; d++)
                        sum += A[r + ((x + d) % W + W) % W];
                    T[r + x] = sum / 5;
                }
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    let sum = 0, n = 0;
                    for (let d = -2; d <= 2; d++) {
                        const yy = y + d;
                        if (yy >= 0 && yy < H) {
                            sum += T[yy * W + x];
                            n++;
                        }
                    }
                    A[y * W + x] = sum / n;
                }
        }
        return A;
    }
    function refreshOpenDepth(soft, open, W, H, req) {
        const wrap = x => ((x % W) + W) % W, pad = (req.pad || 0) * req.s + 2;
        const left = Math.floor(req.x0 - pad), right = Math.ceil(req.x0 + req.w * req.s + pad);
        const top = Math.max(0, Math.floor(req.y0 - pad)), bottom = Math.min(H, Math.ceil(req.y0 + req.h * req.s + pad));
        if (top >= bottom)
            return;
        const width = Math.min(W, right - left), cw = Math.min(W, width + 16), west = cw === W ? left : left - 8;
        const north = Math.max(0, top - 8), ch = Math.min(H, bottom + 8) - north, src = new Float32Array(cw * ch);
        const x = wrap(west), first = Math.min(cw, W - x);
        for (let y = 0; y < ch; y++) {
            const r = (north + y) * W, o = y * cw;
            src.set(soft.subarray(r + x, r + x + first), o);
            if (first < cw)
                src.set(soft.subarray(r, r + cw - first), o + first);
        }
        const blurred = blurOpenDepth(src, cw, ch), edge = wrap(left), n = Math.min(width, W - edge);
        for (let y = top; y < bottom; y++) {
            const o = (y - north) * cw + (left - west), r = y * W;
            open.set(blurred.subarray(o, o + n), r + edge);
            if (n < width)
                open.set(blurred.subarray(o + n, o + width), r);
        }
    }
    function themePalette(key, rows, fine) {
        const params = { culture: [0.5, 0.72, 3], language: [0.48, 0.74, 4], religion: [0.5, 0.73, 5] };
        const colors = catPalette(rows.length, ...params[key]);
        for (let i = 0; i < rows.length; i++) {
            const color = rows[i].color;
            if (!color || !fine && key !== 'religion')
                continue;
            for (let c = 0; c < 3; c++)
                colors[i * 3 + c] = fine ? color[c] : Math.round(color[c] * 0.6 + 255 * 0.4);
        }
        return colors;
    }
    // 舆图用色：朱砂、杏黄、松绿、石青与藕紫。纸面提亮后，近岸蓝仍应深于浅海。
    const countryInks = [
        '#df927d', '#91b87e', '#b69ac8', '#e7b85e', '#60b3a6', '#be7485',
        '#819fca', '#bbba70', '#e39eb4', '#719c75', '#a682b5', '#dc9f65',
        '#77ab98', '#c77b62', '#9896c9', '#dacb81', '#669eb1', '#baa281',
        '#c59aaf', '#97c4a2', '#b880a3', '#ecb18c', '#7789af', '#a7b672'
    ].map(hex);
    function countryInk(id) {
        return countryInks[id % countryInks.length].slice();
    }
    // OKLab 色差同时考虑明度和色相。预先缓存每种邻国用色到候选色表的距离。
    function inkLab(rgb) {
        const [r, g, b] = rgb.map(byte => {
            const t = byte / 255;
            return t <= .04045 ? t / 12.92 : ((t + .055) / 1.055) ** 2.4;
        });
        const l = Math.cbrt(.41222147*r + .53633254*g + .05144599*b);
        const m = Math.cbrt(.21190350*r + .68069955*g + .10739696*b);
        const s = Math.cbrt(.08830246*r + .28171884*g + .62997870*b);
        return [ .21045426*l + .79361779*m - .00407205*s,
            1.97799850*l - 2.42859221*m + .45059371*s,
            .02590404*l + .78277177*m - .80867577*s ];
    }
    const inkLabs = countryInks.map(inkLab);
    const inkDistance = (a, b) => (a[0]-b[0])**2 + (a[1]-b[1])**2 + (a[2]-b[2])**2;
    const inkDistances = inkLabs.map(a => inkLabs.map(b => inkDistance(a,b)));
    function assignCountryColors(adjacency, order, fixedColors = [], predecessors = []) {
        const count = adjacency.length, output = new Array(count), distances = new Array(count), slots = new Int16Array(count).fill(-1);
        const used = new Uint32Array(countryInks.length), min = new Float64Array(countryInks.length);
        const nearby = new Uint8Array(countryInks.length);
        for (let id = 0; id < count; id++) {
            const rgb = fixedColors[id];
            if (!rgb) continue;
            output[id] = Array.from(rgb);
            const slot = countryInks.findIndex(c => c[0] === rgb[0] && c[1] === rgb[1] && c[2] === rgb[2]);
            slots[id] = slot;
            if (slot >= 0) { distances[id] = inkDistances[slot]; used[slot]++; }
            else {
                const lab = inkLab(output[id]);
                distances[id] = inkLabs.map(b => inkDistance(lab,b));
            }
        }
        for (const id of order) {
            if (output[id]) continue;
            min.fill(1);
            nearby.fill(0);
            for (const other of adjacency[id]) {
                // 隔着一个邻国也尽量避免同色，不牺牲直接接壤的辨识度。
                for (const next of adjacency[other]) {
                    const slot = slots[next];
                    if (slot >= 0) nearby[slot] = 1;
                }
                const d = distances[other];
                if (d) for (let k = 0; k < min.length; k++) min[k] = Math.min(min[k], d[k]);
            }
            // 同一政权复国或改朝时保留色标，除非会与已着色的同期邻国难以区分。
            const parent = predecessors[id] ?? -1, inherited = parent >= 0 ? slots[parent] : -1;
            let best = inherited;
            if (best < 0 || min[best] < .0121) {
                let score = -Infinity;
                for (let t = 0; t < min.length; t++) {
                    const k = (id * 7 + t) % min.length;
                    // 色差足够后在合格颜色间轮换，避免整片大陆仅反复出现一对互补色。
                    const value = Math.min(.023, min[k]) - .003 * nearby[k] + .0014/(1+used[k]) + .00025*(1-t/min.length);
                    if (value > score) { best = k; score = value; }
                }
            }
            output[id] = countryInk(best);
            slots[id] = best;
            distances[id] = inkDistances[best];
            used[best]++;
        }
        return output;
    }
    function countryPalette(Cv) {
        const countries = Cv.countries, count = countries.length;
        let colors = countries.map(k => k.color);
        if (colors.some(c => !c)) {
            const adjacency = Array.from({ length: count }, () => new Set());
            const W = Cv.W, H = Cv.H, field = Cv.country;
            function connect(a, b) {
                if (a < 0 || b < 0 || a === b) return;
                adjacency[a].add(b); adjacency[b].add(a);
            }
            for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
                const i = y*W+x, a = field[i];
                connect(a, field[y*W+(x+1)%W]);
                if (y+1 < H) connect(a, field[i+W]);
            }
            const order = Array.from({length:count}, (_,i)=>i).sort((a,b)=>adjacency[b].size-adjacency[a].size || a-b);
            colors = assignCountryColors(adjacency, order, colors);
            for (let i = 0; i < count; i++) if (!countries[i].color) countries[i].color = colors[i];
        }
        const country = new Uint8Array(Math.max(1, count) * 3);
        for (let i = 0; i < count; i++) country.set(colors[i], i*3);
        return { country, atlas: country };
    }
    function humanPalette(Cv, provCountry = Int16Array.from(Cv.provinces.map(p => p.country))) {
        const vW = Cv.W, vH = Cv.H;
        const pal = {
            ...countryPalette(Cv), province: catPalette(Cv.provinces.length, 0.45, 0.76, 2),
            culture: themePalette('culture', Cv.cultures, !!Cv.cultureF), language: themePalette('language', Cv.languages, !!Cv.languageF),
            religion: themePalette('religion', Cv.religions, !!Cv.religionF)
        };
        // 省份配色：同一国家的省用该国色相的深浅与微小色相偏移，相邻省按贪心着色错开
        {
            const nP = Cv.provinces.length, adj = Array.from({ length: nP }, () => new Set()), PV = Cv.province;
            for (let y = 0; y < vH; y++)
                for (let x = 0; x < vW; x++) {
                    const i = y * vW + x, a = PV[i];
                    if (a < 0)
                        continue;
                    const r = PV[y * vW + (x + 1) % vW], d = y + 1 < vH ? PV[i + vW] : -1;
                    if (r >= 0 && r !== a) {
                        adj[a].add(r);
                        adj[r].add(a);
                    }
                    if (d >= 0 && d !== a) {
                        adj[a].add(d);
                        adj[d].add(a);
                    }
                }
            const SH = [[0, 0, 0], [0.075, -7, -0.06], [-0.07, 6, 0.04], [0.13, 10, -0.1], [-0.12, -10, 0.06], [0.035, 15, 0.08], [-0.035, -15, -0.08]];
            const shade = new Int8Array(nP).fill(-1), ord = [...Array(nP).keys()].sort((a, b) => adj[b].size - adj[a].size);
            for (const p of ord) {
                const used = new Set();
                for (const o of adj[p])
                    if (provCountry[o] === provCountry[p] && shade[o] >= 0)
                        used.add(shade[o]);
                let k = 0;
                while (used.has(k) && k < SH.length - 1)
                    k++;
                shade[p] = k;
            }
            const cH0 = Cv.countries.map((c, k) => {
                const r = pal.country[k * 3] / 255, g = pal.country[k * 3 + 1] / 255, b = pal.country[k * 3 + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
                let h = 0;
                if (d)
                    h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
                return [(h * 60 + 360) % 360, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
            });
            for (let p = 0; p < nP; p++) {
                const c = cH0[provCountry[p]] || [0, 0, 0.8], v = SH[shade[p]], col = hsl((c[0] + v[1] + 360) % 360, Math.max(0.15, Math.min(0.8, c[1] + v[2])), Math.max(0.5, Math.min(0.88, c[2] + v[0])));
                pal.province[p * 3] = col[0];
                pal.province[p * 3 + 1] = col[1];
                pal.province[p * 3 + 2] = col[2];
            }
        }
        Cv.provinces.forEach((p, i) => { if (p.color)
            for (let c = 0; c < 3; c++)
                pal.province[i * 3 + c] = p.color[c]; });
        return pal;
    }
    // Among the four physical samples, only water carries a body type. On opposite
    // sides of a diagonal saddle their interpolation weights select lake or sea.
    function drawnLakeAt(a, b, c, d, la, lb, lc, ld, tx, ty) {
        const water = (z, lake) => z > 0 ? 0 : lake ? 1 : -1;
        // The bank extends through dry grid centres. At an exactly dry corner the
        // weighted sum is zero even when the only nearby water belongs to the lake.
        if ((a > 0 || la) && (b > 0 || lb) && (c > 0 || lc) && (d > 0 || ld))
            return a <= 0 || b <= 0 || c <= 0 || d <= 0;
        return ((water(a, la) * (1 - tx) + water(b, lb) * tx) * (1 - ty) +
            (water(c, lc) * (1 - tx) + water(d, ld) * tx) * ty) > 0;
    }
    function lakeDepth(L, SZ, W, H, drawn) {
        const N = W * H, D = new Float32Array(N), INF = 1e9;
        for (let i = 0; i < N; i++)
            D[i] = L[i] ? INF : 0;
        const pass = (y0, y1, dy, x0, x1, dx) => {
            for (let y = y0; y !== y1; y += dy)
                for (let x = x0; x !== x1; x += dx) {
                    const i = y * W + x;
                    if (!D[i])
                        continue;
                    let v = D[i];
                    const yp = y - dy;
                    if (yp >= 0 && yp < H) {
                        v = Math.min(v, D[yp * W + x] + 1, D[yp * W + ((x - dx + W) % W)] + 1.414, D[yp * W + ((x + dx + W) % W)] + 1.414);
                    }
                    v = Math.min(v, D[y * W + ((x - dx + W) % W)] + 1);
                    D[i] = v;
                }
        };
        pass(0, H, 1, 0, W, 1);
        pass(H - 1, -1, -1, W - 1, -1, -1);
        const LG = Math.log(400);
        let A = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            if (!L[i])
                continue;
            const sf = SZ && !drawn?.[i] ? Math.max(0.35, Math.min(1, Math.log(Math.max(1, SZ[i])) / LG)) : 1; // 湖越大，湖心能到的深度越深
            A[i] = Math.min(1, D[i] >= INF ? 1 : (D[i] - 0.3) / 2.6) * sf;
        }
        for (let it = 0; it < 1; it++) {
            const B = new Float32Array(N);
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!L[i]) {
                        B[i] = A[i];
                        continue;
                    }
                    let s2 = 0, n = 0;
                    for (let dy = -1; dy <= 1; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= H)
                            continue;
                        for (let dx = -1; dx <= 1; dx++) {
                            s2 += A[yy * W + ((x + dx) % W + W) % W];
                            n++;
                        }
                    }
                    B[i] = s2 / n;
                }
            A = B;
        }
        for (let i = 0; i < N; i++)
            A[i] = A[i] * A[i] * (3 - 2 * A[i]) * 0.92 + A[i] * 0.08; // 缓入缓出，岸边留宽一点的浅色
        return A;
    }
    function sampleRow(gy, H, width, height) {
        const fy = Math.min(height - 1, Math.max(0, gy / H * height - 0.5)), y = Math.floor(fy);
        return { ty: fy - y, r0: y * width, r1: Math.min(height - 1, y + 1) * width };
    }
    function sampleGrid(A, gx, W, row, width) {
        const fx = gx / W * width - 0.5;
        const x = Math.floor(fx), tx = fx - x, a = ((x % width) + width) % width, b = (a + 1) % width;
        return (A[row.r0 + a] * (1 - tx) + A[row.r0 + b] * tx) * (1 - row.ty)
            + (A[row.r1 + a] * (1 - tx) + A[row.r1 + b] * tx) * row.ty;
    }
    // 二次 B 样条在九个格心间平滑过渡。按扫描行复用纵向混色，放大时每列只访问三格。
    function classSampler(field, palette, width, height, elevation, lake, unclaimed) {
      const stamp = new Int32Array(width), columns = new Float64Array(width * 4);
      const rows = new Int32Array(3), weights = new Float64Array(3);
      let line = 0;
      function setRow(gy) {
        line++;
        const y = Math.min(height - 1, Math.max(0, Math.floor(gy))), t = gy - Math.floor(gy);
        rows[0] = Math.max(0, y - 1) * width;
        rows[1] = y * width;
        rows[2] = Math.min(height - 1, y + 1) * width;
        weights[0] = 0.5 * (1 - t) * (1 - t);
        weights[2] = 0.5 * t * t;
        weights[1] = 1 - weights[0] - weights[2];
      }
      function column(x) {
        const offset = x * 4;
        if (stamp[x] === line) return offset;
        stamp[x] = line;
        let red = 0, green = 0, blue = 0, total = 0;
        for (let j = 0; j < 3; j++) {
          const i = rows[j] + x, id = field[i], w = weights[j];
          if (elevation[i] <= 0 || lake[i] || (!unclaimed && id === 255)) continue;
          const colors = id < 0 ? unclaimed : palette, k = id < 0 ? 0 : id * 3;
          if (!colors || k >= colors.length) continue;
          red += colors[k] * w;
          green += colors[k + 1] * w;
          blue += colors[k + 2] * w;
          total += w;
        }
        columns[offset] = red;
        columns[offset + 1] = green;
        columns[offset + 2] = blue;
        columns[offset + 3] = total;
        return offset;
      }
      function sample(gx, out) {
        const x = Math.floor(gx), t = gx - x;
        const a = column(x === 0 ? width - 1 : x - 1), b = column(x), c = column(x + 1 === width ? 0 : x + 1);
        const wa = 0.5 * (1 - t) * (1 - t), wc = 0.5 * t * t, wb = 1 - wa - wc;
        const sum = columns[a + 3] * wa + columns[b + 3] * wb + columns[c + 3] * wc;
        for (let k = 0; k < 3; k++) {
          out[k] = sum > 0 ? (columns[a + k] * wa + columns[b + k] * wb + columns[c + k] * wc) / sum : (unclaimed ? unclaimed[k] : 222);
        }
        return out;
      }
      return { setRow, sample };
    }

    // 快图与精绘共用插值和色表。列的气候格、权重只算一次，主导风边界仍逐风插值。
    function magicSampler(P, M, mode, x0, s, w) {
        const { W, cW } = P, { winds, mana } = M;
        const palette = mode === 'dominant' && M.schools.map(t => hex(t.color));
        const scalar = winds[mode] || mana;
        const left = new Int32Array(w), right = new Int32Array(w), weight = new Float64Array(w);
        const worldX = new Float64Array(w), surfaceX = new Float64Array(w), color = [0, 0, 0];
        for (let x = 0; x < w; x++) {
            const raw = x0 + (x + 0.5) * s, gx = worldX[x] = ((raw % W) + W) % W;
            surfaceX[x] = (((raw - 0.5) % W) + W) % W;
            const f = gx / W * cW - 0.5, k = Math.floor(f);
            left[x] = k < 0 ? cW - 1 : k;
            right[x] = k + 1 === cW ? 0 : k + 1;
            weight[x] = f - k;
        }
        function sample(A, a, b, c, d, tx, ty) {
            return (A[a] * (1 - tx) + A[b] * tx) * (1 - ty) + (A[c] * (1 - tx) + A[d] * tx) * ty;
        }
        function paint(x, row, tide) {
            const a = row.r0 + left[x], b = row.r0 + right[x], c = row.r1 + left[x], d = row.r1 + right[x];
            const tx = weight[x], ty = row.ty, value = sample(scalar, a, b, c, d, tx, ty) * tide;
            if (!palette) return rampColor(RAMPS.magic, value, color);
            let idx = 0, max = -1;
            for (let k = 0; k < winds.length; k++) {
                const v = sample(winds[k], a, b, c, d, tx, ty);
                if (v > max) { idx = k; max = v; }
            }
            const strength = Math.min(1, 0.47 + value * 0.007), rgb = palette[idx];
            color[0] = rgb[0] * strength;
            color[1] = rgb[1] * strength;
            color[2] = rgb[2] * strength;
            return color;
        }
        return { paint, worldX, surfaceX };
    }

    // 第一帧只采样真实地表与气候网格，按相邻像素勾海岸。山影、湖岸细节由精绘条带接替。
    function magicPreview({ P, M, Hy }, { w, h, x0, y0, s, season = 0, aux = {} }) {
        const { W, H, cW, cH, elev } = P, lakes = aux.lakes !== false && Hy.lake;
        const { paint, worldX } = magicSampler(P, M, aux.magicMode, x0, s, w);
        const out = new Uint8ClampedArray(w * h * 4), land = new Uint8Array(w * h);
        const lake = hex(thematicStyle.lake), coast = hex(thematicStyle.coast), alpha = thematicStyle.coastA;
        for (let y = 0; y < h; y++) {
            const gy = Math.fround(y0 + (y + 0.5) * s), offset = Math.min(H - 1, Math.max(0, gy | 0)) * W;
            const row = sampleRow(gy, H, cW, cH), tide = magicTide(M, gy / H, season);
            for (let x = 0; x < w; x++) {
                const i = offset + (worldX[x] | 0), o = y * w + x, j = 4 * o, e = elev[i];
                const rgb = lakes && lakes[i] ? lake : paint(x, row, tide);
                const sea = e <= 0 && rgb !== lake, gain = sea ? 0.82 + Math.max(-0.24, e / 26000) : 1;
                land[o] = !sea;
                out[j] = rgb[0] * gain;
                out[j + 1] = rgb[1] * gain;
                out[j + 2] = rgb[2] * gain + (sea ? 12 : 0);
                out[j + 3] = 255;
            }
        }
        if (aux.coast === false) return out;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const i = y * w + x;
                if (!land[i] || (land[x ? i - 1 : i + w - 1] && land[x + 1 < w ? i + 1 : i - w + 1]
                    && (!y || land[i - w]) && (y + 1 === h || land[i + w]))) continue;
                for (let k = 0; k < 3; k++) out[4*i+k] += (coast[k] - out[4*i+k]) * alpha;
            }
        }
        return out;
    }

    // 土壤色缘由相邻土样共同决定。底层保留较宽的扩散带，表层色团在世界坐标中轻微弯曲；
    // 图例、点读、土壤模拟均继续使用原始类别。海、湖不参与陆上混色。
    function soilSampler(field, palette, width, height, elevation, lake, noise, pixelSize) {
        const diffuseColor = classSampler(field, palette, width, height, elevation, lake, null);
        const fineDetail = Math.max(0, Math.min(1, 1.3 - 2.4 * pixelSize));
        const broadDetail = Math.max(0, Math.min(1, (1.4 - pixelSize) * 2));
        let gy = 0, previousKnot = -Infinity;
        const left = new Float64Array(3), right = new Float64Array(3);
        function setRow(y) {
            gy = y;
            diffuseColor.setRow(y);
            previousKnot = -Infinity;
        }
        // 东侧最后两格接入西侧的同一噪声场，放大或跨日界线时色缘连续。
        function wash(x, frequency, ox, oy) {
            const y = gy * frequency + oy;
            const a = noise(x * frequency + ox, y);
            if (x <= width - 2) return a;
            const t = (x - width + 2) * .5;
            return a + (noise((x - width) * frequency + ox, y) - a) * t * t * (3 - 2 * t);
        }
        // 极端放大时将同一扫描线的色纹按 1/8 模型格取样，避免重复计算同一段噪声。
        function knot(k, dest) {
            const x = k / 8;
            dest[0] = wash(x, .46, 13.6, 27.8) * broadDetail;
            dest[1] = wash(x, .52, 53.1, -9.2) * broadDetail;
            dest[2] = fineDetail ? wash(x, 1.65, -18.1, 32.7) * fineDetail : 0;
        }
        function pigment(weight, edge) {
            const w2 = weight * weight;
            return w2 * weight * (edge + (1 - edge) * weight);
        }
        function sample(x, out) {
            let flow = 0, cross = 0, detail = 0;
            if (broadDetail && pixelSize < .125) {
                const k = Math.floor(x * 8);
                if (previousKnot !== k) {
                    if (previousKnot + 1 === k) left.set(right);
                    else knot(k, left);
                    knot(k + 1, right);
                    previousKnot = k;
                }
                const t = x * 8 - k;
                flow = left[0] + (right[0] - left[0]) * t;
                cross = left[1] + (right[1] - left[1]) * t;
                detail = left[2] + (right[2] - left[2]) * t;
            } else if (broadDetail) {
                flow = wash(x, .46, 13.6, 27.8) * broadDetail;
                cross = wash(x, .52, 53.1, -9.2) * broadDetail;
                detail = fineDetail ? wash(x, 1.65, -18.1, 32.7) * fineDetail : 0;
            }
            const fx = x - .5 + .35 * flow + .065 * detail;
            const fy = Math.min(height - 1, Math.max(0, gy - .5 + .35 * cross - .065 * detail));
            const ix = Math.floor(fx), iy = Math.floor(fy);
            const x0 = (ix + width) % width, x1 = x0 + 1 === width ? 0 : x0 + 1;
            const r0 = iy * width, r1 = Math.min(height - 1, iy + 1) * width;
            const ia = r0 + x0, ib = r0 + x1, ic = r1 + x0, id = r1 + x1;
            const a = elevation[ia] > 0 && !lake[ia] ? field[ia] : 255;
            const b = elevation[ib] > 0 && !lake[ib] ? field[ib] : 255;
            const c = elevation[ic] > 0 && !lake[ic] ? field[ic] : 255;
            const d = elevation[id] > 0 && !lake[id] ? field[id] : 255;
            let red, green, blue, halo = 0;
            if (a === b && a === c && a === d && a !== 255) {
                const p = a * 3;
                red = palette[p]; green = palette[p + 1]; blue = palette[p + 2];
            } else {
                const u = fx - ix, v = fy - iy;
                let wa = a === 255 ? 0 : (1 - u) * (1 - v), wb = b === 255 ? 0 : u * (1 - v);
                let wc = c === 255 ? 0 : (1 - u) * v, wd = d === 255 ? 0 : u * v;
                // 先合并同类土样的覆盖率，再收束色缘；孤立小区和三类交界不会收成直角。
                if (a === b) { wa += wb; wb = 0; }
                if (a === c) { wa += wc; wc = 0; } else if (b === c) { wb += wc; wc = 0; }
                if (a === d) { wa += wd; wd = 0; } else if (b === d) { wb += wd; wd = 0; }
                else if (c === d) { wc += wd; wd = 0; }
                const total = wa + wb + wc + wd;
                if (!total) return diffuseColor.sample(x, out);
                const boundary = Math.min(1, (1 - Math.max(wa, wb, wc, wd) / total) * 3.3);
                const wet = Math.max(0, Math.min(1, .51 + .62 * cross + .32 * detail));
                halo = boundary * (.12 + 0.58 * wet);
                const edge = .28 + .65 * wet;
                const ka = pigment(wa, edge), kb = pigment(wb, edge), kc = pigment(wc, edge), kd = pigment(wd, edge);
                const ink = .85 + .045 * cross, surface = ink / (ka + kb + kc + kd), washWeight = (1 - ink) / total;
                wa = ka * surface + wa * washWeight; wb = kb * surface + wb * washWeight;
                wc = kc * surface + wc * washWeight; wd = kd * surface + wd * washWeight;
                const pa = a === 255 ? 0 : a * 3, pb = b === 255 ? 0 : b * 3;
                const pc = c === 255 ? 0 : c * 3, pd = d === 255 ? 0 : d * 3;
                red = palette[pa] * wa + palette[pb] * wb + palette[pc] * wc + palette[pd] * wd;
                green = palette[pa + 1] * wa + palette[pb + 1] * wb + palette[pc + 1] * wc + palette[pd + 1] * wd;
                blue = palette[pa + 2] * wa + palette[pb + 2] * wb + palette[pc + 2] * wc + palette[pd + 2] * wd;
            }
            if (halo > 0) {
                // 邻色先在较宽的底层渐淡，再露出表层土斑。沿轮廓改变渗量，格心保留本色。
                diffuseColor.sample(x, out);
                red += (out[0] - red) * halo;
                green += (out[1] - green) * halo;
                blue += (out[2] - blue) * halo;
            }
            out[0] = red; out[1] = green; out[2] = blue;
            return out;
        }
        return { setRow, sample };
    }

    function rampColor(ramp, value, out) {
      const f = Math.max(0, Math.min(ramp.n - 1, (value - ramp.lo) / (ramp.hi - ramp.lo) * (ramp.n - 1)));
      const i = Math.min(ramp.n - 2, Math.floor(f)), t = f - i, k = i * 3;
      for (let j = 0; j < 3; j++) out[j] = ramp.out[k + j] + (ramp.out[k + j + 3] - ramp.out[k + j]) * t;
      return out;
    }

    function seasonalTemperature(T, gx, W, climateRow, climateWidth, elev, lake, lakeSurface, cell, terrainRow) {
        let height = 0;
        if (lake[cell])
            height = lakeSurface?.[cell] ?? elev[cell];
        else if (elev[cell] > 0)
            height = sampleGrid(elev, gx, W, terrainRow, W);
        return sampleGrid(T, gx, W, climateRow, climateWidth) - 0.0065 * Math.max(0, height);
    }
    function seasonalSample(P, Hy, K, gx, gy, season) {
        const { W, H } = P, { cW, cH } = K;
        const climateRow = sampleRow(gy, H, cW, cH), terrainRow = sampleRow(gy, H, W, H);
        const cell = Math.floor(gy) * W + Math.floor(gx);
        const lakeSurface = Hy.lakeLv || Hy.dispElev;
        return { ts: seasonalTemperature(K.T0[season], gx, W, climateRow, cW, P.elev, Hy.lake, lakeSurface, cell, terrainRow),
            ps: sampleGrid(K.Ps[season], gx, W, climateRow, cW) };
    }
    // 河谷只调整陆地高程。港城和航线在 projectSites 中贴合真实岸线，显示层不再挖湾。
    function valleyKit({ W, H }, marine, baseAt, terrainChannels) {
        const N = W * H;
        const wrapX = x => ((x % W) + W) % W;
        let kit; // 首次放大出图时才建（约百万次地表采样），之后整张世界复用
        const cellOf = (gx, gy) => Math.min(H - 1, Math.max(0, Math.floor(gy))) * W + wrapX(Math.floor(gx));
        const out = [0, 0];
        return {
            near(gx, gy) {
                if (kit === undefined) {
                    G.Noise.setCoastDistFast(true);
                    try {
                        kit = buildKit();
                    }
                    finally {
                        G.Noise.setCoastDistFast(false);
                    }
                }
                if (!kit)
                    return false;
                const c = cellOf(gx, gy);
                return kit.cnt[c + 1] > kit.cnt[c];
            },
            apply(gx, gy, eR, eB) { return applyKit(kit, gx, gy, eR, eB); }
        };
        function buildKit() {
        const R = terrainChannels.rivers, qth = terrainChannels.qth || 1;
        const seaV = (x, y) => G.Noise.coastSurface(marine, W, H, x, y, true);
        const S = []; // 河谷段：x0 y0 x1 y1 f0 f1 r0 r1 b0 b1 k0 k1（f 谷底高程，r 谷壁影响半径，b 谷底半宽，单位：格；k 下切强度）
        if (R && R.pts && R.offs) {
            const { pts, offs } = R, nR = offs.length - 1, keyAt = v => Math.round(((pts[v * 7] % W) + W) % W * 64) * 1e6 + Math.round(pts[v * 7 + 1] * 64);
            const startOf = new Map(), into = new Map(); // 节点 → 从这里起笔的河段；节点 → 在这里收笔的河段
            for (let r = 0; r < nR; r++)
                if (offs[r + 1] - offs[r] >= 2) {
                    const ks = keyAt(offs[r]), ke = keyAt(offs[r + 1] - 1);
                    (startOf.get(ks) || startOf.set(ks, []).get(ks)).push(r);
                    (into.get(ke) || into.set(ke, []).get(ke)).push(r);
                }
            // 第一遍：几何与原始地表
            const RS = new Array(nR);
            for (let r = 0; r < nR; r++) {
                const a = offs[r], n = offs[r + 1] - a;
                if (n < 2)
                    continue;
                const xs = new Float64Array(n), ys = new Float64Array(n), z = new Float64Array(n), rw = new Float64Array(n), bw = new Float64Array(n), sEnd = new Float64Array(n);
                for (let k = 0; k < n; k++) {
                    let x = pts[(a + k) * 7];
                    if (k)
                        x = xs[k - 1] + (((x - xs[k - 1]) + W / 2) % W + W) % W - W / 2;
                    xs[k] = x;
                    ys[k] = pts[(a + k) * 7 + 1];
                    z[k] = baseAt(wrapX(x), ys[k]); // 与地图同一张地表（三次插值 + 海岸、湖岸收口，不含细节起伏）
                    const lq = Math.log10(Math.max(1, pts[(a + k) * 7 + 2] / qth));
                    rw[k] = Math.max(0.3, Math.min(1.3, 0.32 + 0.24 * lq));
                    bw[k] = Math.min(0.14, 0.04 + 0.03 * lq);
                }
                for (let k = n - 2; k >= 0; k--)
                    sEnd[k] = sEnd[k + 1] + Math.hypot(xs[k + 1] - xs[k], ys[k + 1] - ys[k]);
                RS[r] = { a, n, xs, ys, z, rw, bw, sEnd, f: null, ks: keyAt(a), ke: keyAt(a + n - 1) };
            }
            // 第二遍：自上游往下游（拓扑序）定谷底——每段起点承接所有来水河段末端的最低谷底，顺流只降不升，汇流处不再“回升”
            const pend = new Int32Array(nR), order = [];
            for (let r = 0; r < nR; r++)
                if (RS[r])
                    pend[r] = (into.get(RS[r].ks) || []).filter(i => i !== r).length;
            for (let r = 0; r < nR; r++)
                if (RS[r] && !pend[r])
                    order.push(r);
            for (let h = 0; h < order.length; h++)
                for (const t of startOf.get(RS[order[h]].ke) || [])
                    if (t !== order[h] && --pend[t] === 0)
                        order.push(t);
            const seen = new Uint8Array(nR);
            for (const r of order)
                seen[r] = 1;
            for (let r = 0; r < nR; r++)
                if (RS[r] && !seen[r])
                    order.push(r); // 成环（极少）：按原序补上
            for (const r of order) {
                const Q = RS[r];
                let f0 = Q.z[0];
                for (const i of into.get(Q.ks) || [])
                    if (i !== r && RS[i]?.f)
                        f0 = Math.min(f0, RS[i].f[RS[i].n - 1]);
                const f = Q.f = new Float64Array(Q.n);
                for (let k = 0; k < Q.n; k++)
                    f[k] = k ? Math.min(f[k - 1], Q.z[k]) : f0;
            }
            // 第三遍：支流末段平滑落到干流谷底（不留悬谷台阶）、源头渐深、入海口降到岸边，再切成谷段
            for (let r = 0; r < nR; r++) {
                const Q = RS[r];
                if (!Q)
                    continue;
                const { n, xs, ys, rw, bw, sEnd, f } = Q, source = !(into.get(Q.ks) || []).some(i => i !== r);
                const down = (startOf.get(Q.ke) || []).find(i => i !== r);
                if (down !== undefined && RS[down]) {
                    const fJ = RS[down].f[0], Lb = 1;
                    for (let k = 0; k < n; k++)
                        if (sEnd[k] < Lb && f[k] > fJ) {
                            const u = sEnd[k] / Lb;
                            f[k] = fJ + (f[k] - fJ) * u * u * (3 - 2 * u);
                        }
                }
                const dep = new Float64Array(n).fill(1); // 下切强度：源头为 0，约 1.2 格内平滑到满
                if (source)
                    for (let k = 0; k < n; k++) {
                        const u = Math.min(1, (sEnd[0] - sEnd[k]) / 1.2);
                        dep[k] = u * u * (3 - 2 * u);
                    }
                // 入海河段：末端落在显示海岸上（riversForView 已贴岸），谷底顺坡降到岸边（约 0.5 m）。
                // 不再把谷底压到海平面以下“造”一个河口水面——河尾落在小湖或离岸稍远处时会冒出孤立的圆潭、楔形水面
                if (down === undefined && Math.abs(seaV(wrapX(xs[n - 1]), ys[n - 1])) < 6)
                    for (let k = 0; k < n; k++)
                        f[k] = Math.min(f[k], 0.5 + 60 * sEnd[k]);
                for (let k = 0; k < n; k++)
                    if (f[k] < 0.5)
                        f[k] = 0.5; // 谷底不低于海面：下切只改陆地起伏，不改海陆
                for (let k = 0; k + 1 < n; k++)
                    S.push(xs[k], ys[k], xs[k + 1], ys[k + 1], f[k], f[k + 1], rw[k], rw[k + 1], bw[k], bw[k + 1], dep[k], dep[k + 1]);
            }
        }
        if (!S.length) return null;
        // 按格分桶（CSR），只登记影响各格的河谷段。
        const nS = S.length / SN, cnt = new Int32Array(N + 1);
        const cover = (x0, y0, x1, y1, r, fn) => {
            const ya = Math.max(0, Math.floor(Math.min(y0, y1) - r)), yb = Math.min(H - 1, Math.floor(Math.max(y0, y1) + r));
            const xa = Math.floor(Math.min(x0, x1) - r), xb = Math.floor(Math.max(x0, x1) + r);
            if (xb - xa > W / 2)
                return;
            for (let y = ya; y <= yb; y++)
                for (let x = xa; x <= xb; x++)
                    fn(y * W + wrapX(x));
        };
        const each = fn => {
            for (let i = 0; i < nS; i++) {
                const o = i * SN;
                cover(S[o], S[o + 1], S[o + 2], S[o + 3], WIDEN * Math.max(S[o + 6], S[o + 7]), c => fn(c, i));
            }
        };
        each(c => cnt[c + 1]++);
        for (let i = 0; i < N; i++)
            cnt[i + 1] += cnt[i];
        const fill = Int32Array.from(cnt.subarray(0, N)), ids = new Int32Array(cnt[N]);
        each((c, i) => { ids[fill[c]++] = i; });
        return { cnt, ids, Sf: Float64Array.from(S) };
        }
        function applyKit({ cnt, ids, Sf }, gx, gy, eR, eB) {
            const c = cellOf(gx, gy);
            let r0 = eR, b0 = eB, gR = 1, fR = 0, gB = 1, fB = 0;
            for (let k = cnt[c]; k < cnt[c + 1]; k++) {
                const id = ids[k];
                const o = id * SN, ax = Sf[o], ay = Sf[o + 1], dx = Sf[o + 2] - ax, dy = Sf[o + 3] - ay;
                let px = gx - ax;
                px -= Math.round(px / W) * W;
                const py = gy - ay, L2 = dx * dx + dy * dy;
                const t = L2 > 1e-12 ? Math.max(0, Math.min(1, (px * dx + py * dy) / L2)) : 0;
                const qx = px - t * dx, qy = py - t * dy, d = Math.sqrt(qx * qx + qy * qy);
                const r1 = Sf[o + 6] + (Sf[o + 7] - Sf[o + 6]) * t;
                if (d >= WIDEN * r1)
                    continue;
                const kk = Sf[o + 10] + (Sf[o + 11] - Sf[o + 10]) * t;
                if (!(kk > 0))
                    continue;
                const f = Sf[o + 4] + (Sf[o + 5] - Sf[o + 4]) * t, bb = Sf[o + 8] + (Sf[o + 9] - Sf[o + 8]) * t;
                const rr = Math.min(WIDEN * r1, Math.max(r1, (Math.max(eR, eB) - f) / SLOPE));
                if (d >= rr)
                    continue;
                const u = Math.max(0, (d - bb) / (rr - bb)), g = 1 - kk * (1 - 0.5 * u * (2 - u) - 0.5 * u * u * (3 - 2 * u)); // 谷底略平、谷壁上缓下陡
                if (eR > f) {
                    const v = f + (eR - f) * g;
                    if (v < r0)
                        r0 = v;
                }
                else if (g < gR && f - eR < RAISE) { // 河床上的小坑（细节起伏、收口）抬平到谷底：顺流不再忽高忽低
                    gR = g;
                    fR = f;
                }
                if (eB > f) {
                    const v = f + (eB - f) * g;
                    if (v < b0)
                        b0 = v;
                }
                else if (g < gB && f - eB < RAISE) {
                    gB = g;
                    fB = f;
                }
            }
            if (r0 === eR && gR < 1)
                r0 = fR + (eR - fR) * gR;
            if (b0 === eB && gB < 1)
                b0 = fB + (eB - fB) * gB;
            out[0] = Math.max(.5, r0);
            out[1] = Math.max(.5, b0);
            return out;
        }
    }
    const SN = 12, WIDEN = 1.8, SLOPE = 1100, RAISE = 150; // 河谷段字段数；深切处谷壁放缓（坡度约 ≤ SLOPE 米 / 格，谷宽最多放到 WIDEN 倍）；河床小坑最多抬平 RAISE 米
    function create(world) {
        // Per-renderer coast context: snapshot generation-time warp/terrain registrations
        // from the default context, replay them into the new context, then this renderer's
        // version/scale/registries stay isolated instead of overwriting the globals.
        const coastCtx = G.Noise.createCoastContext();
        const Hg = world.Hy || {}, Pg = world.P || {}, inherit = [];
        for (const A of [Hg.lakeRel, Hg.lakeSoft, Hg.lakeView, Hg.dispElev, Pg.elev]) {
            if (!A)
                continue;
            const warp = G.Noise.coastWarpOf(A), policy = G.Noise.terrainPolicyOf(A), shore = G.Noise.surveyedShoreOf(A);
            if (warp || policy || shore)
                inherit.push([A, warp, policy, shore]);
        }
        return G.Noise.withCoastContext(coastCtx, () => {
            for (const [A, warp, policy, shore] of inherit) {
                if (warp)
                    G.Noise.setCoastWarp(A, warp.amp, warp.rough);
                if (policy)
                    G.Noise.bindTerrain(A, policy);
                if (shore)
                    G.Noise.bindSurveyedShore(A, shore);
            }
            return createWithCoast(world, coastCtx);
        });
    }
    function createWithCoast(world, coastCtx) {
        const { P, Cl, K, Hy, Cv } = world;
        const popPosition = value => {
            if (!(value > 0))
                return 0;
            if (Cv.stats.populationDensityUniform)
                return 2.5;
            const cuts = Cv.stats.populationDensityBreaks;
            let c = 0;
            while (c < cuts.length && (c === 0 ? value > cuts[c] : value >= cuts[c]))
                c++;
            const lo = c ? cuts[c - 1] : 0, hi = c < cuts.length ? cuts[c] : Cv.stats.populationDensityHigh;
            return c + (hi > lo ? (lo > 0 ? Math.max(0, Math.min(1, Math.log(value / lo) / Math.log(hi / lo))) : Math.max(0, Math.min(1, (value - lo) / (hi - lo)))) : 0.5); // 档内按对数插值：密度是等比变化的
        };
        const W = P.W, H = P.H, cW = P.cW, cH = P.cH, vW = Cv.W, vH = Cv.H;
        const elev = P.elev, elevD = Hy.dispElev || P.elev; // elevD：与水系对齐的显示地表（湖面齐平、洼地填平、湖口开谷），只用于设色、晕渲与等高线
        const faithful = !!(P.terrainImport && !P.terrainImport.editor); // 上传图纸：逐像素忠实；编辑器地形：按程序世界渲染
        const surveyed = !!P.surveyedShore;
        const authoredLakes = surveyed || !!(P.editedLakes || P.terrainImport?.editor);
        // Negative authored lake samples encode depth below their local water surface.
        // Only the marine field may be tested against sea level to draw the ocean.
        const liftedBeds = authoredLakes && Hy.lakeLv && Hy.lake.some((wet, i) => wet && elev[i] <= 0);
        const marineElev = liftedBeds ? Float32Array.from(elev, (z, i) => z <= 0 && Hy.lake[i] ? Math.max(.5, Hy.lakeLv[i]) : z) : elev;
        const inputLakes = authoredLakes && Hy.lakeRel ? null : P.editedLakes || P.terrainImport?.lakes;
        if (faithful) {
            G.TerrainImport.bind(P);
            for (const field of [elevD, Hy.lakeSoft, Hy.lakeView])
                G.Noise.bindTerrain(field, P.terrainImport);
            if (surveyed) G.Noise.bindSurveyedShore(marineElev, P.surveyedShore);
        }
        const n2 = G.Noise.simplex2(world.cfg.seed + 4242), j2 = G.Noise.simplex2(world.cfg.seed + 4343);
        const wrappedReliefNoise = G.Noise.reliefSampler(W,n2,j2);
        const KC = Uint8Array.from(G.Climate.KOPPEN.flatMap(k => hex(k[2])));
        const BC = Uint8Array.from(G.Climate.BIOMES.flatMap(b => hex(b[1])));
        const SC = Uint8Array.from(G.Soil.TYPES.flatMap(t => hex(t[2])));
        const provCountry = Int16Array.from(Cv.provinces.map(p => p.country));
        const pal = {
            ...humanPalette(Cv, provCountry),
            species: Uint8Array.from(Cv.speciesLibraries.flatMap(s => s.color)),
            plate: catPalette(P.plates.length, 0.4, 0.78, 6),
            basin: catPalette(Hy.basinCount + 1, 0.45, 0.76, 7),
            dejure: Uint8Array.from((Cv.dejureTitles || []).flatMap(t => t.rgb)) // 法理头衔：配色与历史时间线同一套
        };
        pal.basin.set([236, 232, 222], 0);
        // 行政制度：每个国家按制度类着色（行政制 / 封建制 / 游牧制……），同一制度的相邻国家靠国界区分
        pal.system = new Uint8Array(Math.max(1, Cv.countries.length) * 3);
        // 一种制度一种颜色（参考 CK3 政体地图），同制度的国家连成一片；附庸保留本国制度色、略浅
        if (G.AdminSys) {
            const A = G.AdminSys, top = i => { let x = i; for (let g = 0; g < 8; g++) {
                const l = Cv.countries[x].liege;
                if (l === undefined || l < 0 || l === x || !Cv.countries[l])
                    break;
                x = l;
            } return x; };
            Cv.countries.forEach(k => { k.sys = A.mapClass(k); });
            Cv.countries.forEach((k, i) => { const t = top(i), cl = k.sys, c = A.COL[cl], w = t !== i ? 0.5 : 0.36; for (let j = 0; j < 3; j++)
                pal.system[i * 3 + j] = Math.round(c[j] * (1 - w) + 255 * w); });
        }
        const cellKm = 2 * Math.PI * world.cfg.radius / W;
        G.Noise.setCoastScale(cellKm);
        // 地形 v2 的海岸（新世界）；旧存档为 v1；编辑器与上传图纸的海岸是作者画定的，不加扭曲。
        // Worker 里可能同时有多个渲染器（地形预览），每次出图前重设一次
        const coastV = world.cfg.terrainInput ? 1 : world.cfg.terrainV;
        G.Noise.setCoastVersion(coastV);
        // 陆地等高线层（与 worker 中 23 层 hypsometry 相同：档界按平方递增，低地加密）
        const CLV = contourLevels(P.maxE || 6000);
        const CPAPER = hex(COMPO.paper), CBIO = COMPO.bio.map(hex), CHYP = COMPO.hyp.map(([e, c]) => [e, c && hex(c)]), CLAKE = hex(COMPO.lake), CCOAST = hex(COMPO.coast), CWAVE = hex(COMPO.wave), CSHORE = hex(COMPO.shore), CLIFT = hex(COMPO.lift);
        const TRIBAL = hex('#efe6d2'), WILD = hex('#f3efe6'), LAKE = hex('#a7d3ea'), COAST = hex('#3d5a73'), SEAFLAT = hex('#b9dcec'), LANDFLAT = hex('#e9e4d2');
        // 分类数据的颜色：四邻格按双线性权重混合 → 自然渐变（不出现方块）
        const SNOW_AMT = [0, 0.34, 0.86, 0.22, 0.8];
        const civCol = (topic, vi, out) => {
            let id = -1, arr = null;
            if (topic === 'country' || topic === 'govern' || topic === 'heritage' || topic === 'poi') {
                id = Cv.country[vi];
                arr = pal.country;
            }
            else if (topic === 'system') {
                id = Cv.country[vi];
                arr = pal.system;
            }
            else if (topic === 'province') {
                id = Cv.province[vi];
                arr = pal.province;
            }
            else if (topic === 'culture') {
                id = Cv.culture[vi];
                arr = pal.culture;
            }
            else if (topic === 'species') {
                id = Cv.species[vi];
                arr = pal.species;
            }
            else if (topic === 'language') {
                id = Cv.language[vi];
                arr = pal.language;
            }
            else if (topic === 'religion') {
                id = Cv.religion[vi];
                arr = pal.religion;
            }
            if (id >= 0 && (topic === 'culture' || topic === 'language') && (topic === 'culture' ? Cv.civInf : Cv.langInf)) { // 与实际治理同样的晕染：核心浓、外围淡
                const g = (topic === 'culture' ? Cv.civInf : Cv.langInf)[vi] / 255;
                out[0] = 246 + (arr[id * 3] - 246) * g;
                out[1] = 241 + (arr[id * 3 + 1] - 241) * g;
                out[2] = 230 + (arr[id * 3 + 2] - 230) * g;
                return;
            }
            if (id >= 0) {
                out[0] = arr[id * 3];
                out[1] = arr[id * 3 + 1];
                out[2] = arr[id * 3 + 2];
                if (topic === 'govern') {
                    const g = Cv.gov[vi] / 255;
                    out[0] = 246 + (out[0] - 246) * g;
                    out[1] = 241 + (out[1] - 241) * g;
                    out[2] = 230 + (out[2] - 230) * g;
                }
                return;
            }
            const c = Cv.nominal[vi] >= 0 || Cv.country[vi] >= 0 ? TRIBAL : WILD;
            out[0] = c[0];
            out[1] = c[1];
            out[2] = c[2];
        };
        const tmpC = [0, 0, 0], acc = [0, 0, 0];
        // 国家 / 实际治理 / 省份：使用全分辨率细化疆界（与矢量国界、省界完全一致）
        const FULL = { country: 1, govern: 1, province: 1, heritage: 1, poi: 1, atlas: 1, system: 1, dejure: 1 };
        // 法理疆域：全分辨率区块编号图上的最高法理头衔；有国家而无法理头衔的土地画浅灰褐，无主之地沿用部族 / 荒野底色
        const DJ_NONE = hex('#e4ddcf');
        const dejureCol = (f, out, A) => {
            const t = (A || Cv.dejureF)[f];
            if (t >= 0) {
                out[0] = pal.dejure[t * 3];
                out[1] = pal.dejure[t * 3 + 1];
                out[2] = pal.dejure[t * 3 + 2];
                return;
            }
            const k = Cv.countryF ? Cv.countryF[f] : -1, c = k >= 0 ? DJ_NONE : k === -1 ? TRIBAL : WILD;
            out[0] = c[0];
            out[1] = c[1];
            out[2] = c[2];
        };
        // 附庸国 → 直接宗主（-1 为独立）；地图上附庸只用同色系，不画斜纹
        const VAS = (() => { const v = new Int16Array(Cv.countries.length).fill(-1); let any = false; Cv.countries.forEach((k, i) => { if (k.liege !== undefined && k.liege >= 0 && k.liege !== i) {
            v[i] = k.liege;
            any = true;
        } }); return any ? v : null; })();
        const fullCol = (topic, f, out) => {
            const y = (f / W) | 0, x = f - y * W, vi = Math.min(vH - 1, y >> 1) * vW + Math.min(vW - 1, x >> 1);
            // 标签取政区标签场（与显示用湖岸一致）：显示为陆地的湖岸格也有国家，显示为湖面的格不画国界
            const m = POL ? POL.MF[f] : null, k = m === null ? Cv.countryF[f] : m >= 2000000 ? m - 2000000 : m >= 1000000 ? provCountry[m - 1000000] : m < -1 ? -2 : m;
            if (k >= 0) {
                let arr = topic === 'atlas' ? pal.atlas : topic === 'system' ? pal.system : pal.country, id = k;
                if (topic === 'province') {
                    const p = m === null ? Cv.provinceF[f] : m >= 1000000 && m < 2000000 ? m - 1000000 : -1;
                    if (p >= 0) {
                        arr = pal.province;
                        id = p;
                    }
                    else if (world.authoredGeography) {
                        out[0] = WILD[0];
                        out[1] = WILD[1];
                        out[2] = WILD[2];
                        return;
                    }
                }
                if (topic === 'dejure' && world.authoredGeography) {
                    out[0] = DJ_NONE[0];
                    out[1] = DJ_NONE[1];
                    out[2] = DJ_NONE[2];
                    return;
                }
                out[0] = arr[id * 3];
                out[1] = arr[id * 3 + 1];
                out[2] = arr[id * 3 + 2];
                if (topic === 'govern') {
                    const g = G.HistoryAdministration.presentValue(world, f, vi, false) / 255;
                    out[0] = 246 + (out[0] - 246) * g;
                    out[1] = 241 + (out[1] - 241) * g;
                    out[2] = 230 + (out[2] - 230) * g;
                }
                if (topic === 'heritage' || topic === 'poi') {
                    out[0] = 244 + (out[0] - 244) * 0.22;
                    out[1] = 238 + (out[1] - 238) * 0.22;
                    out[2] = 226 + (out[2] - 226) * 0.22;
                } // 遗迹地图：淡化的国家疆域作底
                return;
            }
            const c = (m === null ? k !== -4 && Cv.nominal[vi] >= 0 : m === -1) ? TRIBAL : WILD;
            out[0] = c[0];
            out[1] = c[1];
            out[2] = c[2];
        };
        // 疆界松散的国家（apply.js 标出 gradKm）：与历史时间线一样由都城向外渐淡、与相邻的部族之地相互晕开，不画硬边。
        // 软层在半分辨率网格上：松散国家的格记“预乘透明度的颜色”，无主陆地记透明（参与平均、使边缘淡出），疆界清晰的国家与水面不参与；
        // 两遍方框模糊后逐像素双线性取样，叠在部族底色上
        const GRADK = Cv.countries.map(k => k.gradKm > 0 ? k.gradKm : 0), anyGrad = GRADK.some(v => v > 0);
        let SOFT = null;
        function softLayer() {
            if (SOFT || !anyGrad)
                return SOFT;
            const N0 = vW * vH, Rk = (Cv.hist && Cv.hist.R) || world.cfg.radius || 6371;
            const L = [new Float32Array(N0), new Float32Array(N0), new Float32Array(N0), new Float32Array(N0), new Float32Array(N0)]; // R·a, G·a, B·a, a, 覆盖
            const unit = i => { const y = (i / vW) | 0, x = i - y * vW, lon = (x + 0.5) / vW * 2 * Math.PI, lat = (0.5 - (y + 0.5) / vH) * Math.PI; return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]; };
            const capU = Cv.countries.map((k, i) => GRADK[i] ? unit(k.gradCell >= 0 ? k.gradCell : 0) : null);
            for (let i = 0; i < N0; i++) {
                if (!Cv.land[i] || Cv.ice[i])
                    continue;
                const k = Cv.country[i];
                if (k >= 0 && !GRADK[k])
                    continue; // 疆界清晰的国家：不参与
                L[4][i] = 1;
                if (k < 0)
                    continue;
                const u = unit(i), c = capU[k], dx = u[0] - c[0], dy = u[1] - c[1], dz = u[2] - c[2], km = Math.sqrt(dx * dx + dy * dy + dz * dz) * Rk;
                const t = Math.max(0.3, Math.min(1, 1.25 - km / GRADK[k])); // 与时间线同式：都城一带最浓，远处淡到三成
                L[0][i] = pal.country[k * 3] * t;
                L[1][i] = pal.country[k * 3 + 1] * t;
                L[2][i] = pal.country[k * 3 + 2] * t;
                L[3][i] = t;
            }
            const T = new Float32Array(N0), Rb = 2;
            const pass = A => {
                for (let y = 0; y < vH; y++) {
                    const row = y * vW;
                    let v = 0;
                    for (let k = -Rb; k <= Rb; k++)
                        v += A[row + ((k % vW) + vW) % vW];
                    for (let x = 0; x < vW; x++) {
                        T[row + x] = v;
                        v += A[row + (x + Rb + 1) % vW] - A[row + ((x - Rb) % vW + vW) % vW];
                    }
                }
                for (let x = 0; x < vW; x++) {
                    let v = 0;
                    for (let k = 0; k <= Rb && k < vH; k++)
                        v += T[k * vW + x];
                    for (let y = 0; y < vH; y++) {
                        A[y * vW + x] = v;
                        const a = y - Rb, b = y + Rb + 1;
                        if (b < vH)
                            v += T[b * vW + x];
                        if (a >= 0)
                            v -= T[a * vW + x];
                    }
                }
            };
            for (const A of L)
                for (let it = 0; it < 2; it++)
                    pass(A);
            SOFT = L;
            return SOFT;
        }
        // 软层取样：返回透明度（0 表示不覆盖），颜色写入 softC
        const softC = [0, 0, 0];
        function softAt(gx, rp) {
            const L = SOFT, cov = bilinR(L[4], gx, rp, vW);
            if (!(cov > 1e-4))
                return 0;
            const a = bilinR(L[3], gx, rp, vW);
            if (!(a > 1e-4))
                return 0;
            softC[0] = bilinR(L[0], gx, rp, vW) / a;
            softC[1] = bilinR(L[1], gx, rp, vW) / a;
            softC[2] = bilinR(L[2], gx, rp, vW) / a;
            return Math.min(1, a / cov);
        }
        // 文明 / 语言影响：核心浓、边缘淡，交界处两侧颜色相互渗透（与实际治理同样的渐变表达）
        function gradient(name, arr, gw, gh) {
            const id = name === 'culture' ? Cv.culture : Cv.language, N0 = gw * gh;
            // 到异族（或无主地）边界的距离 → 影响强度
            const dd = new Float32Array(N0).fill(1e9), qq = new Int32Array(N0);
            let h = 0, t = 0;
            for (let i = 0; i < N0; i++) {
                if (id[i] < 0)
                    continue;
                const y = (i / gw) | 0, x = i - y * gw;
                const ns = [y > 0 ? i - gw : -1, y + 1 < gh ? i + gw : -1, y * gw + (x + 1) % gw, y * gw + (x - 1 + gw) % gw];
                if (ns.some(j => j >= 0 && Cv.land[j] && id[j] !== id[i])) {
                    dd[i] = 0;
                    qq[t++] = i;
                }
            }
            while (h < t) {
                const i = qq[h++], y = (i / gw) | 0, x = i - y * gw;
                for (const j of [y > 0 ? i - gw : -1, y + 1 < gh ? i + gw : -1, y * gw + (x + 1) % gw, y * gw + (x - 1 + gw) % gw])
                    if (j >= 0 && id[j] === id[i] && dd[j] > dd[i] + 1) {
                        dd[j] = dd[i] + 1;
                        qq[t++] = j;
                    }
            }
            // 颜色渗透：只在陆地上做两次可分离盒滤波（半径 5 半格）
            let A = Float32Array.from(arr), Wt = new Float32Array(N0);
            for (let i = 0; i < N0; i++)
                Wt[i] = id[i] >= 0 ? 1 : 0;
            for (let i = 0; i < N0; i++) {
                A[i * 3] *= Wt[i];
                A[i * 3 + 1] *= Wt[i];
                A[i * 3 + 2] *= Wt[i];
            }
            const R = 5;
            const pass = (S, ch, horiz) => {
                const O = new Float32Array(S.length);
                if (horiz)
                    for (let y = 0; y < gh; y++) {
                        for (let c = 0; c < ch; c++) {
                            let acc2 = 0;
                            for (let k = -R; k <= R; k++)
                                acc2 += S[(y * gw + ((k % gw) + gw) % gw) * ch + c];
                            for (let x = 0; x < gw; x++) {
                                O[(y * gw + x) * ch + c] = acc2;
                                acc2 += S[(y * gw + (x + R + 1) % gw) * ch + c] - S[(y * gw + ((x - R) % gw + gw) % gw) * ch + c];
                            }
                        }
                    }
                else
                    for (let x = 0; x < gw; x++)
                        for (let c = 0; c < ch; c++) {
                            for (let y = 0; y < gh; y++) {
                                let acc2 = 0;
                                for (let k = -R; k <= R; k++) {
                                    const yy = Math.min(gh - 1, Math.max(0, y + k));
                                    acc2 += S[(yy * gw + x) * ch + c];
                                }
                                O[(y * gw + x) * ch + c] = acc2;
                            }
                        }
                return O;
            };
            for (let it = 0; it < 2; it++) {
                A = pass(pass(A, 3, true), 3, false);
                Wt = pass(pass(Wt, 1, true), 1, false);
            }
            for (let i = 0; i < N0; i++) {
                if (id[i] < 0 || !Wt[i])
                    continue;
                const d = dd[i], core = Math.min(1, d / 9), mixB = 0.75 * (1 - Math.min(1, d / 5)); // 交界 5 格内渗透邻族颜色
                const br = A[i * 3] / Wt[i], bg = A[i * 3 + 1] / Wt[i], bb = A[i * 3 + 2] / Wt[i];
                let r = arr[i * 3] + (br - arr[i * 3]) * mixB, g = arr[i * 3 + 1] + (bg - arr[i * 3 + 1]) * mixB, b = arr[i * 3 + 2] + (bb - arr[i * 3 + 2]) * mixB;
                const fade = 0.42 * (1 - core); // 影响由核心向外减弱
                arr[i * 3] = r + (244 - r) * fade;
                arr[i * 3 + 1] = g + (240 - g) * fade;
                arr[i * 3 + 2] = b + (230 - b) * fade;
            }
        }
        // 预计算每格颜色表（RGB），渲染时只做无闭包的双线性混合
        const tables = new Map();
        function table(name) {
            if (tables.has(name))
                return tables.get(name);
            let gw, gh, fn;
            if (name === 'compoBio') {
                gw = W;
                gh = H;
                fn = (i, o) => { const k = Cl.biome[i], c = k === 255 || !CBIO[k] ? CPAPER : CBIO[k]; o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; };
            }
            else if (name === 'plates') {
                gw = cW;
                gh = cH;
                fn = plateAt;
            }
            else if (name === 'dejure' && Cv.dejureF) {
                gw = W;
                gh = H;
                fn = dejureCol;
            }
            else if (name === 'dejureRoot' && Cv.dejureRootF) {
                gw = W;
                gh = H;
                fn = (f, o) => dejureCol(f, o, Cv.dejureRootF);
            }
            else if (FULL[name] && Cv.countryF) {
                gw = W;
                gh = H;
                political();
                fn = (f, o) => fullCol(name, f, o);
            }
            else {
                gw = vW;
                gh = vH;
                fn = (i, o) => civCol(name, i, o);
            }
            const arr = new Uint8Array(gw * gh * 3);
            for (let i = 0; i < gw * gh; i++) {
                fn(i, tmpC);
                arr[i * 3] = tmpC[0];
                arr[i * 3 + 1] = tmpC[1];
                arr[i * 3 + 2] = tmpC[2];
            }
            if (name === 'compoBio') { // 群系水彩：在陆地上模糊约 2.5 格，交界处颜色晕开，不留硬边
                const N0 = gw * gh, Wt = new Float32Array(N0), A = new Float32Array(N0 * 3);
                for (let i = 0; i < N0; i++)
                    if (Cl.biome[i] !== 255 && elev[i] > 0) {
                        Wt[i] = 1;
                        A[i * 3] = arr[i * 3];
                        A[i * 3 + 1] = arr[i * 3 + 1];
                        A[i * 3 + 2] = arr[i * 3 + 2];
                    }
                const R = 2, T = new Float32Array(N0 * 3), T1 = new Float32Array(N0);
                const pass = (S3, S1) => {
                    for (let y = 0; y < gh; y++)
                        for (let x = 0; x < gw; x++) {
                            let r = 0, g2 = 0, b2 = 0, w2 = 0;
                            for (let k = -R; k <= R; k++) {
                                const j = y * gw + ((x + k) % gw + gw) % gw;
                                r += S3[j * 3];
                                g2 += S3[j * 3 + 1];
                                b2 += S3[j * 3 + 2];
                                w2 += S1[j];
                            }
                            const i = y * gw + x;
                            T[i * 3] = r;
                            T[i * 3 + 1] = g2;
                            T[i * 3 + 2] = b2;
                            T1[i] = w2;
                        }
                    for (let y = 0; y < gh; y++)
                        for (let x = 0; x < gw; x++) {
                            let r = 0, g2 = 0, b2 = 0, w2 = 0;
                            for (let k = -R; k <= R; k++) {
                                const j = Math.min(gh - 1, Math.max(0, y + k)) * gw + x;
                                r += T[j * 3];
                                g2 += T[j * 3 + 1];
                                b2 += T[j * 3 + 2];
                                w2 += T1[j];
                            }
                            const i = y * gw + x;
                            S3[i * 3] = r;
                            S3[i * 3 + 1] = g2;
                            S3[i * 3 + 2] = b2;
                            S1[i] = w2;
                        }
                };
                pass(A, Wt);
                pass(A, Wt);
                for (let i = 0; i < N0; i++)
                    if (Wt[i] > 1e-3) {
                        arr[i * 3] = A[i * 3] / Wt[i];
                        arr[i * 3 + 1] = A[i * 3 + 1] / Wt[i];
                        arr[i * 3 + 2] = A[i * 3 + 2] / Wt[i];
                    }
            }
            const t = { arr, gw, gh };
            if (name === 'dejure' && Cv.dejureF && gw === W)
                t.lab = Cv.dejureF; // 法理：按头衔取清晰边缘
            else if (name === 'dejureRoot' && Cv.dejureRootF && gw === W)
                t.lab = Cv.dejureRootF;
            else if (FULL[name] && Cv.countryF && gw === W) { // 标签：省份图按省，其余按国；无国家的陆地区分名义宣称与荒野
                const M = political().MF, toLab = name === 'province' ? (m => m) : topicOf;
                t.lab = name === 'province' ? M : Int32Array.from(M, topicOf);
                t.map = toLab;
            }
            tables.set(name, t);
            return t;
        }
        // 政区标签（全分辨率）：1000000+省 / 2000000+无省的国家 / -1 名义宣称的无主地 / -3 荒野 / -4 冰盖 / -2 水
        const topicOf = m => m >= 2000000 ? m - 2000000 : m >= 1000000 ? provCountry[m - 1000000] : m;
        // 政区界线：所有陆地标签之间的界线只算一次（edges.js，与历史时间线同一套算法），国界、省界、边疆线与政区填色都取自这里
        let POL = null;
        function political() {
            if (POL || !Cv.countryF)
                return POL;
            const M = new Int32Array(W * H), LV = Hy.lakeView || Hy.lakeSoft, NEED = -9;
            // 湖岸以显示用湖面（闭运算、平滑后的形状）为准：显示为湖面的格不属任何国家（国界不会伸进湖里），
            // 显示为陆地、而逐格湖泊掩膜算作湖面的格，取最近的陆上政区（湖湾尽头不会留下未填色的空白）
            const dispLake = f => LV && Hy.lake[f] ? LV[f] > 0.5 : !!(LV && LV[f] > 0.5 && P.elev[f] > 0);
            for (let f = 0; f < W * H; f++) {
                const k = Cv.countryF[f];
                if (k === -2) {
                    M[f] = Hy.lake[f] && P.elev[f] > 0 && LV && !(LV[f] > 0.5) ? NEED : -2;
                    continue;
                }
                if (k !== -4 && dispLake(f)) {
                    M[f] = -2;
                    continue;
                }
                if (k >= 0) {
                    const p = Cv.provinceF[f];
                    M[f] = p >= 0 ? 1000000 + p : 2000000 + k;
                }
                else if (k === -4)
                    M[f] = -4;
                else {
                    const vi = Math.min(vH - 1, ((f / W) | 0) >> 1) * vW + Math.min(vW - 1, (f % W) >> 1);
                    M[f] = Cv.nominal[vi] >= 0 ? -1 : -3;
                }
            }
            {
                const qq = [], nb4 = (f, fn) => { const y = (f / W) | 0, x = f - y * W; if (y > 0)
                    fn(f - W); if (y < H - 1)
                    fn(f + W); fn(y * W + (x + 1) % W); fn(y * W + (x - 1 + W) % W); };
                const ok = m => m !== -2 && m !== -4 && m !== NEED;
                for (let f = 0; f < W * H; f++)
                    if (M[f] === NEED) {
                        let lab = NEED;
                        nb4(f, j => { if (lab === NEED && ok(M[j]))
                            lab = M[j]; });
                        if (lab !== NEED)
                            qq.push(f, lab);
                    }
                for (let i = 0; i < qq.length; i += 2) {
                    const f = qq[i];
                    if (M[f] !== NEED)
                        continue;
                    M[f] = qq[i + 1];
                    nb4(f, j => { if (M[j] === NEED)
                        qq.push(j, M[f]); });
                }
                for (let f = 0; f < W * H; f++)
                    if (M[f] === NEED)
                        M[f] = -3;
            }
            // 填色用的标签：湖面格也带上最近的陆上政区（低缩放时小湖隐去、显示为陆地，也不会露出空白）；界线仍用 M
            const MF = Int32Array.from(M);
            {
                const qq = [];
                for (let f = 0; f < W * H; f++)
                    if (MF[f] === -2 && Hy.lake[f]) {
                        const y = (f / W) | 0, x = f - y * W;
                        for (const j of [y > 0 ? f - W : -1, y < H - 1 ? f + W : -1, y * W + (x + 1) % W, y * W + (x - 1 + W) % W])
                            if (j >= 0 && MF[j] !== -2 && MF[j] !== -4) {
                                qq.push(f, MF[j]);
                                break;
                            }
                    }
                for (let i = 0; i < qq.length; i += 2) {
                    const f = qq[i];
                    if (MF[f] !== -2)
                        continue;
                    MF[f] = qq[i + 1];
                    const y = (f / W) | 0, x = f - y * W;
                    for (const j of [y > 0 ? f - W : -1, y < H - 1 ? f + W : -1, y * W + (x + 1) % W, y * W + (x - 1 + W) % W])
                        if (j >= 0 && MF[j] === -2 && Hy.lake[j])
                            qq.push(j, MF[f]);
                }
            }
            const C = G.Edges.chains(M, W, H, (a, b) => a !== -2 && b !== -2);
            POL = { M, MF, C, I: G.Edges.index(C, W, H), topicOf };
            return POL;
        }
        const snowField = new Float32Array(W * H);
        for (let i = 0; i < W * H; i++)
            snowField[i] = Cl.snow[i] === 1 ? .08 + .14 * Math.max(0, Math.min(1, -Cl.Tann[i]/12)) :
                SNOW_AMT[Cl.snow[i]] || 0;
        const frostField = Float32Array.from(Cl.frost);
        function bl3(t, gx, gy) {
            const gw = t.gw, gh = t.gh, A = t.arr;
            const fx = gx / W * gw - 0.5, fy = Math.min(gh - 1.001, Math.max(0, gy / H * gh - 0.5));
            const x0 = Math.floor(fx), y0 = fy | 0, tx = fx - x0, ty = fy - y0;
            const xa = ((x0 % gw) + gw) % gw, xb = xa + 1 === gw ? 0 : xa + 1, r0 = y0 * gw, r1 = (y0 + 1 < gh ? y0 + 1 : y0) * gw;
            const a = (r0 + xa) * 3, b = (r0 + xb) * 3, c = (r1 + xa) * 3, d = (r1 + xb) * 3;
            const w0 = (1 - tx) * (1 - ty), w1 = tx * (1 - ty), w2 = (1 - tx) * ty, w3 = tx * ty;
            acc[0] = A[a] * w0 + A[b] * w1 + A[c] * w2 + A[d] * w3;
            acc[1] = A[a + 1] * w0 + A[b + 1] * w1 + A[c + 1] * w2 + A[d + 1] * w3;
            acc[2] = A[a + 2] * w0 + A[b + 2] * w1 + A[c + 2] * w2 + A[d + 2] * w3;
            return acc;
        }
        // 国家 / 省份硬边填色：界线附近按最近一段政区界线（edges.js 的曲线）判断点在哪一侧——填色边界与矢量国界、省界是同一条线；
        // 查不到界线时（如只有海岸）退回 4×4 邻格按 B 样条权重取多数标签。同一标签内部（治理强度等）仍做平滑插值。
        const cIds = new Int32Array(16), cWt = new Float64Array(16), wx4 = new Float64Array(4), wy4 = new Float64Array(4);
        const bspW = (t, o4) => { const u = 1 - t; o4[0] = u * u * u / 6; o4[1] = (3 * t * t * t - 6 * t * t + 4) / 6; o4[2] = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6; o4[3] = t * t * t / 6; };
        let crispLab = -9; // 最近一次 crisp() 取到的标签（松散国家的软层要知道这一像素归谁）
        function crisp(t, gx, gy) {
            if (surveyed) {
                const at = Math.floor(gy) * W + ((Math.floor(gx) % W + W) % W);
                if (elev[at] <= 0 || Hy.lake[at]) {
                    const f = P.surveyedAnchor(gx,gy);
                    if (f >= 0) { crispLab=t.lab[f]; for(let j=0;j<3;j++) acc[j]=t.arr[3*f+j]; return acc; }
                }
            }
            const fx = gx - 0.5, fy = Math.min(H - 1.001, Math.max(0, gy - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), L = t.lab, A = t.arr;
            bspW(fx - x0, wx4);
            bspW(fy - y0, wy4);
            for (let j = 0; j < 4; j++) {
                const yy = Math.min(H - 1, Math.max(0, y0 - 1 + j));
                for (let k = 0; k < 4; k++) {
                    const n = j * 4 + k;
                    cIds[n] = yy * W + ((x0 - 1 + k) % W + W) % W;
                    cWt[n] = wy4[j] * wx4[k];
                }
            }
            // 快路径：16 格标签一致时跳过多数标签扫描（累加项与顺序和慢路径一致，结果相同）
            const l0 = L[cIds[0]];
            let uni = l0 !== -2;
            for (let n = 1; uni && n < 16; n++)
                if (L[cIds[n]] !== l0)
                    uni = false;
            let best, bw;
            if (uni) {
                best = l0;
                bw = 1;
            }
            else {
                best = -9;
                bw = -1;
                // 先看离这里最近的界线：点在线的哪一侧就取哪一侧的颜色（填色与界线是同一条曲线）
                const m = t.map && POL ? G.Edges.side(POL.I, gx, gy, 1) : undefined;
                if (m !== undefined) {
                    const lab = t.map ? t.map(m) : m;
                    for (let n = 0; n < 16; n++)
                        if (L[cIds[n]] === lab) {
                            best = lab;
                            bw = 1;
                            break;
                        }
                }
                if (best === -9)
                    for (let n = 0; n < 16; n++) {
                        const lab = L[cIds[n]];
                        if (lab === -2 || lab === best)
                            continue;
                        let sw = 0;
                        for (let m = 0; m < 16; m++)
                            if (L[cIds[m]] === lab)
                                sw += cWt[m];
                        if (sw > bw) {
                            bw = sw;
                            best = lab;
                        }
                    }
            }
            crispLab = best;
            if (best === -9) {
                acc[0] = WILD[0];
                acc[1] = WILD[1];
                acc[2] = WILD[2];
                return acc;
            }
            let sr = 0, sg = 0, sb = 0, sw = 0;
            for (let n = 0; n < 16; n++) {
                const f = cIds[n];
                if (L[f] !== best)
                    continue;
                const o = f * 3;
                sr += A[o] * cWt[n];
                sg += A[o + 1] * cWt[n];
                sb += A[o + 2] * cWt[n];
                sw += cWt[n];
            }
            acc[0] = sr / sw;
            acc[1] = sg / sw;
            acc[2] = sb / sw;
            return acc;
        }
        // 在 (gx, gy) 处对“格 → 颜色”函数做双线性混合；gw/gh 为该数据网格尺寸
        function blend(gx, gy, gw, gh, colorAt) {
            const fx = gx / W * gw - 0.5, fy = Math.min(gh - 1.001, Math.max(0, gy / H * gh - 0.5));
            const x0 = Math.floor(fx), y0 = fy | 0, tx = fx - x0, ty = fy - y0;
            const xa = ((x0 % gw) + gw) % gw, xb = (xa + 1) % gw, ya = y0, yb = Math.min(gh - 1, y0 + 1);
            acc[0] = acc[1] = acc[2] = 0;
            colorAt(ya * gw + xa, tmpC);
            let w = (1 - tx) * (1 - ty);
            acc[0] += tmpC[0] * w;
            acc[1] += tmpC[1] * w;
            acc[2] += tmpC[2] * w;
            colorAt(ya * gw + xb, tmpC);
            w = tx * (1 - ty);
            acc[0] += tmpC[0] * w;
            acc[1] += tmpC[1] * w;
            acc[2] += tmpC[2] * w;
            colorAt(yb * gw + xa, tmpC);
            w = (1 - tx) * ty;
            acc[0] += tmpC[0] * w;
            acc[1] += tmpC[1] * w;
            acc[2] += tmpC[2] * w;
            colorAt(yb * gw + xb, tmpC);
            w = tx * ty;
            acc[0] += tmpC[0] * w;
            acc[1] += tmpC[1] * w;
            acc[2] += tmpC[2] * w;
            return acc;
        }
        // 双线性采样：行不变量（y0/ty/r0/r1）按行预计算一次，逐像素只算经向插值
        // 人口专题：有人居住的格（陆地、非冰盖、密度 > 0）为 1；水面格沿用岸上邻格（湖岸、海岸由逐像素的水陆判断决定，不会在岸边留出一格一格的空白）
        let POP_OCC = null, POP_DEN = null;
        const popPrep = () => {
            if (POP_OCC)
                return;
            const N = vW * vH, A = new Float32Array(N), D = new Float32Array(N), S = Cv.populationDensitySmoothed;
            for (let i = 0; i < N; i++)
                if (S[i] > 0) {
                    A[i] = 1;
                    D[i] = S[i];
                }
            for (let it = 0; it < 2; it++) {
                const A2 = Float32Array.from(A), D2 = Float32Array.from(D);
                for (let i = 0; i < N; i++) {
                    if (Cv.land[i] || A[i] > 0)
                        continue;
                    const y = (i / vW) | 0, x = i - y * vW;
                    let n = 0, sa = 0, sd = 0;
                    for (let dy = -1; dy <= 1; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= vH)
                            continue;
                        for (let dx = -1; dx <= 1; dx++) {
                            const j = yy * vW + (x + dx + vW) % vW;
                            if (A[j] > 0) {
                                n++;
                                sa += A[j];
                                sd += D[j];
                            }
                        }
                    }
                    if (n) {
                        A2[i] = sa / n;
                        D2[i] = sd / n;
                    }
                }
                A.set(A2);
                D.set(D2);
            }
            for (let i = 0; i < N; i++)
                D[i] *= A[i];
            POP_OCC = A;
            POP_DEN = D;
        };
        function samplePopulation(gx, row, out) {
            popPrep();
            const occupation = bilinR(POP_OCC, gx, row, vW);
            out[0] = occupation > 0 ? bilinR(POP_DEN, gx, row, vW) / occupation : 0;
            out[1] = occupation;
            return out;
        }
        const rowP = (gy, gw, gh) => sampleRow(gy, H, gw, gh);
        const bilinR = (A, gx, rp, gw) => sampleGrid(A, gx, W, rp, gw);
        const plateAt = (i, o) => { const k = P.plate[i]; if (k < 0 || !P.plates.length) {
            o[0] = 216;
            o[1] = 221;
            o[2] = 217;
            return;
        } o[0] = pal.plate[k * 3]; o[1] = pal.plate[k * 3 + 1]; o[2] = pal.plate[k * 3 + 2]; };
        const snowAt = (i, o) => { o[0] = SNOW_AMT[Cl.snow[i]] || 0; o[1] = o[2] = 0; };
        let FORF = null;
        const forestField = () => {
            if (FORF)
                return FORF;
            const N = W * H, A = new Float32Array(N), FB = { 2: 1, 4: 1, 5: 1, 10: 1, 11: 1 };
            for (let i = 0; i < N; i++)
                if (elev[i] > 0 && FB[Cl.biome[i]])
                    A[i] = Math.max(0, Math.min(1, (Cl.veg[i] / 255 - 0.3) / 0.3));
            let B = A;
            for (let it = 0; it < 2; it++) {
                const T = new Float32Array(N), O = new Float32Array(N);
                for (let y = 0; y < H; y++)
                    for (let x = 0; x < W; x++) {
                        let v = 0;
                        for (let d = -1; d <= 1; d++)
                            v += B[y * W + ((x + d) % W + W) % W];
                        T[y * W + x] = v / 3;
                    }
                for (let y = 0; y < H; y++)
                    for (let x = 0; x < W; x++) {
                        let v = 0;
                        for (let d = -1; d <= 1; d++)
                            v += T[Math.min(H - 1, Math.max(0, y + d)) * W + x];
                        O[y * W + x] = v / 3;
                    }
                B = O;
            }
            return (FORF = B);
        };
        const lakeMasks = {};
        // 海色用平滑后的水深：陆架浅色带渐变展开，不再沿格子走出锯齿
        const depthSoft = (() => {
            const depth = seaDepthSampler((x, y) => elev[y * W + x], W, H), field = new Float32Array(W * H);
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++)
                    field[y * W + x] = depth(x, y);
            return field;
        })();
        // 海面测绘十字标：按世界像素坐标分格（随地图平移、跨瓦片连续），每格至多一个，大小与浓淡随机；近岸淡出，只落在外海
        // 外海用更平滑的水深：只在陆架之外与原水深混合，消掉外海一块块的斑驳，近岸细节保持不动
        let depthOpenC = null;
        const depthOpen = () => depthOpenC || (depthOpenC = blurOpenDepth(depthSoft, W, H));
        // 岸边柔光：陆地掩膜做三遍盒式模糊（≈ 高斯，东西向首尾相接），半径随网格等比，任何分辨率下光晕宽度一致
        let glowC = null;
        const glowField = () => {
            if (glowC)
                return glowC;
            const R = Math.max(2, Math.round(W / 1088 * 5)), a = new Float32Array(W * H), b = new Float32Array(W * H), n = 2 * R + 1;
            for (let i = 0; i < W * H; i++)
                a[i] = elev[i] > 0 ? 1 : 0;
            for (let pass = 0; pass < 3; pass++) {
                for (let y = 0; y < H; y++) {
                    const r = y * W;
                    let acc = 0;
                    for (let k = -R; k <= R; k++)
                        acc += a[r + ((k % W) + W) % W];
                    for (let x = 0; x < W; x++) {
                        b[r + x] = acc / n;
                        acc += a[r + (x + R + 1) % W] - a[r + ((x - R) % W + W) % W];
                    }
                }
                for (let x = 0; x < W; x++) {
                    let acc = 0;
                    for (let k = -R; k <= R; k++)
                        acc += b[Math.min(H - 1, Math.max(0, k)) * W + x];
                    for (let y = 0; y < H; y++) {
                        a[y * W + x] = acc / n;
                        acc += b[Math.min(H - 1, y + R + 1) * W + x] - b[Math.max(0, y - R) * W + x];
                    }
                }
            }
            return (glowC = a);
        };
        function crossAt(X, Y, depth) {
            if (!(depth < -150))
                return 0;
            const C = 30, cx = Math.floor(X / C), cy = Math.floor(Y / C);
            let h = Math.imul(cx, 0x27d4eb2d) ^ Math.imul(cy + 7919, 0x165667b1);
            h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
            h ^= h >>> 13;
            h = Math.imul(h, 0xc2b2ae35);
            h ^= h >>> 16;
            h >>>= 0;
            if ((h & 255) > 105)
                return 0;
            const sz = (h >>> 8) & 15, arm = sz < 9 ? 2 : sz < 14 ? 3 : 5;
            const ox = 6 + ((h >>> 12) % (C - 12)), oy = 6 + ((h >>> 20) % (C - 12)), dx = X - cx * C - ox, dy = Y - cy * C - oy;
            if (!((dy === 0 && dx >= -arm && dx <= arm) || (dx === 0 && dy >= -arm && dy <= arm)))
                return 0;
            const fade = Math.min(1, (-depth - 150) / 700), base = 0.55 + ((h >>> 26) & 7) / 7 * 0.4;
            return base * fade * (arm === 5 ? 1 : 0.9);
        }
        function stylePost(ST, r, g, b, land, X, Y) {
            const p = ST.post;
            if (!p)
                return;
            if (p === 'paper') {
                const n = n2(X * 0.9, Y * 0.9) * 0.5 + n2(X * 0.13, Y * 0.13) * 0.5, L = (r + g + b) / 3;
                r = r * 0.6 + (L * 1.05 + 18) * 0.4;
                g = g * 0.6 + (L * 0.95 + 8) * 0.4;
                b = b * 0.6 + (L * 0.75) * 0.4;
                const k = 1 + n * 0.05;
                acc[0] = r * k;
                acc[1] = g * k;
                acc[2] = b * k;
                return true;
            }
            if (p === 'ink') {
                const L = 0.3 * r + 0.59 * g + 0.11 * b, n = n2(X * 0.6, Y * 0.6) * 0.03;
                const v = L * (1 + n);
                acc[0] = v * 1.01 + 2;
                acc[1] = v;
                acc[2] = v * 0.96;
                return true;
            }
            if (p === 'blueprint') {
                const L = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
                acc[0] = 18 + 70 * L;
                acc[1] = 52 + 110 * L;
                acc[2] = 98 + 140 * L;
                return true;
            }
            if (p === 'night') {
                acc[0] = r * 0.45 + 8;
                acc[1] = g * 0.45 + 14;
                acc[2] = b * 0.5 + 24;
                return true;
            }
            return false;
        }
        const LAKE_VIEW = Hy.lakeView || Hy.lakeSoft; // 显示用湖面（湖岸闭运算后的形状）
        // 缩小时隐藏小湖：湖格压到 0.3；湖岸补进的显示格（非湖格却显示为水）只在旁边还有可见湖格时保留
        function visibleLake(i, minimum, lake, size, view) {
            if (lake[i])
                return size?.[i] < minimum ? .3 : view[i];
            if (view[i] < .5)
                return view[i];
            const x = i % W, y = Math.floor(i / W);
            for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const k = yy * W + (x + dx + W) % W;
                    if (lake[k] && !(size?.[k] < minimum))
                        return view[i];
                }
            return .3;
        }
        function hideLakes(minimum) {
            return Float32Array.from(LAKE_VIEW, (_, i) => visibleLake(i, minimum, Hy.lake, Hy.lakeSize, LAKE_VIEW));
        }
        // 低地细节（新规则）：旧做法按“高出水面 / (2.2×振幅)”线性压低细节，海边、湖边 0–35 m 的低地几乎没有起伏，
        // 等高线只能平行于岸线绕成一圈圈光滑的斜边（岸线什么形状，近岸等高线就什么形状）。改为按比例起伏：h·exp(0.8·d/E0)——
        // 永不越过水面、岸线处仍归零，低地也有与高处同样丰富的细节；高出 E0 后平滑过渡回加性起伏。
        function lowDetail(h, d, E0) {
            if (h <= 0)
                return h;
            const mul = h * Math.exp(Math.max(-2, Math.min(2, 0.8 * d / E0)));
            if (h <= E0)
                return mul;
            const add = h + d;
            if (h >= 2 * E0)
                return add;
            const u = (h - E0) / E0, t = u * u * (3 - 2 * u);
            return mul + (add - mul) * t;
        }
        // 1.4.6 显示湖岸：相对湖面高度场（与海岸同一套连续地表），湖岸 = 湖面高度的等高线
        const terrainChannels = faithful ? null : G.Hydro.riverTerrain(Hy);
        const valleys = faithful ? null : valleyKit(P, marineElev, (gx, gy) => baseElevAt(gx, gy), terrainChannels);
        const LREL = Hy.lakeRel || null, LLV = Hy.lakeLv || null, LNR = Hy.lakeNear || null, lakeRels = {};
        G.Noise.setLakeNear(LREL, LNR);
        // 填平洼地遮罩：推演填平的成块平地（海边 0–2.5 m 的洼地、湖边填到湖面或溢口高度的平台）及其外一圈。
        // 这些平地四周是山，按格网画出来边缘笔直、成方框；显示时让边缘随扭曲场轻度弯曲。离河道一格内不弯，河线始终落在自己的河谷里
        if (!faithful) {
            const FM = new Float32Array(W * H), lake = Hy.lake;
            for (let y = 1; y < H - 1; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x, z = elevD[i];
                    if (!(z > 0) || lake?.[i])
                        continue;
                    let seed = z <= 2.5;
                    if (!seed && z > elev[i] + 0.5) {
                        const l = y * W + (x ? x - 1 : W - 1), r = y * W + (x + 1 === W ? 0 : x + 1);
                        for (const j of [l, r, i - W, i + W])
                            if (Math.abs(elevD[j] - z) < 0.01 && !lake?.[j]) {
                                seed = true;
                                break;
                            }
                    }
                    if (!seed)
                        continue;
                    for (let dy = -1; dy <= 1; dy++)
                        for (let dx = -1; dx <= 1; dx++)
                            FM[(y + dy) * W + ((x + dx) % W + W) % W] = 1;
                }
            const RV = terrainChannels.rivers;
            if (RV && RV.pts && RV.offs) {
                const { pts, offs } = RV, nR = offs.length - 1;
                for (let r = 0; r < nR; r++)
                    for (let k = offs[r]; k < offs[r + 1]; k++) {
                        const kx = Math.floor(pts[k * 7]), ky = Math.floor(pts[k * 7 + 1]);
                        for (let dy = -1; dy <= 1; dy++) {
                            const yy = ky + dy;
                            if (yy < 0 || yy >= H)
                                continue;
                            for (let dx = -1; dx <= 1; dx++)
                                FM[yy * W + (((kx + dx) % W) + W) % W] = 0;
                        }
                    }
            }
            G.Noise.setFlatMask(marineElev, FM);
        }
        function hideRel(m) { const A = Float32Array.from(LREL), L = Hy.lake, S = Hy.lakeSize; G.Noise.setLakeNear(A, LNR); for (let i = 0; i < A.length; i++)
            if (L[i] && S[i] < m)
                A[i] = 300; if (authoredLakes)
            G.Hydro.bindLakeGeometry(A); return A; }
        // 湖深场：湖内到湖岸的距离（格），约 3 格饱和、按湖面积封顶，再平滑——大湖湖心最深，小湖只到浅色；只有带湖深色带的风格才算
        let lakeDepthMap;
        const lakeDFget = () => lakeDepthMap || (lakeDepthMap = lakeDepth(Hy.lake, Hy.lakeSize, W, H));
        function patchLakeDepth(target, lakes, sizes, left, top, width, height) {
            // Lake colour saturates at a distance of three cells. One more ring is used to smooth it.
            top = Math.max(0, top);
            width = Math.min(W, width);
            height = Math.min(height, H - top);
            if (width <= 0 || height <= 0)
                return;
            const x0 = left - 5, y0 = Math.max(0, top - 5), cw = Math.min(W, width + 10), ch = Math.min(H, top + height + 5) - y0;
            const lake = new Uint8Array(cw * ch), size = sizes && new Uint16Array(cw * ch);
            for (let j = 0; j < ch; j++)
                for (let i = 0; i < cw; i++) {
                    const k = (y0 + j) * W + ((x0 + i) % W + W) % W;
                    lake[j * cw + i] = lakes[k];
                    if (size)
                        size[j * cw + i] = sizes[k];
                }
            const depth = lakeDepth(lake, size, cw, ch);
            for (let j = 0; j < height; j++)
                for (let i = 0; i < width; i++) {
                    target[(top + j) * W + ((left + i) % W + W) % W] = depth[(top + j - y0) * cw + (i + 5) % cw];
                }
        }
        const drawnSampler = (raw, wet, outline) => G.Noise.drawnShoreSampler(W, H, (x, y) => { const i = y * W + x; return outline?.[i] && wet[i] ? -1 : raw[i]; }, (x, y) => wet[y * W + x]);
        const baseDrawnShore = liftedBeds || P.outlineLakes && Hy.lakeRel ? drawnSampler(elev, Hy.lake, P.outlineLakes) : null;
        const lakeOut = [100, 0, 0, 1, 0]; // 末项为 1 时使用手绘水陆格心重建的连续岸坡。 [湖岸值（≤0 为湖面，量级同 coastSurface）, 该点湖面高度, 是否在湖边, 湖边收口的淡出权重（离湖 2–4 格由 1 渐变到 0）]
        function lakePlane(LR, xi, xj, r0, r1, tx, ty) {
            const a = LR[r0 + xi] * (1 - tx) + LR[r0 + xj] * tx;
            const b = LR[r1 + xi] * (1 - tx) + LR[r1 + xj] * tx;
            return 100 * Math.tanh((a * (1 - ty) + b * ty) / 25);
        }
        function lakeAt(LR, gx, gy, full, near = LNR, level = LLV, raw = authoredLakes ? elev : null, wet = Hy.lake, shore = baseDrawnShore, outline = P.outlineLakes) {
            lakeOut[0] = 100;
            lakeOut[1] = 0;
            lakeOut[2] = 0;
            lakeOut[3] = 0;
            lakeOut[4] = 0;
            if (!LR)
                return lakeOut;
            const sy = Math.min(H - 1.001, Math.max(0, gy - 0.5)), yi = sy | 0, ty = sy - yi, r0 = yi * W, r1 = Math.min(H - 1, yi + 1) * W;
            let sx = gx - 0.5;
            sx = ((sx % W) + W) % W;
            const xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1;
            const na = near[r0 + xi], nb = near[r0 + xj], nc = near[r1 + xi], nd = near[r1 + xj];
            if (na > 4 && nb > 4 && nc > 4 && nd > 4) { // 离湖 4 格以外：湖岸收口（作用约 2.2 格）早已为零；湖面场取双线性（连续，不在此处描出假湖岸线）
                lakeOut[0] = lakePlane(LR, xi, xj, r0, r1, tx, ty);
                return lakeOut;
            }
            const dn = (Math.min(na, 6) * (1 - tx) + Math.min(nb, 6) * tx) * (1 - ty) + (Math.min(nc, 6) * (1 - tx) + Math.min(nd, 6) * tx) * ty;
            lakeOut[3] = Math.max(0, Math.min(1, (4 - dn) / 2));
            lakeOut[1] = (level[r0 + xi] * (1 - tx) + level[r0 + xj] * tx) * (1 - ty) + (level[r1 + xi] * (1 - tx) + level[r1 + xj] * tx) * ty;
            if (raw && shore) {
                const a = r0 + xi, b = r0 + xj, c = r1 + xi, d = r1 + xj;
                const za = outline?.[a] && wet[a] ? -1 : raw[a], zb = outline?.[b] && wet[b] ? -1 : raw[b], zc = outline?.[c] && wet[c] ? -1 : raw[c], zd = outline?.[d] && wet[d] ? -1 : raw[d];
                const signed = za <= 0 && wet[a] || zb <= 0 && wet[b] || zc <= 0 && wet[c] || zd <= 0 && wet[d];
                const dry = !wet[a] && !wet[b] && !wet[c] && !wet[d] && Math.min(raw[a], raw[b], raw[c], raw[d]) > 0;
                if (dry || signed && drawnLakeAt(za, zb, zc, zd, wet[a], wet[b], wet[c], wet[d], tx, ty)) {
                    const distance = shore(xi, yi, tx, ty);
                    if (!dry || shore.nearLake) {
                        lakeOut[0] = 100 * distance;
                        lakeOut[2] = 1;
                        lakeOut[4] = 1;
                        return lakeOut;
                    }
                }
                if (signed && !(za > 0 && wet[a] || zb > 0 && wet[b] || zc > 0 && wet[c] || zd > 0 && wet[d])) {
                    return lakeOut; // The local wet corners belong predominantly to the adjoining sea.
                }
            }
            lakeOut[0] = pinLake(full ? G.Noise.coastSurface(LR, W, H, gx, gy, true) : lakePlane(LR, xi, xj, r0, r1, tx, ty), gx, gy, near);
            lakeOut[2] = 1;
            return lakeOut;
        }
        // 湖畔城市：城址按推演湖岸选定，显示湖岸弯曲后可能盖过城址——城址周围约 0.35 格保留为陆地（湖岸在城下鼓出一个小岬）
        const PIN_R = 0.35, pins = new Map(), pinKey = (x, y) => y * 65536 + x;
        if (LREL && Cv.cities)
            for (const c of Cv.cities) {
                const cx = Math.floor(c.x), cy = Math.floor(c.y);
                if (cy < 0 || cy >= H)
                    continue;
                const i = cy * W + ((cx % W) + W) % W;
                if (LNR[i] > 3)
                    continue;
                for (let dy = -1; dy <= 1; dy++)
                    for (let dx = -1; dx <= 1; dx++) {
                        const k = pinKey(((cx + dx) % W + W) % W, cy + dy);
                        (pins.get(k) || pins.set(k, []).get(k)).push(c.x, c.y);
                    }
            }
        function pinLake(v, gx, gy, near) {
            if (!pins.size)
                return v;
            const L = pins.get(pinKey(((Math.floor(gx) % W) + W) % W, Math.floor(gy)));
            if (!L)
                return v;
            for (let k = 0; k < L.length; k += 2) {
                if (near[Math.floor(L[k + 1]) * W + ((Math.floor(L[k]) % W) + W) % W] > 3)
                    continue;
                let dx = gx - L[k];
                dx -= Math.round(dx / W) * W;
                const d2 = (dx * dx + (gy - L[k + 1]) * (gy - L[k + 1])) / (PIN_R * PIN_R);
                if (d2 < 1 && v < 28) {
                    const w = (1 - d2) * (1 - d2);
                    v += (28 - v) * w;
                }
            }
            return v;
        } // 平滑抬到岸上，边缘连续
        const oceanCell = (gx, gy, physical = elev, lakes = Hy.lake) => { const yy = Math.min(H - 1, Math.max(0, Math.floor(gy))), xx = ((Math.floor(gx) % W) + W) % W, f = yy * W + xx; return physical[f] <= 0 && !lakes[f]; };
        const inputLakeAt = (field, gx, gy) => field && G.Noise.terrainSurface(field, W, H, gx, gy) > 0;
        // 某一点的显示地表（与 render 细节模式同一套：三次插值、海岸收口、湖岸收口；不含缩放细节起伏）
        // 湖边托底的权重：高出“湖面 − 8 m”起平滑升到 1（湖面 − 0.5 m 处满托）。旧做法以湖面 − 0.5 m 为硬阈值——
        // 湖口流出的河谷正好在湖面上下，阈值线又沿填平平台的格网走，两侧差出数米，画成笔直的短线与方框
        const LAKE_BAND = 8;
        function lakeLiftW(e, Lp) { const u = (e - (Lp - LAKE_BAND)) / (LAKE_BAND - 0.5); return u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u); }
        // 湖港附近沿用城图的连续湖面。按格索引，只在港区采样，远岸保留世界地形的细节。
        const lakePorts = new Map();
        const cellY = Math.PI * world.cfg.radius / H;
        function setLakePorts(cities) {
            lakePorts.clear();
            for (const c of cities) {
                if (c.type !== 'lake-port' || !(c.pop > 0)) continue;
                const cellX = 2*Math.PI*world.cfg.radius/W * Math.max(.05, Math.sin(Math.PI*c.y/H));
                const port = {x:c.x, y:c.y, cellX};
                for(let j=Math.floor(c.y-30/cellY); j<=c.y+30/cellY; j++)
                    for(let i=Math.floor(c.x-30/cellX); i<=c.x+30/cellX; i++) {
                        const k=j*W+(i%W+W)%W;
                        if(!lakePorts.has(k)) lakePorts.set(k,[]);
                        lakePorts.get(k).push(port);
                    }
            }
        }
        function portBank(gx,gy,level) {
            const ports=lakePorts.get(Math.floor(gy)*W+(Math.floor(gx)%W+W)%W);
            if(!ports)return level;
            let distance2=900;
            for(const p of ports) {
                const dx=gx-p.x;
                distance2=Math.min(distance2,((dx-Math.round(dx/W)*W)*p.cellX)**2+((gy-p.y)*cellY)**2);
            }
            if(distance2>=900)return level;
            const bank=(.45-G.Noise.surface(LAKE_VIEW,W,H,gx,gy))*200;
            const t=Math.max(0,(Math.sqrt(distance2)-12)/18);
            return bank+(level-bank)*t*t*(3-2*t);
        }
        function baseElevAt(gx, gy) {
            const wq = G.Noise.elevPos(marineElev, W, H, gx, gy);
            let e = wq ? G.Noise.surfaceRaw(elevD, W, H, wq[0], wq[1]) : G.Noise.surfaceRaw(elevD, W, H, gx, gy), cv = G.Noise.coastSurface(marineElev, W, H, gx, gy, true);
            let lkv = 100, Lp = 0, nearLk = false, lkw = 0, signedShore = false;
            if (LREL && !(inputLakes && inputLakeAt(inputLakes, gx, gy))) {
                const q = lakeAt(LREL, gx, gy, true);
                lkv = q[0];
                Lp = q[1];
                nearLk = q[2] === 1;
                lkw = q[3];
                signedShore = q[4] === 1;
                if (nearLk && lkv <= 0 && cv <= 0 && (q[4] || !oceanCell(gx, gy)))
                    cv = 0.5;
            }
            e = G.Noise.coastElev(e, cv, marineElev, W, H, gx, gy);
            const aboveL = nearLk && cv > 0 && e > Lp - 0.5, lkFloor = Lp + 0.5 - (1 - lkw) * 60, aw = nearLk && cv > 0 ? lakeLiftW(e, Lp) : 0;
            if (signedShore && cv > 0)
                e = G.Noise.drawnBankHeight(e, Lp, lkv / 100);
            else {
                if (aboveL)
                    e = Lp + G.Noise.coastLimit(e - Lp, lkv, LREL, W, H, gx, gy);
                if (aw > 0 && lkv > 0 && e < lkFloor)
                    e += (lkFloor - e) * aw;
            }
            return e;
        }
        let firstFrameTerrain;
        function render(req, edit) {
            return G.Noise.withCoastContext(coastCtx, () => renderBody(req, edit));
        }
        function renderBody(req, edit) {
            G.Noise.setCoastVersion(coastV);
            const elev = edit?.physical || P.elev, elevD = edit?.display || Hy.dispElev || P.elev;
            const marine = edit?.marine || (edit ? elev : marineElev);
            const depthSoft = edit?.sea || baseDepth, water = edit?.water;
            const outline = water?.outlineLakes || P.outlineLakes;
            const drawnShore = edit ? drawnSampler(elev, water?.lake || Hy.lake, outline) : baseDrawnShore;
            const wetF = water?.wetSoft || Hy.wetSoft, deltaF = water?.deltaSoft || Hy.deltaSoft;
            const inputLakeField = water?.inputLakes || inputLakes;
            const pad = req.pad || 0, s = req.s, w = req.w + 2 * pad, h = req.h + 2 * pad, x0 = req.x0 - pad * s, y0 = req.y0 - pad * s;
            const { topic, season = 0, aux = {}, transparentWater } = req;
            const transparentSea = transparentWater?.sea === true, transparentLakes = transparentWater?.lakes === true;
            const magic = topic === 'magic' && world.M;
            const realms = world.M?.surface && !edit && !aux.gray &&
                (topic === 'compo' || topic === 'terrain') && world.M;
            const paintRealm = realms && realmPainter(world,topic), tint = [0,0,0];
            const forest=realms && aux.landform!==false && P.ancient?.tree && forestSurface(P.ancient.tree,topic);
            const wind = magic && magicSampler(P, magic, aux.magicMode, x0, s, w);
            const manaColor = wind && wind.paint;
            const flowField = topic === 'smonsoon' ? K.monsoon[season] : topic === 'scurrent' ? K.coastalAnomaly : null;
            const seasonal = !!flowField || topic === 'stemp' || topic === 'sprecip';
            const seasonLake = water?.lake || Hy.lake, seasonLakeSurface = water?.lakeLv || Hy.lakeLv || elevD;
            let openDepthField = edit?.open;
            const currentOpenDepth = () => openDepthField || (openDepthField = depthOpen());
            const analytical = analyticalTopics.has(topic);
            const blendTopic = topic === 'compo' && aux.humA > 0.001 ? aux.hum : topic;
            const influence = blendTopic === 'culture' || blendTopic === 'language' || blendTopic === 'religion' || blendTopic === 'species';
            const classes = topic === 'koppen' ? Cl.koppen : topic === 'biome' ? Cl.biome :
              topic === 'soil' ? G.Soil.of(world).type : topic === 'basin' ? Hy.basinId : influence ? Cv[blendTopic + 'F'] : null;
            const classColors = topic === 'koppen' ? KC : topic === 'biome' ? BC : topic === 'soil' ? SC : pal[blendTopic];
            const colors = topic === 'soil' ? soilSampler(classes, SC, W, H, elev, seasonLake, n2, s) :
              classes ? classSampler(classes, classColors, W, H, elev, seasonLake, influence ? WILD : null) : null;
            const ST = analytical ? thematicStyle : STYLES[aux.style] || STYLES.default, CROSSD = ST.crossDeep ? hex(ST.crossDeep) : null, lakeDF = ST.lakeDepth ? (water?.depth || lakeDFget()) : null, CROSS = ST.cross ? hex(ST.cross) : null, LKR = ST.lakeDepth || null, COASTA = ST.coastA || 0.9, LEC = ST.lakeEdge ? hex(ST.lakeEdge) : [92, 140, 176], LEA = ST.lakeEdgeA || 0.75, CTA = ST.contourA ?? 1, GLOWC = ST.glow ? hex(ST.glow) : null, GLOWF = GLOWC ? glowField() : null, SHMIN = ST.shMin || 0.55, SHMAX = ST.shMax || 1.2, LINEK = Math.max(1, Math.min(6, +aux.lineK || 1)), LANDR = ST.land || RAMPS.land, SEAR = ST.sea || RAMPS.sea, LAKEC = ST.lake ? hex(ST.lake) : LAKE, COASTC = ST.coast ? hex(ST.coast) : COAST, SHK = ST.shade || 0.62, BG = ST.bg ? hex(ST.bg) : [236, 242, 245];
            // 综合地图：群系水彩表；人文叠图（不透明度 humA）把底图褶成暖灰并以正片叠底叠上人文颜色
            const compo = topic === 'compo', dprK = compo ? Math.max(1, Math.min(3, aux.dpr || 1)) : 1, bioT = compo ? table('compoBio') : null;
            let HL = null;
            const humEnabled = compo && HUM_OK[aux.hum] && aux.humA > 0.001;
            const humT = humEnabled && !colors ? table(aux.hum === 'dejure' && aux.djRoot && Cv.dejureRootF ? 'dejureRoot' : aux.hum) : null, humA = humEnabled ? Math.min(1, aux.humA) : 0, humCrisp = !!(humT && FULL[aux.hum] && Cv.countryF && humT.lab);
            if (humT && humCrisp) {
                HL = new Int32Array(w * h).fill(-9);
            }
            const detail = !req.preview && s < 0.9; // preview：跳过缩放细节（渐进瓦片的预览帧）
            const fastCoast = req.sharpOverview && s < 0.9 && !faithful ? G.Noise.coastProx(marine, W, H) : null;
            const octs = detail && !faithful ? Math.min(5, Math.ceil(Math.log2(1 / s)) + 1) : 0;
            // Consecutive topics share the same projection and physical shore. Retain only one screen of
            // fast terrain bands. The detailed pass and brush surfaces keep their original sampling.
            let terrainBand, bandKey;
            const firstFrame = !edit && req.sharpOverview && req.firstFrame;
            if (firstFrame) {
                const g = firstFrame, key = [g.x0, g.y0, g.s, g.w, g.h, pad, aux.lakes !== false].join('/');
                if (firstFrameTerrain?.key !== key) firstFrameTerrain = { key, bands: new Map(), bytes: 0 };
                bandKey = y0 + '/' + h;
                terrainBand = firstFrameTerrain.bands.get(bandKey);
            }
            const eb = terrainBand?.eb || new Float32Array(w * h), er = firstFrame ? eb : new Float32Array(w * h);
            const cs = terrainBand?.cs || new Float32Array(w * h), lb = terrainBand?.lb || new Float32Array(w * h);
            const physicalLakes = terrainBand?.physicalLakes || (inputLakeField && aux.lakes !== false ? new Uint8Array(w * h) : null);
            // 湖泊分级显示：全图只画大湖（≥ 40 格），区域级 ≥ 8 格，再放大全部
            const zr0 = W / (s * 1400), minLake = zr0 < 2.5 ? 40 : zr0 < 7 ? 8 : 0;
            const lakeVis = water?.view || (LREL ? LAKE_VIEW : minLake ? (lakeMasks[minLake] || (lakeMasks[minLake] = hideLakes(minLake))) : LAKE_VIEW);
            const LR = aux.lakes !== false ? water?.rel || (LREL && minLake ? (lakeRels[minLake] || (lakeRels[minLake] = hideRel(minLake))) : LREL) : null;
            if (LR && water?.rel && water.lakeNear)
                G.Noise.setLakeNear(LR, water.lakeNear);
            const gyA = new Float32Array(h);
            const LV = lakeVis; // 湖泊场在整趟渲染中不变，提出循环
            const lakeGrid = magic && !octs && !edit && !surveyed && !physicalLakes && !P.surveyedLake && LR && LNR;
            // 1) 高程（双线性 + 缩放细节）与湖泊连续场
            for (let py = 0; py < h; py++) {
                const gy = y0 + (py + 0.5) * s;
                gyA[py] = gy;
                if (terrainBand) continue;
                const sy = Math.min(H - 1.001, Math.max(0, gy - 0.5)), yi = sy | 0, ty = sy - yi, r0 = yi * W, r1 = Math.min(H - 1, yi + 1) * W;
                for (let px = 0; px < w; px++) {
                    const gx = x0 + (px + 0.5) * s;
                    const sx = wind ? wind.surfaceX[px] : (((gx - 0.5) % W) + W) % W;
                    const xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1;
                    let e, lv;
                    if (octs) {
                        const e2 = G.Noise.surfaceRaw2(elevD, LV, W, H, gx, gy);
                        e = e2[0];
                        lv = e2[1];
                        // 近岸陆地随显示岸线一起弯曲（地形 v2）：高程在岸线弯曲后的同一位置取样
                        const wq = faithful ? null : G.Noise.elevPos(marine, W, H, gx, gy);
                        if (wq)
                            e = G.Noise.surfaceRaw(elevD, W, H, wq[0], wq[1]);
                    }
                    else {
                        e = (elevD[r0 + xi] * (1 - tx) + elevD[r0 + xj] * tx) * (1 - ty) + (elevD[r1 + xi] * (1 - tx) + elevD[r1 + xj] * tx) * ty;
                        lv = LR ? 0 : (LV[r0 + xi] * (1 - tx) + LV[r0 + xj] * tx) * (1 - ty) + (LV[r1 + xi] * (1 - tx) + LV[r1 + xj] * tx) * ty;
                    }
                    if (P.surveyedRelief && !edit && s < 1.5) {
                        const blend = Math.min(1, 1.5 - s);
                        e += (P.surveyedRelief(gx, gy) - e) * blend;
                    }
                    const atShore = fastCoast && (Math.abs(fastCoast[r0 + xi]) < 1 || Math.abs(fastCoast[r0 + xj]) < 1
                      || Math.abs(fastCoast[r1 + xi]) < 1 || Math.abs(fastCoast[r1 + xj]) < 1);
                    let cv = surveyed || octs || atShore ? G.Noise.coastSurface(marine, W, H, gx, gy, true) : e; // 海陆判断
                    const o = py * w + px;
                    // 平面专题远离海湖时无需再定位湖岸、校正岸坡；仍保留原有的连续湖面场。
                    if (lakeGrid && !atShore && lakeGrid[r0 + xi] > 4 && lakeGrid[r0 + xj] > 4
                        && lakeGrid[r1 + xi] > 4 && lakeGrid[r1 + xj] > 4) {
                        cs[o] = er[o] = eb[o] = e;
                        const lkv = lakePlane(LR, xi, xj, r0, r1, tx, ty);
                        lb[o] = Math.max(0, Math.min(1, 0.5 - lkv / 200));
                        continue;
                    }
                    // 校准高度图的海拔零线直接给出水岸；有水文湖面的世界使用相对湖面。
                    const physicalLake = physicalLakes && (physicalLakes[o] = inputLakeAt(inputLakeField, gx, gy) ? 1 : 0);
                    let lkv = 100, Lp = 0, nearLk = false, lkw = 0, signedShore = false;
                    if (P.surveyedLake && !edit) {
                        lkv = -P.surveyedLake(gx, gy);
                        if (lkv < 0) cv = Math.max(.5, cv);
                    } else if (LR && !physicalLake) {
                        const q = lakeAt(LR, gx, gy, octs > 0 || !!fastCoast, water?.lakeNear, water?.lakeLv, edit || authoredLakes ? elev : null, water?.lake, drawnShore, outline);
                        lkv = q[0];
                        Lp = q[1];
                        nearLk = q[2] === 1;
                        lkw = q[3];
                        signedShore = q[4] === 1;
                        // 湖面优先：低平湖底（与海同生的湖底只高出海面一两米）在近海处会被海岸地表判成“海”，湖里冒出一块块浅色海水
                        if (nearLk && lkv <= 0 && cv <= 0 && (q[4] || !oceanCell(gx, gy, elev, water?.lake)))
                            cv = 0.5;
                    }
                    if (!minLake && !edit && !water && !physicalLake && lakePorts.size && aux.lakes !== false)
                        lkv = portBank(gx,gy,lkv);
                    cs[py * w + px] = cv;
                    if (octs)
                        e = G.Noise.coastElev(e, cv, marine, W, H, gx, gy); // 近岸高程收口：海岸线处归零、向内沿岸坡平滑回升（不再按海陆硬裁）
                    else if (cv > 0 && e <= 0)
                        e = 0.5;
                    else if (cv <= 0 && e > 0)
                        e = -0.5;
                    // 湖岸收口：与海岸同法——湖岸处恰为湖面高度、向外沿岸坡平滑回升，色带与等高线绕湖而行
                    // 湖岸 2 格内地表不低于湖面 + 0.5 m，2–4 格连续放开；低于湖面的陆地（出湖河谷）不抬升
                    const aboveL = nearLk && cv > 0 && e > Lp - 0.5, lkFloor = Lp + 0.5 - (1 - lkw) * 60, aw = nearLk && cv > 0 ? lakeLiftW(e, Lp) : 0;
                    if (signedShore && cv > 0)
                        e = G.Noise.drawnBankHeight(e, Lp, lkv / 100);
                    else {
                        if (aboveL && octs)
                            e = Lp + G.Noise.coastLimit(e - Lp, lkv, LR, W, H, gx, gy);
                        if (aw > 0 && lkv > 0 && e < lkFloor)
                            e += (lkFloor - e) * aw;
                    }
                    er[py * w + px] = e;
                    // Only land illumination reads the detailed buffer. Submerged neighbours
                    // contribute zero to its slope regardless of their fine noise.
                    if (octs && cv > 0 && aux.elev !== false) {
                        const amp = (e > 0 ? 16 + Math.min(200, e * 0.04) : Math.min(60, 16 + (-e) * 0.02)) * (e > 0 ? (aux.detail || 1) : 1);
                        const d = wrappedReliefNoise(gx, gy, octs, amp);
                        // 细节只改变起伏，不改变海陆：近岸按 |高程| 收敛，海岸线与河口始终落在同一连续地表上
                        if (LR) { // 新规则：陆上低地细节按比例起伏（不越过海面 / 湖面），湖边以湖面为基准，两者按离湖远近连续过渡
                            if (cv > 0 && e > 0) {
                                const E0 = amp * 2.2, e1 = lowDetail(e, d, E0);
                                const lw = lkw * aw; // 湖边细节以湖面为基准的比例：随托底权重连续过渡
                                e = lw > 0 ? e1 + (Lp + lowDetail(e - Lp, d, E0) - e1) * lw : e1;
                            }
                            else
                                e += d * Math.min(1, Math.abs(e) / (amp * 2.2));
                            if (cv > 0 ? e < 0.5 : e > -0.5)
                                e = cv > 0 ? 0.5 : -0.5;
                            if (aw > 0 && lkv > 0 && e < lkFloor)
                                e += (lkFloor - e) * aw;
                        }
                        else {
                            const nearL = aux.lakes !== false ? Math.min(1, Math.max(0, lv) * 3) : 0; // 湖边不加细节起伏：否则岸上会起伏出比湖面还低的小洼圈
                            e += d * Math.min(1, Math.abs(e) / (amp * 2.2)) * (1 - nearL);
                            if (cv > 0 ? e < 0.5 : e > -0.5)
                                e = cv > 0 ? 0.5 : -0.5;
                        }
                    }
                    if (octs && valleys && cs[o] > 0 && !edit && !physicalLake && !(nearLk && lkv <= 0) && valleys.near(gx, gy)) {
                        const k = valleys.apply(gx, gy, er[o], e);
                        er[o] = k[0];
                        e = k[1];
                    }
                    eb[o] = e;
                    lb[o] = P.surveyedLake && !edit ? Math.max(0,Math.min(1,.5-lkv/200)) : physicalLake ? 0 : LR ? Math.max(0, Math.min(1, 0.5 - lkv / 200)) : lv > 0.02 ? lv : 0;
                }
            }
            if (firstFrame && !terrainBand) {
                const bytes = eb.byteLength + cs.byteLength + lb.byteLength + (physicalLakes?.byteLength || 0);
                if (firstFrameTerrain.bytes + bytes <= req.terrainBudget) {
                    firstFrameTerrain.bands.set(bandKey, { eb, cs, lb, physicalLakes });
                    firstFrameTerrain.bytes += bytes;
                }
            }
            // 导出：直接交出同一张连续地表（缩放细节、海岸与湖岸收口都已算入）的高程与湖面，不设色
            // 海底取地图海色所用的同一张平滑水深（陆架渐变、外海去斑驳），不沿网格走出台阶
            if (req.field === 'height') {
                const height = new Float32Array(req.w * req.h), lake = new Uint8Array(req.w * req.h);
                for (let y = 0; y < req.h; y++) {
                    const gy = gyA[y + pad], rp = rowP(gy, W, H);
                    for (let x = 0; x < req.w; x++) {
                        const o = (y + pad) * w + x + pad, k = y * req.w + x, land = cs[o] > 0, inland = !!physicalLakes?.[o];
                        let e = eb[o];
                        if (!land && !inland && aux.depth !== false) {
                            const gx = (((x0 + (x + pad + 0.5) * s) % W) + W) % W;
                            e = Math.min(-1, bilinR(depthSoft, gx, rp, W));
                            if (ST.seaSmooth && e < -700) {
                                const o2 = Math.min(-1, bilinR(currentOpenDepth(), gx, rp, W)), t = Math.min(1, (-700 - e) / 1300);
                                e += (o2 - e) * t * 0.85;
                            }
                        }
                        height[k] = e;
                        lake[k] = aux.lakes !== false && (inland ? !land : land && lb[o] > 0.5) ? 1 : 0;
                    }
                }
                return { height, lake };
            }
            const out = new Uint8ClampedArray(w * h * 4), surface = req.surfaceMask ? new Uint8ClampedArray(w * h * 4) : null;
            const lx = -0.5, ly = -0.5, lz = 0.7071, Z = 12 * Math.pow(Math.min(1, Math.max(0.04, s)), 0.6) * (aux.relief || 1);
            const isHuman = { country: 1, province: 1, culture: 1, species: 1, language: 1, religion: 1, govern: 1, heritage: 1, poi: 1, system: 1, dejure: 1 }[topic];
            const zoomR = W / (s * 1400), lfOn = aux.landform !== false && zoomR >= 2.2 && topic !== 'plates' && topic !== 'compo' && !ST.political;
            const polT = ST.political && topic === 'terrain' && Cv.countryF ? table('atlas') : null; // 政区图：底图陆地改用国家粉彩
            // 原版地貌面状图式：8×8 短线纹（屏幕像素对齐，跨瓦片连续）
            // 霜冻点阵与宣称斜纹按屏幕绝对坐标取相位（+2·pad 与原整帧相位一致），条带、瓦片之间连续
            const dash = (X, Y, k) => { const u = ((X % 10) + 10) % 10, v = ((Y % 10) + 10) % 10; return k === 0 ? ((v === 2 && u >= 1 && u <= 3) || (v === 6 && u >= 5 && u <= 8) || (v === 3 && u >= 2 && u <= 3)) : ((v === 2 && u >= 1 && u <= 4) || (v === 6 && u >= 5 && u <= 8)); };
            const softOn = (topic === 'country' || topic === 'province') && Cv.countryF && !!softLayer() && !!political();
            const jit = FULL[topic] && Cv.countryF ? 0 : 0.35, catTopic = (isHuman || topic === 'plates') && !colors, catT = catTopic ? table(topic === 'dejure' && aux.djRoot && Cv.dejureRootF ? 'dejureRoot' : topic) : null;
            for (let py = 0; py < h; py++) {
                const gy = gyA[py], inMap = gy >= 0 && gy < H;
                if (colors && inMap) colors.setRow(gy);
                const latR = (90 - gy / H * 180) * Math.PI / 180, cl = Math.max(0.05, Math.cos(latR));
                const pxKmX = s * cellKm * cl, pxKmY = s * cellKm;
                const tide = magic ? magicTide(magic, gy / H, season) : 1;
                const Ys = Math.floor(gy / s), rpW = rowP(gy, W, H), rpC = rowP(gy, cW, cH), rpV = rowP(gy, vW, vH);
                for (let px = 0; px < w; px++) {
                    const o = py * w + px, oo = o * 4;
                    if (!inMap) {
                        out[oo] = BG[0];
                        out[oo + 1] = BG[1];
                        out[oo + 2] = BG[2];
                        out[oo + 3] = 255;
                        continue;
                    }
                    const gxr = x0 + (px + 0.5) * s;
                    const gx = wind ? wind.worldX[px] : ((gxr % W) + W) % W;
                    const e = er[o], land = cs[o] > 0;
                    const isLake = aux.lakes !== false && (physicalLakes?.[o] ? !land : land && lb[o] > 0.5);
                    const temp = seasonal && !isLake && (topic === 'stemp' || aux.snow)
                        ? seasonalTemperature(K.T0[season], gx, W, rpC, cW, elev, seasonLake, seasonLakeSurface, (gy | 0) * W + (gx | 0), rpW) : 0;
                    if (surface && land && !isLake) {
                        surface[oo] = surface[oo + 1] = surface[oo + 2] = 255;
                        surface[oo + 3] = 255;
                    }
                    // 轻微扰动采样位置，使分类过渡更有机
                    let jx = gx, jy = gy;
                    if (catTopic && jit) {
                        jx = gx + j2(gx * 0.21, gy * 0.21) * jit * (W / vW);
                        jy = gy + j2(gy * 0.21 + 50, gx * 0.21) * jit * (H / vH);
                    }
                    let r, g, b, whirlpool=false;
                    if (land && !isLake) {
                        if (polT) {
                            const c = crisp(polT, gx, gy);
                            r = c[0];
                            g = c[1];
                            b = c[2];
                        }
                        else if (compo) {
                            const c = bl3(bioT, gx + j2(gx * 0.21, gy * 0.21) * 0.7, gy + j2(gy * 0.21 + 50, gx * 0.21) * 0.7);
                            const vv = Math.min(1, bilinR(Cl.veg, gx, rpW, W) / 255 * 1.25), k = 0.62 + 0.38 * vv; // 植被越密，水彩越浓
                            r = CPAPER[0] + (c[0] - CPAPER[0]) * k;
                            g = CPAPER[1] + (c[1] - CPAPER[1]) * k;
                            b = CPAPER[2] + (c[2] - CPAPER[2]) * k;
                            if (e > CHYP[0][0]) {
                                let j = 1;
                                while (j < CHYP.length - 1 && e > CHYP[j][0])
                                    j++;
                                const lo = CHYP[j - 1], hi = CHYP[j], t = Math.max(0, Math.min(1, (e - lo[0]) / (hi[0] - lo[0]))), tt = t * t * (3 - 2 * t), A2 = 0.62;
                                const c0 = lo[1] || [r, g, b], c1 = hi[1], cr = c0[0] + (c1[0] - c0[0]) * tt, cg = c0[1] + (c1[1] - c0[1]) * tt, cb = c0[2] + (c1[2] - c0[2]) * tt, aa = j === 1 ? A2 * tt : A2;
                                r += (cr - r) * aa;
                                g += (cg - g) * aa;
                                b += (cb - b) * aa;
                            } // 分层设色：一眼看出哪里高
                            if (Cv.cultivated) {
                                const gain = bilinR(Cv.cultivated, gx, rpV, vW);
                                const cover = Math.min(.66, gain * 2.7);
                                r += (124 - r) * cover;
                                g += (157 - g) * cover;
                                b += (85 - b) * cover;
                            }
                            const mt = n2(gx * 0.03 + 17, gy * 0.03) * 0.55 + n2(gx * 0.11, gy * 0.11 + 9) * 0.3 + n2(gx * 0.4 + 3, gy * 0.4) * 0.15, mk = 1 + mt * 0.045;
                            r *= mk;
                            g *= mk;
                            b *= mk; // 水彩的浓淡不匀
                        }
                        else if (topic === 'terrain') {
                            if (aux.elev !== false) {
                                // 连续色带在相邻两档之间线性插值（不再按档截断）
                                const f = Math.max(0, Math.min(254.999, e / 6000 * 255)), k0 = f | 0, t = f - k0, k = k0 * 3;
                                r = LANDR.out[k] + (LANDR.out[k + 3] - LANDR.out[k]) * t;
                                g = LANDR.out[k + 1] + (LANDR.out[k + 4] - LANDR.out[k + 1]) * t;
                                b = LANDR.out[k + 2] + (LANDR.out[k + 5] - LANDR.out[k + 2]) * t;
                            }
                            else {
                                r = LANDFLAT[0];
                                g = LANDFLAT[1];
                                b = LANDFLAT[2];
                            }
                        }
                        else if (colors) {
                            const color = colors.sample(gx, acc);
                            r = color[0];
                            g = color[1];
                            b = color[2];
                        }
                        else if (topic === 'plates') {
                            const c = bl3(catT, jx, jy);
                            r = c[0];
                            g = c[1];
                            b = c[2];
                        }
                        else if (isHuman) {
                            const c = FULL[topic] && Cv.countryF ? crisp(catT, gx, gy) : bl3(catT, jx, jy);
                            r = c[0];
                            g = c[1];
                            b = c[2];
                            if (softOn) {
                                const lab = crispLab, k = lab >= 0 ? POL.topicOf(lab) : -9; // 松散国家与无主陆地：叠软层（由都城向外渐淡，与邻近部族之地晕开）
                                if ((k >= 0 && GRADK[k] && (topic === 'country' || lab >= 2000000)) || lab === -1 || lab === -3) {
                                    const a = softAt(gx, rpV);
                                    if (a > 0 || k >= 0) {
                                        const base = k >= 0 || lab === -1 ? TRIBAL : WILD;
                                        r = base[0] + (softC[0] - base[0]) * a;
                                        g = base[1] + (softC[1] - base[1]) * a;
                                        b = base[2] + (softC[2] - base[2]) * a;
                                    }
                                }
                            }
                            if (aux.nominal && (topic === 'country' || topic === 'govern' || topic === 'province')) {
                                const vi = Math.min(vH - 1, (jy / H * vH) | 0) * vW + (((jx / W * vW) | 0) + vW) % vW;
                                const nom = Cv.nominal[vi];
                                if (Cv.country[vi] < 0 && nom >= 0 && ((Math.floor(gxr / s) + Ys + 2 * pad) % 7 + 7) % 7 < 2) {
                                    r = r * 0.5 + pal.country[nom * 3] * 0.5;
                                    g = g * 0.5 + pal.country[nom * 3 + 1] * 0.5;
                                    b = b * 0.5 + pal.country[nom * 3 + 2] * 0.5;
                                }
                            }
                        }
                        else if (topic === 'agri' || topic === 'habit' || topic === 'pop' || topic === 'veg') {
                            let v;
                            const L = RAMPS[topic];
                            if (topic === 'veg')
                                v = bilinR(Cl.veg, gx, rpW, W) / 255;
                            else if (topic === 'pop') {
                                const local = samplePopulation(gx, rpV, acc);
                                const coverage = Math.max(0, Math.min(1, (local[1] - 0.15) / 0.7));
                                v = popPosition(local[0]) * coverage * coverage * (3 - 2 * coverage);
                            } else {
                                v = bilinR(topic === 'agri' ? Cv.agri : Cv.hab, gx, rpV, vW);
                            }
                            const color = rampColor(L, v, acc);
                            r = color[0];
                            g = color[1];
                            b = color[2];
                        }
                        else if (magic) {
                            const tint = manaColor(px, rpC, tide);
                            r = tint[0]; g = tint[1]; b = tint[2];
                        }
                        else if (seasonal) {
                            const v = flowField ? bilinR(flowField, gx, rpC, cW) : topic === 'sprecip' ? bilinR(K.Ps[season], gx, rpC, cW) : temp;
                            const L = RAMPS[topic];
                            const color = rampColor(L, v, acc);
                            r = color[0];
                            g = color[1];
                            b = color[2];
                        }
                        else {
                            r = LANDFLAT[0];
                            g = LANDFLAT[1];
                            b = LANDFLAT[2];
                        }
                        if (paintRealm) {
                            tint[0]=r; tint[1]=g; tint[2]=b;
                            if (paintRealm(gx,gy,rpW,true,tint,e)) [r,g,b]=tint;
                        }
                        if (forest) {
                            tint[0]=r; tint[1]=g; tint[2]=b;
                            if (forest(gx,gy,tint)) [r,g,b]=tint;
                        }
                        // 附庸不再画斜纹：同色系已能看出宗藩关系
                        if (aux.elev !== false) {
                            const xl = px > 0 ? eb[o - 1] : e, xr = px < w - 1 ? eb[o + 1] : e, yu = py > 0 ? eb[o - w] : e, yd = py < h - 1 ? eb[o + w] : e;
                            const dzx = (Math.max(0, xr) - Math.max(0, xl)) / (2 * pxKmX * 1000) * Z, dzy = (Math.max(0, yd) - Math.max(0, yu)) / (2 * pxKmY * 1000) * Z;
                            const nl = Math.sqrt(dzx * dzx + dzy * dzy + 1);
                            let sh = ((-dzx) * lx + (-dzy) * ly + lz) / nl / lz;
                            sh = 1 + (sh - 1) * (topic === 'terrain' ? SHK : compo ? 0.78 : 0.4 * SHK / 0.62);
                            if (sh < SHMIN)
                                sh = SHMIN;
                            if (sh > SHMAX)
                                sh = SHMAX;
                            if (compo) {
                                const w2 = sh < 1 ? 1 - sh : 0;
                                r *= sh;
                                g *= sh * (1 - w2 * 0.06);
                                b *= sh * (1 - w2 * 0.2);
                            } // 暖褐阴影：像墨里掺了赭石
                            else {
                                if (topic === 'terrain' && !polT && (edit || P.terrainImport?.editor || P.editedLakes))
                                    sh = reliefLight(sh, Math.max(r, g, b), e);
                                r *= sh;
                                g *= sh;
                                b *= sh;
                            }
                        }
                        // 地貌符号：湿地范围、三角洲平原（面状短线纹 + 极淡底色）
                        if (lfOn) {
                            const X = Math.floor(gxr / s), Y = Ys;
                            const wv = wetF ? bilinR(wetF, gx, rpW, W) : 0, dv = deltaF ? bilinR(deltaF, gx, rpW, W) : 0;
                            if (dv > 0.42) {
                                const a = Math.min(1, (dv - 0.42) * 6);
                                r += (222 - r) * 0.3 * a;
                                g += (210 - g) * 0.3 * a;
                                b += (160 - b) * 0.3 * a;
                                if (dash(X, Y, 1)) {
                                    const k = 0.62 * a;
                                    r += (154 - r) * k;
                                    g += (133 - g) * k;
                                    b += (86 - b) * k;
                                }
                            }
                            else if (wv > 0.42) {
                                const a = Math.min(1, (wv - 0.42) * 6);
                                r += (150 - r) * 0.1 * a;
                                g += (186 - g) * 0.1 * a;
                                b += (170 - b) * 0.1 * a;
                                if (dash(X, Y, 0)) {
                                    const k = 0.55 * a;
                                    r += (68 - r) * k;
                                    g += (125 - g) * k;
                                    b += (140 - b) * k;
                                }
                            }
                        }
                        if (aux.snow) {
                            let amt;
                            if (seasonal) {
                                amt = Math.max(bilinR(Cl.snow, gx, rpW, W) >= 1.5 ? 0.86 : 0, 0.34 * Math.min(1, Math.max(0, (-1 - temp) / 4)));
                            }
                            else
                                amt = bilinR(snowField, gx, rpW, W);
                            if (amt > 0.01) {
                                const glacial = realms && realms.surface.zone[(gy|0)*W+(gx|0)]===3;
                                const a = Math.min(0.9, amt)*(glacial ? 1-.82*bilinR(realms.surface.strength,gx,rpW,W)/255 : 1);
                                if (compo) {
                                    r += (246 - r) * a;
                                    g += (245 - g) * a;
                                    b += (240 - b) * a;
                                }
                                else {
                                    r += (250 - r) * a;
                                    g += (252 - g) * a;
                                    b += (253 - b) * a;
                                }
                            }
                        }
                        if (aux.frost) {
                            const fr = bilinR(frostField, gx, rpW, W);
                            if (fr > .05) {
                                const tint = Math.min(1,fr/2) * .27;
                                r += (111-r)*tint; g += (123-g)*tint; b += (155-b)*tint;
                            }
                        }
                        if (humEnabled) { // 人文叠图：不透明度越高，底图越褶成暖灰（山体明暗保留），人文颜色越浓；拉满即灰度底图上的人文图
                            const hc = colors ? colors.sample(gx, acc) : humCrisp ? crisp(humT, gx, gy) : bl3(humT, gx, gy);
                            if (HL)
                                HL[o] = humCrisp ? crispLab : -9;
                            const hcx = hc, hl = 0.3 * hcx[0] + 0.59 * hcx[1] + 0.11 * hcx[2], h0 = hcx[0] + (hl + 6 - hcx[0]) * 0.28, h1 = hcx[1] + (hl + 2 - hcx[1]) * 0.28, h2 = hcx[2] + (hl - 8 - hcx[2]) * 0.28; // 人文色收成旧地图集的淡彩
                            const L = 0.3 * r + 0.59 * g + 0.11 * b, gv = L * 0.86 + 30;
                            r += (gv + 4 - r) * humA;
                            g += (gv + 2 - g) * humA;
                            b += (gv - 4 - b) * humA;
                            r += (r * h0 / 226 - r) * humA;
                            g += (g * h1 / 226 - g) * humA;
                            b += (b * h2 / 226 - b) * humA;
                        }
                    }
                    else if (isLake) {
                        if (compo) {
                            r = CLAKE[0];
                            g = CLAKE[1];
                            b = CLAKE[2];
                        }
                        else if (LKR && lakeDF) {
                            const t = Math.max(0, Math.min(1, bilinR(lakeDF, gx, rpW, W))), k = Math.min(255, (t * 255) | 0) * 3;
                            r = LKR.out[k];
                            g = LKR.out[k + 1];
                            b = LKR.out[k + 2];
                        }
                        else {
                            r = LAKEC[0];
                            g = LAKEC[1];
                            b = LAKEC[2];
                        }
                    }
                    else {
                        if (seasonal) {
                            const v = flowField ? bilinR(flowField, gx, rpC, cW) : topic === 'sprecip' ? bilinR(K.Ps[season], gx, rpC, cW) : temp;
                            const L = RAMPS[topic];
                            const color = rampColor(L, v, acc);
                            r = color[0];
                            g = color[1];
                            b = color[2];
                            if (topic === 'smonsoon') {
                                // 海面保留浅灰蓝底，强季风处仍使用同一色标。
                                const tint = 0.82 / (1 + 2 * Math.abs(v));
                                r += (203 - r) * tint;
                                g += (219 - g) * tint;
                                b += (226 - b) * tint;
                            }
                        }
                        else if (magic) {
                            const tint = manaColor(px, rpC, tide);
                            const sea = 0.82 + Math.max(-0.24, e / 26000);
                            r = tint[0] * sea; g = tint[1] * sea; b = tint[2] * sea + 12;
                        }
                        else if (topic === 'plates') {
                            const c = bl3(catT, jx, jy);
                            r = c[0] * 0.75 + 42;
                            g = c[1] * 0.75 + 51;
                            b = c[2] * 0.75 + 57;
                        }
                        else if (compo) {
                            const ee = aux.depth !== false ? Math.min(-1, bilinR(currentOpenDepth(), gx, rpW, W) * 0.6 + bilinR(depthSoft, gx, rpW, W) * 0.4) : -200, k = Math.max(0, Math.min(255, ((ee + 7000) / 7000 * 255) | 0)) * 3;
                            r = COMPO.sea.out[k];
                            g = COMPO.sea.out[k + 1];
                            b = COMPO.sea.out[k + 2];
                            const mt = n2(gx * 0.03 + 5, gy * 0.03 + 11) * 0.7 + n2(gx * 0.12, gy * 0.12) * 0.3, mk = 1 + mt * 0.04;
                            r *= mk;
                            g *= mk;
                            b *= mk;
                        }
                        else if (aux.depth !== false) {
                            let ee = Math.min(-1, bilinR(depthSoft, gx, rpW, W));
                            if (ST.seaSmooth && ee < -700) {
                                const o2 = Math.min(-1, bilinR(currentOpenDepth(), gx, rpW, W)), t = Math.min(1, (-700 - ee) / 1300);
                                ee += (o2 - ee) * t * 0.85;
                            }
                            const banded = ST.post === 'bands', k = seaRampIndex(banded ? e : ee, banded);
                            r = SEAR.out[k];
                            g = SEAR.out[k + 1];
                            b = SEAR.out[k + 2];
                        }
                        else {
                            r = SEAFLAT[0];
                            g = SEAFLAT[1];
                            b = SEAFLAT[2];
                        }
                        if (paintRealm) {
                            tint[0]=r; tint[1]=g; tint[2]=b;
                            whirlpool=paintRealm(gx,gy,rpW,false,tint,e);
                            if (whirlpool) [r,g,b]=tint;
                        }
                        if (GLOWF) {
                            const gl = Math.min(1, 2 * bilinR(GLOWF, gx, rpW, W));
                            if (gl > 0.002) {
                                const a = gl * (0.75 + 0.25 * gl);
                                r += (GLOWC[0] - r) * a;
                                g += (GLOWC[1] - g) * a;
                                b += (GLOWC[2] - b) * a;
                            }
                        }
                        // （水下三角洲沉积前缘不在海面上画，避免像误画的地貌符号）
                        if (aux.snow) {
                            let amt;
                            if (seasonal) {
                                amt = 0.4 * Math.min(1, Math.max(0, (-1.5 - temp) / 3));
                            }
                            else
                                amt = bilinR(snowField, gx, rpW, W);
                            if (amt > 0.01) {
                                const a = Math.min(0.8, amt);
                                r += (244 - r) * a;
                                g += (249 - g) * a;
                                b += (252 - b) * a;
                            }
                        }
                    }
                    if (compo) {
                        const X = Math.floor(gxr / s), gn = n2(X * 0.9, Ys * 0.9) * 0.4 + n2(X * 0.012 + 7, Ys * 0.9) * 0.6, k = 1 + gn * 0.035;
                        r *= k;
                        g *= k;
                        b *= k;
                    } // 纸纹：细颗粒 + 横向纤维
                    else if (CROSS && !aux.gray && !land && !isLake && !whirlpool && topic !== 'plates') {
                        const dp = bilinR(depthSoft, gx, rpW, W), a = crossAt(Math.floor(gxr / s), Ys, dp);
                        if (a > 0) {
                            const C = CROSSD && dp > -2200 ? CROSSD : CROSS, k = C === CROSS ? a * 0.95 : a * 0.8;
                            r += (C[0] - r) * k;
                            g += (C[1] - g) * k;
                            b += (C[2] - b) * k;
                        }
                    }
                    if (ST.post && stylePost(ST, r, g, b, land, Math.floor(gxr / s), Ys)) {
                        r = acc[0];
                        g = acc[1];
                        b = acc[2];
                    }
                    if (aux.gray) {
                        // 历史图保留山脊与浅滩明暗，降低等高线和深海色带的对比。
                        const light = .3 * r + .59 * g + .11 * b;
                        const tint = land ? 156 + light * .36 : 141 + light * .28;
                        r = land ? tint + 5 : tint;
                        g = land ? tint + 3 : tint + 21;
                        b = land ? tint - 4 : tint + 34;
                    }
                    out[oo] = r;
                    out[oo + 1] = g;
                    out[oo + 2] = b;
                    out[oo + 3] = (transparentLakes && isLake || transparentSea && !isLake && !land) ? 0 : 255;
                }
            }
            // The editor uses the exact same continuous coast and lake classification as this raster.
            if (surface)
                for (let py = 1; py < h - 1; py++)
                    for (let px = 1; px < w - 1; px++) {
                        const o = py * w + px, a = o * 4 + 3;
                        if (!surface[a])
                            continue;
                        const gx = (cs[o + 1] - cs[o - 1]) * .5, gy = (cs[o + w] - cs[o - w]) * .5, gm = Math.hypot(gx, gy);
                        const cross = cs[o + 1] <= 0 || cs[o - 1] <= 0 || cs[o + w] <= 0 || cs[o - w] <= 0 || cs[o + w + 1] <= 0 || cs[o - w - 1] <= 0;
                        let coverage = cross && gm > 1e-6 ? Math.max(0, Math.min(1, cs[o] / gm - .3)) : 1;
                        if (aux.lakes !== false && (lb[o + 1] > .5 || lb[o - 1] > .5 || lb[o + w] > .5 || lb[o - w] > .5)) {
                            const lx = (lb[o + 1] - lb[o - 1]) * .5, ly = (lb[o + w] - lb[o - w]) * .5, lm = Math.hypot(lx, ly);
                            if (lm > 1e-6)
                                coverage = Math.min(coverage, Math.max(0, Math.min(1, (.5 - lb[o]) / lm - .3)));
                        }
                        surface[a] = Math.round(255 * coverage);
                    }
            // 1b) 综合地图的水线：在屏幕像素里求到真实海岸线（与上面同一张海陆地表）的欧氏距离——
            //     瓦片外扩 M 像素取海岸上下文，线在瓦片与条带之间连续；离岸三道平行水线逐道变淡，近岸一带海水泛白，岸上一线略加深
            if (compo && !req.sharpOverview && aux.coast !== false) {
                const M = Math.ceil(19 * dprK) + 3, EW = w + 2 * M, EH = h + 2 * M, NE = EW * EH, ES = new Float32Array(NE);
                for (let ey = 0; ey < EH; ey++) {
                    const py = ey - M, gy = y0 + (py + 0.5) * s, sy = Math.min(H - 1.001, Math.max(0, gy - 0.5)), yi = sy | 0, ty = sy - yi, r0 = yi * W, r1 = Math.min(H - 1, yi + 1) * W;
                    for (let ex = 0; ex < EW; ex++) {
                        const px = ex - M;
                        let v;
                        if (px >= 0 && px < w && py >= 0 && py < h)
                            v = cs[py * w + px];
                        else {
                            const gx = x0 + (px + 0.5) * s;
                            if (surveyed || octs)
                                v = G.Noise.coastSurface(marine, W, H, gx, gy, true);
                            else {
                                let sx = gx - 0.5;
                                sx = ((sx % W) + W) % W;
                                const xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1;
                                v = (elevD[r0 + xi] * (1 - tx) + elevD[r0 + xj] * tx) * (1 - ty) + (elevD[r1 + xi] * (1 - tx) + elevD[r1 + xj] * tx) * ty;
                            }
                        }
                        ES[ey * EW + ex] = v;
                    }
                }
                const SX = new Float32Array(NE).fill(-1e6), SY = new Float32Array(NE).fill(-1e6);
                for (let ey = 1; ey < EH - 1; ey++)
                    for (let ex = 1; ex < EW - 1; ex++) {
                        const i = ey * EW + ex, v = ES[i], L = v > 0;
                        if (L === (ES[i + 1] > 0) && L === (ES[i - 1] > 0) && L === (ES[i + EW] > 0) && L === (ES[i - EW] > 0))
                            continue;
                        const gxv = (ES[i + 1] - ES[i - 1]) * 0.5, gyv = (ES[i + EW] - ES[i - EW]) * 0.5, gm = Math.hypot(gxv, gyv);
                        if (gm < 1e-6) {
                            SX[i] = ex;
                            SY[i] = ey;
                            continue;
                        }
                        const d = Math.max(-1, Math.min(1, v / gm));
                        SX[i] = ex - gxv / gm * d;
                        SY[i] = ey - gyv / gm * d;
                    } // 种子落在亚像素的海岸点上
                const tryN = (i, j, ex, ey) => { if (SX[j] < -1e5)
                    return; const dx = ex - SX[j], dy = ey - SY[j], ox = ex - SX[i], oy = ey - SY[i]; if (dx * dx + dy * dy < ox * ox + oy * oy) {
                    SX[i] = SX[j];
                    SY[i] = SY[j];
                } };
                for (let ey = 0; ey < EH; ey++) {
                    for (let ex = 0; ex < EW; ex++) {
                        const i = ey * EW + ex;
                        if (ex > 0)
                            tryN(i, i - 1, ex, ey);
                        if (ey > 0) {
                            tryN(i, i - EW, ex, ey);
                            if (ex > 0)
                                tryN(i, i - EW - 1, ex, ey);
                            if (ex < EW - 1)
                                tryN(i, i - EW + 1, ex, ey);
                        }
                    }
                    for (let ex = EW - 2; ex >= 0; ex--)
                        tryN(ey * EW + ex, ey * EW + ex + 1, ex, ey);
                }
                for (let ey = EH - 1; ey >= 0; ey--) {
                    for (let ex = EW - 1; ex >= 0; ex--) {
                        const i = ey * EW + ex;
                        if (ex < EW - 1)
                            tryN(i, i + 1, ex, ey);
                        if (ey < EH - 1) {
                            tryN(i, i + EW, ex, ey);
                            if (ex < EW - 1)
                                tryN(i, i + EW + 1, ex, ey);
                            if (ex > 0)
                                tryN(i, i + EW - 1, ex, ey);
                        }
                    }
                    for (let ex = 1; ex < EW; ex++)
                        tryN(ey * EW + ex, ey * EW + ex - 1, ex, ey);
                }
                const LW = [4.2 * dprK, 9.4 * dprK, 15.6 * dprK], LA = [0.78, 0.58, 0.38], hw = 0.5 * dprK, SH = 13 * dprK, BAND = 5 * dprK;
                for (let py = 0; py < h; py++) {
                    const gy = gyA[py];
                    if (gy < 0 || gy >= H)
                        continue;
                    for (let px = 0; px < w; px++) {
                        const o = py * w + px;
                        if (aux.lakes !== false && (lb[o] > 0.5 || physicalLakes?.[o] && cs[o] <= 0))
                            continue;
                        const i = (py + M) * EW + px + M;
                        if (SX[i] < -1e5)
                            continue;
                        const D = Math.hypot(px + M - SX[i], py + M - SY[i]), oo = o * 4;
                        if (cs[o] <= 0) { // 海：近岸泛白 + 水线
                            if (D < SH) {
                                const t = 1 - D / SH, a = 0.62 * Math.sqrt(t);
                                out[oo] += (CSHORE[0] - out[oo]) * a;
                                out[oo + 1] += (CSHORE[1] - out[oo + 1]) * a;
                                out[oo + 2] += (CSHORE[2] - out[oo + 2]) * a;
                            }
                            for (let k = 0; k < 3; k++) {
                                const ch = Math.min(1, hw + 0.5 - Math.abs(D - LW[k] - 1.1 * dprK));
                                if (ch > 0) {
                                    const a = ch * LA[k] * 0.55;
                                    out[oo] += (CLIFT[0] - out[oo]) * a;
                                    out[oo + 1] += (CLIFT[1] - out[oo + 1]) * a;
                                    out[oo + 2] += (CLIFT[2] - out[oo + 2]) * a;
                                }
                                const cov = Math.min(1, hw + 0.5 - Math.abs(D - LW[k]));
                                if (cov > 0) {
                                    const a = cov * LA[k];
                                    out[oo] += (CWAVE[0] - out[oo]) * a;
                                    out[oo + 1] += (CWAVE[1] - out[oo + 1]) * a;
                                    out[oo + 2] += (CWAVE[2] - out[oo + 2]) * a;
                                }
                            }
                        }
                        else if (D < BAND) {
                            const t = 1 - D / BAND, a = 0.12 * t * t;
                            out[oo] += (150 - out[oo]) * a;
                            out[oo + 1] += (132 - out[oo + 1]) * a;
                            out[oo + 2] += (104 - out[oo + 2]) * a; // 岸上：沿岸一线略深
                            const cov = Math.min(1, 0.55 * dprK + 0.5 - Math.abs(D - 1.75 * dprK));
                            if (cov > 0) {
                                const a2 = cov * 0.7;
                                out[oo] += (CLIFT[0] - out[oo]) * a2;
                                out[oo + 1] += (CLIFT[1] - out[oo + 1]) * a2;
                                out[oo + 2] += (CLIFT[2] - out[oo + 2]) * a2;
                            }
                        } // 压印高光：岸线内侧一道浅线，像墨线压进纸里
                    }
                }
            }
            // 1c) 人文叠图的界线：相邻像素政区不同处描一道细棕墨线；界线内侧几像素里颜料略积（水彩边），像手绘地图集的政区
            if (HL) {
                const R = Math.max(2, Math.round(3 * dprK)), D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
                for (let py = 1; py < h - 1; py++)
                    for (let px = 1; px < w - 1; px++) {
                        const o = py * w + px, L0 = HL[o];
                        if (L0 === -9 || !(cs[o] > 0))
                            continue;
                        const oo = o * 4;
                        const nb = (j) => { const L = HL[j]; return L !== -9 && L !== L0; };
                        if (nb(o + 1) || nb(o - 1) || nb(o + w) || nb(o - w)) {
                            const a = 0.55 * humA + 0.15;
                            out[oo] += (78 - out[oo]) * a;
                            out[oo + 1] += (56 - out[oo + 1]) * a;
                            out[oo + 2] += (38 - out[oo + 2]) * a;
                            continue;
                        }
                        let pool = 0;
                        for (const [dx, dy] of D8) {
                            const x2 = px + dx * R, y2 = py + dy * R;
                            if (x2 < 0 || y2 < 0 || x2 >= w || y2 >= h)
                                continue;
                            if (nb(y2 * w + x2)) {
                                pool = 1;
                                break;
                            }
                        }
                        if (pool) {
                            const k = 1 - 0.1 * humA;
                            out[oo] *= k;
                            out[oo + 1] *= k * 0.99;
                            out[oo + 2] *= k * 0.97;
                        }
                    }
            }
            // 2) 抗锯齿海岸线与湖岸线：按到等值线的像素距离着色
            const CWID = compo ? 0.85 + 0.55 * dprK : 1.1 * LINEK, LWID = compo ? 1 : LINEK, CAA = compo ? 0.92 : COASTA, CCOL = compo ? CCOAST : COASTC, LEC2 = compo ? CCOAST : LEC, LEA2 = compo ? 0.55 : LEA;
            if (aux.coast !== false)
                for (let py = 1; py < h - 1; py++)
                    for (let px = 1; px < w - 1; px++) {
                        const o = py * w + px, oo = o * 4, e = cs[o];
                        const gxv = (cs[o + 1] - cs[o - 1]) * 0.5, gyv = (cs[o + w] - cs[o - w]) * 0.5, gm = Math.sqrt(gxv * gxv + gyv * gyv);
                        const cross = (e > 0) !== (cs[o + 1] > 0) || (e > 0) !== (cs[o - 1] > 0) || (e > 0) !== (cs[o + w] > 0) || (e > 0) !== (cs[o - w] > 0) || (e > 0) !== (cs[o + w + 1] > 0) || (e > 0) !== (cs[o - w - 1] > 0);
                        if (cross && gm > 1e-6) {
                            const d = Math.abs(e) / gm;
                            if (d < CWID) {
                                const a = CAA * Math.min(1, (CWID - d) / 1.1);
                                out[oo] += (CCOL[0] - out[oo]) * a;
                                out[oo + 1] += (CCOL[1] - out[oo + 1]) * a;
                                out[oo + 2] += (CCOL[2] - out[oo + 2]) * a;
                            }
                        }
                        if (aux.lakes !== false && e > 0) {
                            const l = lb[o] - 0.5, lgx = (lb[o + 1] - lb[o - 1]) * 0.5, lgy = (lb[o + w] - lb[o - w]) * 0.5, lg = Math.sqrt(lgx * lgx + lgy * lgy);
                            // 湖岸线描黑：只在真正跨过湖岸的像素上画（与海岸线同法），免得湖面高度的平台（湖面值贴近 0.5）被描出一道道直线、方框
                            const lcross = (l > 0) !== (lb[o + 1] > 0.5) || (l > 0) !== (lb[o - 1] > 0.5) || (l > 0) !== (lb[o + w] > 0.5) || (l > 0) !== (lb[o - w] > 0.5) || (l > 0) !== (lb[o + w + 1] > 0.5) || (l > 0) !== (lb[o - w - 1] > 0.5);
                            if (lg > 1e-6 && lcross) {
                                const d = Math.abs(l) / lg;
                                if (d < LWID) {
                                    const a = LEA2 * Math.min(1, LWID - d);
                                    out[oo] += (LEC2[0] - out[oo]) * a;
                                    out[oo + 1] += (LEC2[1] - out[oo + 1]) * a;
                                    out[oo + 2] += (LEC2[2] - out[oo + 2]) * a;
                                }
                            }
                        }
                    }
            // 3) 陆地等高线：直接在设色所用的同一张连续地表（er，已与海岸线对齐、海岸线即 0 m 线）上逐像素描出，
            //    因而等高线与色带、晕渲、海岸线处处一致：沿海岸绕行、在半岛与海湾处自然折返，不会在岸边断开。
            if (aux.coast !== false && !aux.gray && !ST.political && !compo && CTA > 0) {
                const lv0 = W / (s * 1400) < 2.5, aR = lv0 ? 0.2 : 0.3, aI = lv0 ? 0.32 : 0.46, CC = ST.contour ? hex(ST.contour) : [118, 105, 79], NL = CLV.length;
                for (let py = 1; py < h - 1; py++)
                    for (let px = 1; px < w - 1; px++) {
                        const o = py * w + px;
                        if (!(cs[o] > 0))
                            continue;
                        if (aux.lakes !== false && lb[o] > 0.5)
                            continue;
                        const E = er[o];
                        if (E < CLV[0] * 0.3)
                            continue;
                        const egx = (er[o + 1] - er[o - 1]) * 0.5, egy = (er[o + w] - er[o - w]) * 0.5, gm = Math.sqrt(egx * egx + egy * egy);
                        if (gm < 1e-4)
                            continue;
                        let k = 0;
                        while (k < NL && CLV[k] <= E)
                            k++; // CLV[k-1] ≤ E < CLV[k]
                        let best = Infinity, bk = -1;
                        if (k > 0) {
                            const d = (E - CLV[k - 1]) / gm;
                            if (d < best) {
                                best = d;
                                bk = k - 1;
                            }
                        }
                        if (k < NL) {
                            const d = (CLV[k] - E) / gm;
                            if (d < best) {
                                best = d;
                                bk = k;
                            }
                        }
                        if (bk < 0)
                            continue;
                        const idx = (bk + 1) % CONTOUR_MAJOR === 0;
                        const hw = idx ? 0.7 : 0.42, cov = Math.min(1, hw + 0.5 - best);
                        if (cov <= 0)
                            continue;
                        const a = cov * (idx ? aI : aR) * CTA, oo = o * 4;
                        out[oo] += (CC[0] - out[oo]) * a;
                        out[oo + 1] += (CC[1] - out[oo + 1]) * a;
                        out[oo + 2] += (CC[2] - out[oo + 2]) * a;
                    }
            }
            if (!pad) {
                if (surface)
                    out.surfaceMask = surface;
                return out;
            }
            const crop = new Uint8ClampedArray(req.w * req.h * 4), mask = surface ? new Uint8ClampedArray(req.w * req.h * 4) : null;
            for (let y = 0; y < req.h; y++) {
                const from = ((y + pad) * w + pad) * 4, to = from + req.w * 4, at = y * req.w * 4;
                crop.set(out.subarray(from, to), at);
                if (mask)
                    mask.set(surface.subarray(from, to), at);
            }
            if (mask)
                crop.surfaceMask = mask;
            return crop;
        }
        // Brush previews call the same renderer as published map tiles. The worker
        // reuses immutable climate fields and two scratch elevation rasters; no
        // brush operation or exception can mutate the displayed world's terrain.
        const baseDepth = depthSoft;
        let scratch;
        function renderTerrainPatch(req, patch, projection) {
            return G.Noise.withCoastContext(coastCtx, () => renderTerrainPatchBody(req, patch, projection));
        }
        function renderTerrainPatchBody(req, patch, projection) {
            G.Noise.setCoastVersion(coastV);
            const { x, y, w, h, values } = patch;
            if (!scratch) {
                scratch = { physical: elev.slice(), marine: liftedBeds ? marineElev.slice() : null, display: elevD.slice(), sea: depthSoft.slice(), buffers: Object.create(null) };
                if (faithful)
                    for (const field of [scratch.physical, scratch.display])
                        G.Noise.bindTerrain(field, P.terrainImport);
            }
            if (projection && !scratch.marine)
                scratch.marine = marineElev.slice();
            const modified = new Uint8Array(w * h);
            const water = scratch.water = { outlineLakes: projection?.outlineLakes }, restored = [];
            let hasWater = false, changed = false;
            function project(name, field, k, value) {
                if (!field || field[k] === value)
                    return;
                if (!water[name]) {
                    water[name] = scratch.buffers[name] || (scratch.buffers[name] = field.slice());
                    restored.push([water[name], field]);
                }
                water[name][k] = value;
            }
            function visit(fn) {
                for (let j = 0; j < h; j++)
                    for (let i = 0; i < w; i++)
                        fn((y + j) * W + ((x + i) % W + W) % W, j * w + i);
            }
            try {
                visit((k, i) => {
                    const z = values[i], before = elev[k];
                    const projectedWet = projection && !!projection.lake[k];
                    const shifted = projection && (projectedWet !== !!Hy.lake[k] || projectedWet && projection.surface[k] !== elevD[k]);
                    if (z === before && !shifted)
                        return;
                    changed = true;
                    modified[i] = 1;
                    scratch.physical[k] = z;
                    const wet = !!Hy.lake[k], surface = Hy.lakeLv?.[k] ?? elevD[k];
                    const keepLake = projection ? projectedWet : wet && (z <= 0 || G.TerrainImport.retainsLake(before, z, wet, surface));
                    scratch.display[k] = projectedWet ? projection.surface[k] : wet && !keepLake ? z : G.TerrainImport.editedDisplay(before, z, elevD[k], wet, keepLake);
                    if (scratch.marine)
                        scratch.marine[k] = z <= 0 && keepLake ? Math.max(.5, projection ? projection.surface[k] : surface) : z;
                    if (!projection && keepLake !== wet) {
                        project('lake', Hy.lake, k, +keepLake);
                        project('lakeView', LAKE_VIEW, k, 0);
                        project('lakeRel', LREL, k, 300);
                        project('lakeNear', LNR, k, 255);
                        project('lakeLv', LLV, k, 0);
                        project('lakeSize', Hy.lakeSize, k, 0);
                    }
                    project('inputLakes', inputLakes, k, +(z <= 0 && keepLake));
                    if ((before > 0) !== (z > 0)) {
                        project('wetSoft', Hy.wetSoft, k, 0);
                        project('deltaSoft', Hy.deltaSoft, k, 0);
                    }
                    if (z <= 0 || before <= 0)
                        hasWater = true;
                });
                if (!changed)
                    return null;
                if (hasWater) {
                    const at = seaDepthSampler((xx, yy) => scratch.physical[yy * W + xx], W, H);
                    visit((k) => { scratch.sea[k] = at(k % W, Math.floor(k / W)); });
                }
                const style = STYLES[req.aux?.style] || STYLES.default;
                const openWater = hasWater && (style.seaSmooth || req.topic === 'compo') && req.aux?.depth !== false;
                scratch.open = null;
                if (openWater) {
                    scratch.open = scratch.openBuffer || (scratch.openBuffer = new Float32Array(W * H));
                    refreshOpenDepth(scratch.sea, scratch.open, W, H, req);
                }
                const compoMargin = req.topic === 'compo' && req.aux?.coast !== false ? Math.ceil(19 * Math.min(3, Math.max(1, req.aux?.dpr || 1))) + 2 : 0;
                const pad = (compoMargin + (req.pad || 0)) * req.s + 4;
                const left = Math.floor(req.x0 - pad), top = Math.max(0, Math.floor(req.y0 - pad));
                const width = Math.min(W, Math.ceil(req.x0 + req.w * req.s + pad) - left), height = Math.min(H, Math.ceil(req.y0 + req.h * req.s + pad)) - top;
                if ((water.lake || water.lakeRel) && req.aux?.lakes !== false) {
                    const zr = W / (req.s * 1400), minLake = zr < 2.5 ? 40 : zr < 7 ? 8 : 0;
                    const lakes = water.lake || Hy.lake, size = water.lakeSize || Hy.lakeSize, view = water.lakeView || LAKE_VIEW;
                    water.view = view;
                    if (!LREL && minLake && size) {
                        const field = scratch.buffers.filteredView || (scratch.buffers.filteredView = new Float32Array(W * H));
                        for (let j = top; j < top + height; j++)
                            for (let i = left; i < left + width; i++) {
                                const k = j * W + ((i % W) + W) % W;
                                field[k] = visibleLake(k, minLake, lakes, size, view);
                            }
                        water.view = field;
                    }
                    if (water.lakeRel) {
                        water.rel = water.lakeRel;
                        if (minLake && size) {
                            const key = 'filteredRel' + minLake;
                            const base = lakeRels[minLake] || (lakeRels[minLake] = hideRel(minLake));
                            water.rel = scratch.buffers[key] || (scratch.buffers[key] = base.slice());
                            restored.push([water.rel, base]);
                            visit(k => { water.rel[k] = lakes[k] && size[k] < minLake ? 300 : water.lakeRel[k]; });
                        }
                        else
                            G.Hydro.bindLakeGeometry(water.rel);
                    }
                    if (style.lakeDepth && water.lake) {
                        water.depth = scratch.buffers.depth || (scratch.buffers.depth = new Float32Array(W * H));
                        patchLakeDepth(water.depth, lakes, size, left, top, width, height);
                    }
                }
                if (!faithful && !req.preview && req.s < .9) {
                    G.Noise.prepareCoastPatch(scratch.marine || scratch.physical, W, H, left, top, width, height);
                    if (water.rel)
                        G.Noise.prepareCoastPatch(water.rel, W, H, left, top, width, height);
                }
                if (projection) {
                    Object.assign(water, { lake: projection.lake, rel: projection.rel, lakeNear: projection.lakeNear, lakeLv: projection.lakeLv });
                    if (style.lakeDepth)
                        water.depth = projection.depth;
                }
                const pixels = render(req, scratch);
                // Leave untouched vectors and labels on the original map. Where the
                // physical sampling stencil changed, the native raster replaces it.
                const prefix = new Uint32Array((w + 1) * (h + 1)), stride = w + 1;
                for (let j = 0; j < h; j++) {
                    let sum = 0;
                    for (let i = 0; i < w; i++) {
                        sum += modified[j * w + i];
                        prefix[(j + 1) * stride + i + 1] = prefix[j * stride + i + 1] + sum;
                    }
                }
                const radius = Math.ceil((openWater || water.lake ? 12 : 3) + req.s);
                for (let j = 0; j < req.h; j++) {
                    const gy = Math.floor(req.y0 + (j + .5) * req.s) - y, top = Math.max(0, gy - radius), bottom = Math.min(h, gy + radius + 1);
                    for (let i = 0; i < req.w; i++) {
                        const gx = Math.floor(req.x0 + (i + .5) * req.s) - x, left = Math.max(0, gx - radius), right = Math.min(w, gx + radius + 1);
                        if (bottom <= top || right <= left || prefix[bottom * stride + right] - prefix[top * stride + right] - prefix[bottom * stride + left] + prefix[top * stride + left] === 0)
                            pixels[(j * req.w + i) * 4 + 3] = 0;
                    }
                }
                return pixels;
            }
            finally {
                visit((k) => { scratch.physical[k] = elev[k]; if (scratch.marine)
                    scratch.marine[k] = marineElev[k]; scratch.display[k] = elevD[k]; if (hasWater)
                    scratch.sea[k] = depthSoft[k]; for (const [local, base] of restored)
                    local[k] = base[k]; });
            }
        }
        // 与 render 相同的带细节起伏的地表高程（城市图等高线用，保证与晕渲一致）
        function sampleElev(gx, gy, s, detail) {
            return G.Noise.withCoastContext(coastCtx, () => sampleElevBody(gx, gy, s, detail));
        }
        function sampleElevBody(gx, gy, s, detail) {
            G.Noise.setCoastVersion(coastV);
            if (P.surveyedRelief) return P.surveyedRelief(gx, gy);
            if (faithful)
                return G.Noise.terrainSurface(elevD, W, H, gx, gy);
            let cv = G.Noise.coastSurface(marineElev, W, H, gx, gy, true);
            const q = lakeAt(inputLakeAt(inputLakes, gx, gy) ? null : LREL, gx, gy, true), lkv = q[0], Lp = q[1], nearLk = q[2] === 1;
            if (nearLk && lkv <= 0 && (q[4] || !oceanCell(gx, gy)))
                return Lp;
            const wq = G.Noise.elevPos(marineElev, W, H, gx, gy);
            let e = G.Noise.coastElev(wq ? G.Noise.surfaceRaw(elevD, W, H, wq[0], wq[1]) : G.Noise.surfaceRaw(elevD, W, H, gx, gy), cv, marineElev, W, H, gx, gy);
            const octs = Math.min(5, Math.ceil(Math.log2(1 / s)) + 1);
            const aboveL = nearLk && cv > 0 && e > Lp - 0.5, lkFloor = Lp + 0.5 - (1 - q[3]) * 60, aw = nearLk && cv > 0 ? lakeLiftW(e, Lp) : 0;
            if (q[4] && cv > 0)
                e = G.Noise.drawnBankHeight(e, Lp, lkv / 100);
            else {
                if (aboveL)
                    e = Lp + G.Noise.coastLimit(e - Lp, lkv, LREL, W, H, gx, gy);
                if (aw > 0 && lkv > 0 && e < lkFloor)
                    e += (lkFloor - e) * aw;
            }
            const amp = (e > 0 ? 16 + Math.min(200, e * 0.04) : Math.min(60, 16 + (-e) * 0.02)) * (e > 0 ? (detail || 1) : 1);
            const d = wrappedReliefNoise(gx, gy, octs, amp);
            if (LREL) {
                if (cv > 0 && e > 0) {
                    const E0 = amp * 2.2, e1 = lowDetail(e, d, E0);
                    const lw = q[3] * aw;
                    e = lw > 0 ? e1 + (Lp + lowDetail(e - Lp, d, E0) - e1) * lw : e1;
                }
                else
                    e += d * Math.min(1, Math.abs(e) / (amp * 2.2));
                if (aw > 0 && lkv > 0 && e < lkFloor)
                    e += (lkFloor - e) * aw;
                return e;
            }
            return e + d * Math.min(1, Math.abs(e) / (amp * 2.2)) * (1 - Math.min(1, G.Noise.surfaceRaw(LAKE_VIEW, W, H, gx, gy) * 3));
        }
        return { render, renderTerrainPatch, pal, sampleElev, samplePopulation, political, setLakePorts };
    }
    G.Render = { forestSurface, realmPainter, magicTide, magicPreview, CURRENT_INK, CONTOUR_MAJOR, create, humanPalette, countryInk, assignCountryColors, countryPalette, themePalette, RAMPS, STYLES, COMPO, analyticalTopics, sampleGrid, sampleRow, hex, contourLevels, seaRampIndex, seaDepthSampler, drawnLakeAt, lakeDepth, reliefLight, seasonalSample };
})(typeof self !== 'undefined' ? self : this);
