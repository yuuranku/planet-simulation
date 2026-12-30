    const hexRen = (h: string): number[] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    function lut(stops: Array<[number, string]>, lo: number, hi: number, n: number = 256) {
        const s: Array<[number, number[]]> = stops.map(([v, c]) => [v, hexRen(c)]), out = new Uint8Array(n * 3);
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
    interface RealmSurface { zone: Uint8Array; strength: Uint8Array }
    interface RealmSite { proto: string; metrics: { cells?: readonly number[] } }
    const realmCache = new WeakMap<RealmSurface, {sites: readonly RealmSite[]; field: RealmSurface}>();
    // 地带在水文与岩层成形后才有边界。地图和取样共用这层合成结果，不回写参与推演的原始场。
    function realmSurface({M, Cv}: {M: {W: number; surface: RealmSurface}; Cv?: {naturals?: readonly RealmSite[]}}) {
        const {W, surface} = M, sites = Cv?.naturals;
        if (!sites?.length) return surface;
        const saved = realmCache.get(surface);
        if (saved?.sites === sites) return saved.field;
        let field = surface;
        for (const {proto, metrics: {cells}} of sites) {
            if (!cells?.length) continue;
            const id = G.DataNaturals.realmIds.indexOf(proto);
            if (id < 1) continue;
            if (field === surface) field = {zone: surface.zone.slice(), strength: surface.strength.slice()};
            const {zone, strength} = field;
            for (const i of cells) if (!zone[i]) zone[i] = id;
            for (const i of cells) {
                if (zone[i] !== id) continue;
                const x = i % W, left = x ? i - 1 : i + W - 1, right = x + 1 < W ? i + 1 : i - W + 1;
                const neighbors = Number(zone[left] === id) + Number(zone[right] === id) +
                    Number(zone[i - W] === id) + Number(zone[i + W] === id);
                strength[i] = 60 + 45 * neighbors;
            }
        }
        realmCache.set(surface, {sites, field});
        return field;
    }
    // 平面与球面共用地貌边界、经线接缝、海岸裁切和涡心旋向。
    // 与高程、坡向共用采样坐标。先定地表材质，再由正常的晕渲、降雪、河网和等高线完成地图。
    function realmPainter(world: any, topic: string) {
        const {M} = world, {W} = M, {zone, strength} = realmSurface(world);
        const compo=topic==='compo', sphere=topic==='globe', step=2*Math.PI/W;
        const noise=G.Noise.simplex3(M.seed ^ 0x4d4f5250);
        const unit=(x: number) =>Math.max(0,Math.min(1,x));
        const soft=(x: number) =>{const t=unit(x);return t*t*(3-2*t);};
        const eyes=M.sites.filter((s: {metrics: {region?: number}})=>s.metrics.region===1).map(({x,y,metrics:m}: {
            x: number; y: number; metrics: { radius: number; phase: number; spin: number }
        })=>({
            x,y, ...m, sin:Math.sin(y*step), cos:Math.cos(y*step), scale:1/(step*m.radius)
        }));
        // 在两格之间只混合实际有覆盖的地貌，避免用最近格的编号截出方边。
        return (gx: number, gy: number, row: ReturnType<typeof sampleRow>, land: boolean, rgb: number[], h: number) => {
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
            let r: number | undefined, g = 0, bl = 0;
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
                    case 9: { // 云雾沿抬升的脊线积聚，低处留出青绿云林。
                        const mist=soft(.12+z*.84+ridge*.57+.19*grit);
                        r=66+rock*.67+112*mist; g=128+rock*.68+79*mist; bl=126+rock*.54+88*mist;
                        break;
                    }
                    case 10: { // 与塑形共用沙脊相位，明沙和暗槽沿风蚀纹理过渡。
                        const dune=Math.cos(9*(fold+.2*broad)+.6*grit);
                        const sand=rock*.64+dune*15+soft(.2+dune)*9;
                        r=217+sand*.74; g=162+sand; bl=88+sand*.86;
                        break;
                    }
                    case 11: { // 湿润的下切谷底长出深色林带，向阳坡渐变为嫩绿草甸。
                        const forest=soft(.16+ridge*.83-z*.43+grit*.25);
                        r=161+rock-88*forest; g=191+rock*.72-39*forest; bl=91+rock*.47+8*forest;
                        break;
                    }
                    case 12: { // 高阶裸岩呈蓝灰色，台缘以下是干湿交错的草甸和疏林。
                        const mesa=soft(.08+.95*broad+.77*z-.48*ridge);
                        const grass=grit*14+dust*6-ridge*23;
                        r=142+grass-27*mesa; g=155+grass-36*mesa; bl=99+grass*.59+50*mesa;
                        break;
                    }
                    case 13: { // 风蚀浮阶的迎风侧露出浅色岩层。
                        const ledge = soft(1-Math.abs(fold*2.7 + grit*.3)) * 40 + rock;
                        r=143+ledge; g=128+ledge; bl=116+ledge*.92;
                        break;
                    }
                    case 14: { // 逆雪沿山麓的沟槽上溯，留出蓝灰色岩脊。
                        const ice = 58*soft(.5+grit-.34*ridge)+rock*.65;
                        r=137+ice; g=171+ice; bl=196+ice*.88;
                        break;
                    }
                    case 15: { // 烛林的火山灰坡间散布灼热的小裂口。
                        const ember = soft(.28+grit*.94+fold*.34)*ridge;
                        r=142+rock+110*ember; g=79+rock*.7+59*ember; bl=63+rock*.55-15*ember;
                        break;
                    }
                    case 16: { // 盐壳与低处的浅紫色反光交错。
                        const salt = 42*ridge+rock*.58;
                        r=185+salt; g=168+salt; bl=196+salt*.67;
                        break;
                    }
                    case 17: { // 淹水草带与较高处的青绿草甸。
                        const marsh = soft(.6+fold*.9+grit*.23);
                        r=128+rock-marsh*56; g=165+rock*.7-marsh*16; bl=99+rock*.6+marsh*51;
                        break;
                    }
                    case 18: { // 背风坡的花带顺着沟壑延伸。
                        const bloom = soft(.42+fold*.82+grit*.39+dust*.16);
                        r=117+rock+104*bloom; g=151+rock*.69-30*bloom; bl=94+rock*.58+55*bloom;
                        break;
                    }
                    default: return false;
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
    function forestSurface(tree: { x: number; y: number; W: number; cos: number; radius: number; seed: number }, topic: string) {
        const orbital=topic==='globe', amount=orbital ? .83 : topic==='compo' ? .42 : .62;
        const R=tree.radius, noise=G.Noise.simplex2(tree.seed ^ 0x6f616b);
        return (gx: number, gy: number, col: number[]) => {
            const y=gy-.5;
            if (Math.abs(y-tree.y)>1.55*R) return false;
            const delta=gx-.5-tree.x, u=(delta-Math.round(delta/tree.W)*tree.W)*tree.cos/R;
            if (Math.abs(u)>1.55) return false;
            const p=G.WorldTree.sample(tree,gx-.5,y);
            if (!p) return false;
            const v=(y-tree.y)/R;
            const grove=noise(9*u,9*v)*.55+noise(24*u,24*v)*.3+noise(74*u,74*v)*.15;
            // Branches shelter the core. Broken root corridors carry the darker
            // understory out into open glades, retaining the site's own soil and light.
            const shelter = Math.max(0, 1 - u*u - v*v);
            const growth = p.crown*(1.07 + grove*.54) + shelter*(.22 + p.branch*.24) +
                p.root*Math.max(0, 1.56-u*u-v*v)*.42 + p.shade*.26;
            const wet = Math.min(1, Math.max(0, growth));
            if (wet < .005) return false;
            const blend = amount*wet*(2-wet);
            const light = grove*47 + noise(45*u,45*v)*11 - p.shade*15 - shelter*8;
            const gold = p.gold*22 + p.root*6;
            const r = orbital ? 35 : 49, g = orbital ? 85 : 111, b = orbital ? 46 : 74;
            col[0] += (r + light + gold - col[0])*blend;
            col[1] += (g + light*.89 + gold*.58 - col[1])*blend;
            col[2] += (b + light*.46 - col[2])*blend;
            return true;
        };
    }
    function magicTide(M: any, y: number, season: number) {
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
    const analyticalTopics = new Set(['magic', 'koppen', 'biome', 'soil', 'basin', 'agri', 'habit', 'veg', 'smonsoon', 'scurrent', 'sprecip', 'stemp', 'ocean', 'geology', 'hazard', 'resources', 'trade']);
    // 图例、像素与矢量印记共用同一套设色和编码，矿床资源下标与 Geology.resources 一致。
    const atlasRen = {
        rock: ['#e1ddd0', '#aac5cf', '#e1bca4', '#d5b1b1', '#a48b92', '#e4cd9b', '#aecdc1', '#ceb9d5', '#d2e4e5', '#efdfb8', '#79bdb6'],
        rockGrey: ['#e5e3de', '#828282', '#b3b1ad', '#c9c7c3', '#656566', '#a3a19e', '#d5d4d0', '#f0eeea', '#dfddda', '#bfbdb8', '#8f8d90'],
        rockName: ['未分化基底', '洋壳玄武岩', '古陆结晶基底', '花岗岩与变质岩', '火山弧与玄武岩', '沉积砂页岩', '喀斯特碳酸盐岩', '蒸发岩与盐膏', '陆架与湖相沉积', '冲积与黄土', '奥术变质岩'],
        sea: ['#cad8d6', '#779fae', '#a7cac7', '#eaa48e', '#628f77', '#aec3cd', '#7184a3', '#695b73'],
        seaName: ['内陆水体', '远洋', '陆架浅海', '珊瑚海', '巨藻林', '浮冰猎场', '热液绿洲', '风暴险域'],
        aquifer: ['#e2dcc7', '#ddd8cb', '#b3d5c7', '#94bcc0', '#7ca7b9', '#cfb5b3'],
        aquiferName: ['未定', '隔水硬岩与冻土', '山前冲积扇', '盆地承压水', '喀斯特裂隙水', '滨海与闭流咸水'],
        rivers: ['#7296a7', '#386d97', '#117c75', '#a76733', '#3b80c2', '#197d98', '#735497'],
        riverName: ['资料不足', '常年稳流', '规律泛滥', '高沙悬河', '融雪主导', '时令河', '奥术恒流'],
        resources: {
            salt: '食盐', copper: '铜', tin: '锡', iron: '铁', coal: '煤', oil: '油气',
            sulfur: '硫磺', nitrate: '硝石', precious: '金银宝石', stone: '石材', clay: '陶土', mana: '魔晶'
        } satisfies Record<ResourceKey, string>,
        ink: {
            salt: '#62617f', copper: '#007061', tin: '#435b70', iron: '#9a432e', coal: '#413433', oil: '#4c4967',
            sulfur: '#956511', nitrate: '#724661', precious: '#a7781e', stone: '#545b51', clay: '#af5a3b', mana: '#63519d'
        } satisfies Record<ResourceKey, string>,
        hazards: {
            quake: '地震', tsunami: '海啸', volcano: '喷发与落灰', cyclone: '气旋与风暴潮',
            flood: '洪涝', drought: '干旱', blizzard: '白灾与寒潮', arcane: '魔灾'
        } satisfies Record<HazardKey, string>,
        mineralRows(record?: MineralRecord): [string, string][] {
            if (!record) return [];
            const names = Object.values(atlasRen.resources);
            const list = (bits: number) => names.filter((_, i) => bits & (1 << i)).join('、');
            const [, domestic, imported, bonus] = record;
            const rows: [string, string][] = [['国内开采', list(domestic) || '无稳定供应']];
            if (imported) rows.push(['互市输入', list(imported)]);
            if (bonus) rows.push(['军备增益', '+' + (bonus / 10).toFixed(1) + '%']);
            return rows;
        },
        danger: lut([[0, '#f3ecd6'], [64, '#e8d39b'], [128, '#dea063'], [192, '#c25e40'], [255, '#79334b']], 0, 255)
    };
    G.GeoAtlas = atlasRen;
    const thematicStyle = {
      sea: lut([[-7000, '#c7d8df'], [-900, '#d6e3e7'], [0, '#e2eced']], -7000, 0),
      lake: '#b4cdd6', coast: '#718a91', coastA: 0.54, lakeEdge: '#7c989f',
      shade: 0.21, shMin: 0.91, shMax: 1.06, contourA: 0, bg: '#e7eff0'
    };
    const HUM_OK = { country: 1, province: 1, govern: 1, system: 1, culture: 1, language: 1, religion: 1, species: 1, dejure: 1 };
    function hslRen(h: number, s: number, l: number) {
        const a = s * Math.min(l, 1 - l), f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
        return [f(0) * 255, f(8) * 255, f(4) * 255];
    }
    function catPalette(n: number, s: number = 0.5, l: number = 0.74, seed: number = 0) {
        const out = new Uint8Array(Math.max(1, n) * 3);
        for (let k = 0; k < n; k++) {
            const h = (k * 137.508 + seed * 53) % 360, ll = l + ((k * 7) % 3 - 1) * 0.04, c = hslRen(h, s, ll);
            out[k * 3] = c[0];
            out[k * 3 + 1] = c[1];
            out[k * 3 + 2] = c[2];
        }
        return out;
    }
    // 35 层（原 23 层）：档界按平方递增，低地最密，平原丘陵也分得出高低。第 6、12、18… 层恰与原第 4、8、12… 层（原计曲线）重合，
    // 计曲线改为每 6 层一条，粗线位置与旧版相同，其间加密细线
    const CONTOUR_MAJOR = 6;
    function contourLevels(maxElevation: number = 6000, n: number = 35) {
        return Array.from({ length: n }, (_: unknown, i: number) => {
            const t = (i + 1) / (n + 1);
            return Math.max(5, Math.round(maxElevation * t * t));
        });
    }
    // Roll the bright end of the land ramp into paper white, retaining slope
    // differences that would otherwise all clamp to the same RGB value.
    function reliefLight(shade: number, topChannel: number, elevation: number) {
        const peak = shade * topChannel;
        if (peak <= 225 || elevation <= 3900)
            return shade;
        const blend = Math.min(1, (elevation - 3900) / 1700);
        const soft = (225 - 30 * Math.expm1(-(peak - 225) / 30)) / topChannel;
        return shade + (soft - shade) * blend * blend * (3 - 2 * blend);
    }
    function seaRampIndex(depth: number, banded: boolean) {
        const e = banded && depth <= -30 ? (depth > -200 ? -100 : depth > -1000 ? -600 : -3000) : depth;
        return Math.max(0, Math.min(255, ((Math.min(-1, e) + 7000) / 7000 * 255) | 0)) * 3;
    }
    // Three 3×3 box passes factor into the same seven-tap kernel on each axis.
    // Evaluate requested cells only, so a single painted bay never filters the whole world.
    function seaDepthSampler(heightAt: (x: number, y: number) => number, width: number, height: number) {
        const weights = [1, 3, 6, 7, 6, 3, 1].map(n => n / 27);
        const edgeWeights = new Map();
        function weightsAt(y: number) {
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
        function horizontal(x: number, y: number) {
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
        return (x: number, y: number) => {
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
    function blurOpenDepth(field: ArrayLike<number>, W: number, H: number) {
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
    function refreshOpenDepth(soft: Float32Array, open: Float32Array, W: number, H: number, req: {x0: number; y0: number; s: number; w: number; h: number; pad?: number}) {
        const wrap = (x: number) => ((x % W) + W) % W, pad = (req.pad || 0) * req.s + 2;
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
    function themePalette(key: 'culture' | 'language' | 'religion', rows: { color?: ArrayLike<number>; colorIsDisplay?: boolean }[], fine: boolean) {
        const params: { culture: [number, number, number], language: [number, number, number], religion: [number, number, number] } = { culture: [0.5, 0.72, 3], language: [0.48, 0.74, 4], religion: [0.5, 0.73, 5] };
        const colors = catPalette(rows.length, ...params[key]);
        for (let i = 0; i < rows.length; i++) {
            const color = rows[i].color;
            // 编辑器拿到的已经是显示色，即使保留推演的渐变也不能再调淡一遍。
            const direct = fine || rows[i].colorIsDisplay;
            if (!color || !direct && key !== 'religion')
                continue;
            for (let c = 0; c < 3; c++)
                colors[i * 3 + c] = direct ? color[c] : Math.round(color[c] * 0.6 + 255 * 0.4);
        }
        return colors;
    }
    // 清澈通透、明快雅致的精品政区舆图色盘：彻底去灰，兼顾鲜活辨识度与耐看度。
    const countryInks = [
        '#f0957d', '#8fd182', '#b896df', '#f5c768', '#62cbb9', '#df7d97',
        '#7cb0e6', '#c6cf6c', '#f29ec0', '#73c08d', '#a68ce0', '#f0aa66',
        '#72c4ad', '#e08670', '#969de6', '#ebd875', '#68b7d4', '#d9b086',
        '#d493be', '#9ad9a8', '#c486ba', '#f5b482', '#829fd9', '#b0ce78'
    ].map(hexRen);
    function countryInk(id: number) {
        return countryInks[id % countryInks.length].slice();
    }
    // OKLab 色差同时考虑明度和色相。预先缓存每种邻国用色到候选色表的距离。
    function inkLab(rgb: number[]) {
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
    const inkDistance = (a: number[], b: number[]) => (a[0]-b[0])**2 + (a[1]-b[1])**2 + (a[2]-b[2])**2;
    const inkDistances = inkLabs.map(a => inkLabs.map(b => inkDistance(a,b)));
    function assignCountryColors(adjacency: readonly Iterable<number>[], order: readonly number[],
        fixedColors: readonly (ArrayLike<number> | undefined)[] = [], predecessors: readonly number[] = []) {
        const count = adjacency.length, output = new Array<number[]>(count), distances = new Array<number[]>(count), slots = new Int16Array(count).fill(-1);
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
    const VASSAL_SHIFTS: readonly [number, number, number][] = [
        [0, -0.07, 0.09],
        [8, -0.05, 0.05],
        [-8, -0.09, 0.12],
        [5, -0.11, 0.14],
        [-5, -0.04, 0.04],
        [10, -0.08, 0.10]
    ];
    function vassalColor(lordRgb: readonly number[], vassalId: number, slot?: number): [number, number, number] {
        const r = (lordRgb[0] ?? 180) / 255, g = (lordRgb[1] ?? 180) / 255, b = (lordRgb[2] ?? 180) / 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) * 0.5, d = mx - mn;
        let h = 0;
        if (d > 1e-6) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        const hue = (h * 60 + 360) % 360;
        const sat = d > 1e-6 ? d / (1 - Math.abs(2 * l - 1)) : 0;
        const idx = ((slot ?? Math.abs(vassalId | 0)) % VASSAL_SHIFTS.length + VASSAL_SHIFTS.length) % VASSAL_SHIFTS.length;
        const [dH, dS, dL] = VASSAL_SHIFTS[idx];
        return hslRen(
            (hue + dH + 360) % 360,
            Math.max(0.28, Math.min(0.84, sat + dS)),
            Math.max(0.62, Math.min(0.87, l + dL))
        ) as [number, number, number];
    }
    function confedMemberColor(lordRgb: readonly number[], _memberId?: number, _slot?: number): [number, number, number] {
        const r = (lordRgb[0] ?? 180) / 255, g = (lordRgb[1] ?? 180) / 255, b = (lordRgb[2] ?? 180) / 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) * 0.5, d = mx - mn;
        let h = 0;
        if (d > 1e-6) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        const hue = (h * 60 + 360) % 360;
        const sat = d > 1e-6 ? d / (1 - Math.abs(2 * l - 1)) : 0;
        const memberSat = Math.max(0.30, Math.min(0.76, sat - 0.06));
        const memberL = l <= 0.74 ? Math.min(0.86, l + 0.11) : Math.max(0.58, l - 0.11);
        return hslRen(hue, memberSat, memberL) as [number, number, number];
    }
    interface CountryPaletteInput {
        countries: { color?: number[]; liege?: number; confederation?: boolean; protectorate?: unknown; vassalKind?: string | null }[];
        W?: number;
        H?: number;
        country?: ArrayLike<number>;
    }
    function countryPalette(Cv: CountryPaletteInput) {
        const countries = Cv.countries, count = countries.length;
        let colors: (number[] | undefined)[] = countries.map((k) => k.color);
        let adjacency: Set<number>[] | null = null;
        const buildAdjacency = () => {
            if (adjacency) return adjacency;
            adjacency = Array.from({ length: count }, () => new Set<number>());
            const W = Cv.W ?? 0, H = Cv.H ?? 0, field = Cv.country;
            if (!W || !H || !field) return adjacency;
            function connect(a: number, b: number) {
                if (a < 0 || b < 0 || a === b || a >= count || b >= count) return;
                adjacency![a].add(b); adjacency![b].add(a);
            }
            for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
                const i = y*W+x, a = field[i];
                connect(a, field[y*W+(x+1)%W]);
                if (y+1 < H) connect(a, field[i+W]);
            }
            return adjacency;
        };
        if (colors.some((c: unknown) => !c)) {
            const adj = buildAdjacency();
            const order = Array.from({length:count}, (_,i)=>i).sort((a,b)=>adj[b].size-adj[a].size || a-b);
            colors = assignCountryColors(adj, order, colors);
            for (let i = 0; i < count; i++) {
                const assigned = colors[i];
                if (!countries[i].color && assigned) countries[i].color = assigned;
            }
        }
        const topOf = (i: number): number => {
            let x = i;
            for (let g = 0; g < 8; g++) {
                const l = countries[x]?.liege;
                if (l === undefined || l < 0 || l === x || !countries[l]) break;
                x = l;
            }
            return x;
        };
        const roots = Int32Array.from({ length: count }, (_, i) => topOf(i));
        const isConfedMember = (i: number) =>
            !!countries[roots[i]]?.confederation && G.AdminSys.canJoinConfederation(countries[i]);
        const hasVassals = roots.some((r, i) => r !== i);
        const vassalSlot = new Int8Array(count).fill(-1);
        if (hasVassals) {
            const adj = buildAdjacency();
            for (let i = 0; i < count; i++) {
                if (roots[i] === i || isConfedMember(i)) continue;
                const used = new Set<number>();
                for (const o of adj[i]) {
                    if (o !== i && roots[o] === roots[i] && vassalSlot[o] >= 0) used.add(vassalSlot[o]);
                }
                const shiftCount = VASSAL_SHIFTS.length;
                const start = i % shiftCount;
                let chosen = start;
                for (let step = 0; step < shiftCount; step++) {
                    const candidate = (start + step) % shiftCount;
                    if (!used.has(candidate)) { chosen = candidate; break; }
                }
                vassalSlot[i] = chosen;
            }
        }
        const country = new Uint8Array(Math.max(1, count) * 3);
        for (let i = 0; i < count; i++) {
            const root = roots[i];
            let rgb: number[];
            if (root !== i && colors[root]) {
                if (isConfedMember(i)) {
                    // 共主邦联（神罗式）非盟主成员国统一使用盟主同色系颜色，盟主保留饱满主色
                    rgb = confedMemberColor(colors[root]!, i);
                } else {
                    const vc = vassalColor(colors[root]!, i, vassalSlot[i]);
                    const isProt = !!countries[i].protectorate || countries[i].vassalKind === 'protectorate';
                    // 远疆都护府/边区独立于共主邦联，在附庸同色系上轻混 10% 纯净米白
                    rgb = isProt
                        ? [Math.round(vc[0] * 0.90 + 252 * 0.10), Math.round(vc[1] * 0.90 + 249 * 0.10), Math.round(vc[2] * 0.90 + 242 * 0.10)]
                        : vc;
                }
            } else {
                rgb = colors[i]!;
            }
            country.set(rgb, i*3);
        }
        return { country, atlas: country };
    }
    function humanPalette(Cv: any, provCountry: Int16Array = Int16Array.from(Cv.provinces.map((p: {country:number}) => p.country))) {
        const vW = Cv.W, vH = Cv.H;
        const pal = {
            ...countryPalette(Cv), province: catPalette(Cv.provinces.length, 0.45, 0.76, 2),
            culture: themePalette('culture', Cv.cultures, !!Cv.cultureF), language: themePalette('language', Cv.languages, !!Cv.languageF),
            religion: themePalette('religion', Cv.religions, !!Cv.religionF)
        };
        // 省份配色：同一国家的省用该国色相的深浅与微小色相偏移，相邻省按贪心着色错开
        {
            const nP = Cv.provinces.length, adj = Array.from({ length: nP }, () => new Set<number>()), PV = Cv.province;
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
            // 按政体结构控制国内省份色差：集权直辖紧致统一，分封封国/郡国并行外封显著分层，王畿保持最纯国家主色
            const SH_TIGHT = [[0, 0, 0], [0.032, -3, -0.02], [-0.03, 3, 0.02], [0.055, 5, -0.03], [-0.05, -5, 0.03], [0.02, 6, 0.02], [-0.02, -6, -0.02]];
            const SH_FIEF = [[0, 0, 0], [0.095, -14, -0.05], [-0.09, 13, 0.06], [0.145, 22, -0.08], [-0.125, -20, 0.07], [0.045, 28, 0.08], [-0.045, -26, -0.07]];
            const shade = new Int8Array(nP).fill(-1), ord = [...Array(nP).keys()].sort((a, b) => adj[b].size - adj[a].size);
            for (const p of ord) {
                if (Cv.provinces[p]?.royal) {
                    shade[p] = 0;
                    continue;
                }
                const used = new Set();
                for (const o of adj[p])
                    if (provCountry[o] === provCountry[p] && shade[o] >= 0)
                        used.add(shade[o]);
                let k = 1;
                while (used.has(k) && k < SH_FIEF.length - 1)
                    k++;
                shade[p] = k;
            }
            const cH0 = Cv.countries.map((_c: unknown, k: number) => {
                const r = pal.country[k * 3] / 255, g = pal.country[k * 3 + 1] / 255, b = pal.country[k * 3 + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
                let h = 0;
                if (d)
                    h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
                return [(h * 60 + 360) % 360, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
            });
            for (let p = 0; p < nP; p++) {
                const pv = Cv.provinces[p];
                const isFief = pv?.tier === 'fief' || pv?.tier === 'march' || pv?.visualGroup === 'fief';
                const palTable = isFief ? SH_FIEF : SH_TIGHT;
                const c = cH0[provCountry[p]] || [0, 0, 0.8], v = palTable[Math.min(shade[p], palTable.length - 1)], col = hslRen((c[0] + v[1] + 360) % 360, Math.max(0.15, Math.min(0.84, c[1] + v[2])), Math.max(0.46, Math.min(0.9, c[2] + v[0])));
                pal.province[p * 3] = col[0];
                pal.province[p * 3 + 1] = col[1];
                pal.province[p * 3 + 2] = col[2];
            }
        }
        Cv.provinces.forEach((p: any, i: number) => { if (p.color)
            for (let c = 0; c < 3; c++)
                pal.province[i * 3 + c] = p.color[c]; });
        return pal;
    }
    // Among the four physical samples, only water carries a body type. On opposite
    // sides of a diagonal saddle their interpolation weights select lake or sea.
    function drawnLakeAt(a: number, b: number, c: number, d: number, la: boolean, lb: boolean, lc: boolean, ld: boolean, tx: number, ty: number) {
        const water = (z: number, lake: boolean) => z > 0 ? 0 : lake ? 1 : -1;
        // The bank extends through dry grid centres. At an exactly dry corner the
        // weighted sum is zero even when the only nearby water belongs to the lake.
        if ((a > 0 || la) && (b > 0 || lb) && (c > 0 || lc) && (d > 0 || ld))
            return a <= 0 || b <= 0 || c <= 0 || d <= 0;
        return ((water(a, la) * (1 - tx) + water(b, lb) * tx) * (1 - ty) +
            (water(c, lc) * (1 - tx) + water(d, ld) * tx) * ty) > 0;
    }
