/* 从天然地形选址后再塑形。高程、热力场先于最终水系、群系、城镇与历史确定。 */
(function () {
    'use strict';
    const TAU = Math.PI * 2;

    interface Terrain {
        W: number;
        H: number;
        elev: Float32Array;
        minE: number;
        maxE: number;
    }
    interface MagicMap {
        W: number;
        cW: number;
        cH: number;
        f: number;
        fixedTerrain?: boolean;
        seed: number;
        surface: { zone: Uint8Array; strength: Uint8Array };
        tree?: { y: number; radius: number };
        sites: {
            x: number;
            y: number;
            metrics: { region: number; radius: number; phase: number; spin: number; manual?: boolean };
        }[];
    }
    interface ClimateGrid {
        T0ann: Float32Array;
        T0: Float32Array[];
        Ps: Float32Array[];
        monsoon: Float32Array[];
    }
    interface LandCover {
        biome: Uint8Array;
        veg: Uint8Array;
        snow: Uint8Array;
        Tann: Float32Array;
        Pann: Float32Array;
    }
    const G = globalThis as typeof globalThis & {
        Noise: { simplex3(seed: number): (x: number, y: number, z: number) => number };
        WorldTree: { sample(tree: MagicMap['tree'], x: number, y: number): { crown: number } | null };
        MagicRelief: { sculpt: typeof sculpt; climate: typeof climate; vegetation: typeof vegetation };
    };

    function sculpt(P: Terrain, M: MagicMap): void {
        if (M.fixedTerrain) return;
        const { W, H, elev } = P, { zone, strength } = M.surface;
        const noise = G.Noise.simplex3(M.seed ^ 0x4d4f5250);
        const ridged = (x: number) => (1 - Math.abs(x)) ** 3;
        const eyes = M.sites.filter(s => s.metrics.region === 1);
        const dx = TAU/W;
        let top = -Infinity, bottom = Infinity;
        for (let y = 0; y < H; y++) {
            const lat = dx * (y + .5), sin = Math.sin(lat), cos = Math.cos(lat);
            for (let x = 0; x < W; x++) {
                const i = y*W+x, id = zone[i], z = elev[i];
                if (id) {
                    const a = strength[i]/255;
                    if (id === 1) {
                        // 深渊处于原有洋盆内。涡壁上抬成断续的海底脊，涡心下切。
                        for (const eye of eyes) {
                            const { radius, phase, spin } = eye.metrics;
                            if (Math.abs(y+.5-eye.y)>1.8*radius) continue;
                            const d = (x+.5-eye.x)*dx, p = eye.y*dx;
                            const u = sin*Math.sin(d), v = Math.cos(p)*sin*Math.cos(d)-Math.sin(p)*cos;
                            if (!eye.metrics.manual && sin*Math.sin(p)*Math.cos(d)+cos*Math.cos(p)<.95) continue;
                            const r = Math.hypot(u,v)/(dx*radius);
                            if (r>1.6) continue;
                            const wall = Math.sin(2*(Math.atan2(v,u)+phase)+spin*12*r);
                            const bed = z - (10900+z)*.74*Math.exp(-7*r*r) + 630*wall*Math.min(1,r*4);
                            elev[i] = Math.max(-11400,Math.min(-125,z+a*(bed-z)));
                            break;
                        }
                    } else {
                        // 保持原有海岸：非海眼地貌仅塑形陆地，绝不把海床抬升成陆地。
                        if (z <= 0) {
                            if (elev[i]>top) top=elev[i];
                            if (elev[i]<bottom) bottom=elev[i];
                            continue;
                        }
                        // 球面噪声没有东西接缝。低频决定山体走向，高频决定山脊和沟谷。
                        const lon = (x+.5)*dx, u = sin*Math.cos(lon)*16, v = sin*Math.sin(lon)*16, w = cos*16;
                        const mass = noise(u,v,w);
                        const fold = noise(u*2.2+mass*.45,v*2.2+8,w*2.2);
                        const detail = noise(u*5.8,v*5.8+fold*.42,w*5.8);
                        const ribs = ridged(fold+.18*detail);
                        let dz = 0;
                        switch (id) {
                            case 2: // 玄武岩台地、火山脊和冷却熔沟
                                dz = 170+440*mass+730*ribs+130*detail-180*ridged(2*mass+.25*fold);
                                break;
                            case 3: // 冰穹顺原有谷地增厚，冰脊从冰盖上露出
                                dz = 270+270*mass+370*ribs+95*detail;
                                break;
                            case 4: dz = 85+635*ribs+150*detail; break;
                            case 5: dz = 50*fold+24*detail; break;
                            case 6: dz = -Math.min(1350,z*.81)*(.65+.35*ribs)+120*fold; break;
                            case 7: dz = -Math.min(105,z*.22)+16*detail; break;
                            case 8: dz = 145*mass+300*ribs+55*detail-90; break;
                            case 9: // 雾海山脉：连片抬升，窄脊间留出集水谷。
                                dz = 390+180*mass+880*ribs+95*detail;
                                break;
                            case 10: // 吞雨沙海：弯曲沙脊沿风蚀槽两侧堆积。
                                dz = 82*Math.cos(9*(fold+.2*mass)+.6*detail)+24*detail-Math.min(160,.45*z)*ribs;
                                break;
                            case 11: // 长春谷地：沿主谷下切，低地越近海面越浅。
                                dz = -Math.min(660,.62*z)*(.32+.58*ribs+.1*mass);
                                break;
                            case 12: // 雷鸣高原：岩块分级抬升，沿断裂切出峡谷。
                                dz = 750+250*Math.tanh(6*mass)-420*ribs+70*detail;
                                break;
                        }
                        // 保持原有海岸，地表径流由新坡度重新计算。
                        elev[i] = Math.max(Math.min(z,1),Math.min(9800,z+dz*a));
                    }
                }
                if (elev[i]>top) top=elev[i];
                if (elev[i]<bottom) bottom=elev[i];
            }
        }
        P.minE = Number.isFinite(bottom) ? bottom : 0;
        P.maxE = Number.isFinite(top) ? top : 0;
    }

    function climate(M: MagicMap, K: ClimateGrid): void {
        const { W, cW, cH, f, surface } = M;
        const { zone, strength } = surface;
        // 按实际覆盖比例分摊热量与降水。海拔递减率由最终气候分类统一计算。
        for (let y=0; y<cH; y++) for (let x=0; x<cW; x++) {
            let dt=0, dp=0, fog=0, spring=0, thunder=0;
            for (let j=0; j<f; j++) for (let k=0; k<f; k++) {
                const i=(y*f+j)*W+x*f+k, a=strength[i]/(255*f*f);
                if (M.tree && Math.abs(y*f-M.tree.y) < 2.5*M.tree.radius+f) {
                    const leaf = G.WorldTree.sample(M.tree,x*f+k,y*f+j);
                    if (leaf) {
                        // 林冠冷却林下空气，冠沿凝滴补水，茂密的冠心截留降水。
                        const cover = leaf.crown/(f*f);
                        dt -= 3.8*cover;
                        dp += (.38-.63*leaf.crown)*cover;
                    }
                }
                switch (zone[i]) {
                    case 2: dt+=a*14; dp-=a*.52; break;
                    // 霜寂冷源持续抽取显热。冷源核心在温暖季节也能积雪，边缘保留夏融。
                    case 3: dt-=a*38; dp+=a*.22; break;
                    case 4: dp-=a*.23; break;
                    case 5: dp+=a*.26; break;
                    case 7: dp+=a*.32; break;
                    case 9: dt-=a*2.8; dp+=a*.58; fog+=a*55; break;
                    case 10: dt+=a*6; dp-=a*.84; break;
                    case 11: spring+=a; dp+=a*.34; break;
                    case 12: thunder+=a; dt-=a*1.2; break;
                }
            }
            if (!dt && !dp && !fog && !spring && !thunder) continue;
            const i=y*cW+x;
            let annualChange=0;
            for (let s=0; s<4; s++) {
                // 以本地季温距平识别冷暖季，南北半球和季节滞后都随气候场变化。
                const anomaly=K.T0[s][i]-K.T0ann[i];
                const warming=dt+spring*(2-Math.max(-9,Math.min(3,.5*anomaly)));
                K.T0[s][i]+=warming;
                annualChange+=warming*.25;
                // 高原暖季的向岸风加强对流，冷干季水汽减弱；云岭雾滴另有凝结水。
                let rain=dp;
                if (thunder) {
                    const storm=Math.max(-1,Math.min(1,.1*anomaly+.16*K.monsoon[s][i]));
                    rain+=thunder*(.28+.8*storm);
                }
                K.Ps[s][i]=Math.max(0,K.Ps[s][i]*Math.max(0,1+rain)+fog);
            }
            K.T0ann[i]+=annualChange;
        }
    }

    function vegetation(M: MagicMap, Cl: LandCover): void {
        const {zone,strength}=M.surface;
        for (let i=0;i<zone.length;i++) {
            const id=zone[i];
            if (M.tree && Cl.biome[i]!==255 && !Cl.snow[i] && Math.abs((i/M.W|0)-M.tree.y)<M.tree.radius*1.5) {
                const leaf=G.WorldTree.sample(M.tree,i%M.W,i/M.W|0);
                if (leaf?.crown) Cl.veg[i]=Math.max(Cl.veg[i], Math.round(255*Math.min(1,leaf.crown*1.6)));
            }
            if (id<2 || Cl.biome[i]===255 || Cl.snow[i]===2) continue;
            const a=strength[i]/255;
            if (id===5 || id===7) Cl.veg[i]+=Math.round((255-Cl.veg[i])*a*(id===5 ? .84:.42));
            else if (id===9 || id===11 || id===12) {
                // 不跨越林线。云林与谷林受最终热量、水分约束，雷暴扰动维持开阔疏林。
                if (Cl.biome[i]===1 || Cl.biome[i]===12) continue;
                const growth=Math.max(0,Math.min(1,(Cl.Tann[i]-1)/9,Cl.Pann[i]/850));
                if (id===12) {
                    Cl.veg[i]=Math.round(Cl.veg[i]+a*.6*(160*growth-Cl.veg[i]));
                    if (a>.6 && growth>.45) Cl.biome[i]=14;
                } else {
                    Cl.veg[i]+=Math.round((255-Cl.veg[i])*a*growth*(id===9 ? .72 : .52));
                    if (id===9 && a>.55 && growth>.6) Cl.biome[i]=13;
                }
            }
            else {
                const loss=id===2 ? .98:id===3 ? .94:id===8 ? .64:id===10 ? .92:.8;
                Cl.veg[i]=Math.round(Cl.veg[i]*(1-a*loss));
                if (a>.65 && Cl.veg[i]<70) {
                    if (id===2 || id===4 || id===10) Cl.biome[i]=Cl.Tann[i]>=18?8:7;
                    if (id===3) Cl.biome[i]=1;
                    if (id===6 || id===8) Cl.biome[i]=12;
                }
            }
        }
    }
    G.MagicRelief={sculpt,climate,vegetation};
})();
