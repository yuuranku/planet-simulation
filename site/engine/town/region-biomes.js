/* 城郊地表纹理。坐标和波长均以米计，只改变地表底色，不增加聚落、作物或水道。 */
self.RegionBiomes = (() => {
    'use strict';
    const sat = x => Math.max(0, Math.min(1, x));
    const fade = (a,b,x) => {
        const t = sat((x-a)/(b-a));
        return t*t*(3-2*t);
    };
    // 依世界高程场生成半干旱台地的次级分水岭。支沟在同一坡面汇入主槽，
    // 只雕刻干谷，水面与常流河的位置仍由世界水系提供。
    function dryRelief(region,noise,seed,tools) {
        const cl=region.climate;
        if(cl.precipMm>420 || [0,1].includes(cl.biome))return null;
        const dryPlain=(cl.biome===7 || cl.biome===8) && cl.precipMm<160;
        const angle=tools.rng(tools.hash32(seed,'strike'))()*Math.PI;
        const c=Math.cos(angle),s=Math.sin(angle);
        return (x,y,h)=>{
            const u=(x*c+y*s)/3100,v=(y*c-x*s)/4200;
            const bend=.26*noise(u*1.7+5,v*1.6-3)+.063*noise(u*5,v*4);
            const a=u+bend, b=v+noise(u-3,v+8)*.35;
            const spine=noise(a-44,b+21);
            const feeder=noise(a*2.75+6,b*2.5+spine);
            const cut=Math.abs(spine+.18*feeder+.052*noise(a*9,b*9));
            const ridges=fade(-.62,.52,noise(u*.5+25,v*.7+12));
            const fold=1-Math.abs(feeder+.14*noise(a*6,b*8));
            const relief=(dryPlain ? .18:.52)+.52*fade(700,2750,h);
            return relief*(.28+.72*ridges)*(144*Math.sqrt(cut+.012)-78+
                59*(fold-.6)*fade(.02,.41,cut)+16*noise(a*8,b*11));
        };
    }
    function paint({region,state,tools,upland,terrain,forest,wet,open,unit,res,noise,seed,art,
                    image,suitable,roadDist,waterDist,snowline,arid}) {
        const {zone,cover} = state.skeleton.landscape;
        const {half,n,cell} = region.frame, {biome} = region.climate;
        const icecap = cover==='ice' || biome===0;
        const tundra = biome===1 || cover==='tundra';
        const desert = cover==='desert' || zone==='desert' || biome===7 || biome===8;
        const steppe = zone==='steppe' || cover==='grassland' || cover==='savanna' || biome===14;
        const alpine = cover==='alpine' || biome===12;
        const wind = tools.rng(tools.hash32(seed,'dune-axis'))() * Math.PI;
        const cs = Math.cos(wind), sn = Math.sin(wind);
        const sandScale = Math.max(260,3.6*unit), detailScale = Math.max(78,1.6*unit);
        const broad = Math.max(3,Math.round(440/unit)), broadY = broad*res;
        const pixels = image.data;
        // 用与地形同一取样网格的湿地强度。栅格内插消除块状边界。
        const marsh = region.wetland;
        const hasMarsh = marsh.some(v=>v>.08);
        const green = art.forest[1]-art.forest[0];
        const meadow = steppe || tundra ? 1 : .42;
        for (let j=broad;j<res-broad;j++) {
            const y=(j+.5)*unit-half;
            const gy=(y+half)/cell, row=Math.floor(gy), fy=gy-row;
            for (let i=broad,k=j*res+i;i<res-broad;i++,k++) {
                if (wet[k] || open[k] || suitable[k] || forest[k]>.85) continue;
                const x=(i+.5)*unit-half, h=terrain[k];
                // 避开原有田林、路面与河岸，也在城图覆盖范围内逐渐收笔。
                const blend = (1-fade(.12,.85,forest[k])) * fade(4,unit*1.35,roadDist[k]) *
                    fade(.6*state.site.half,1.18*state.site.half,Math.max(Math.abs(x),Math.abs(y)));
                if (blend<.02) continue;
                const dx=(terrain[k+1]-terrain[k-1])/(2*unit);
                const dy=(terrain[k+res]-terrain[k-res])/(2*unit);
                const slope=Math.sqrt(dx*dx+dy*dy);
                // 中尺度地形位置指数区分凸脊和谷底，保留世界地形的起伏方向。
                const rise=h-(terrain[k-broad]+terrain[k+broad]+terrain[k-broadY]+terrain[k+broadY])*.25;
                const rock=fade(.036,.16,slope+.002*Math.abs(rise)+(alpine?.04:0));
                const ice=icecap ? 1 : fade(snowline-95,snowline+75,h);
                const shore=1-fade(40,510,waterDist[k]);
                const mass=noise(x/3600+31,y/3600-4);
                const patch=noise(x/980+17,y/980+14);
                const fine=noise(x/detailScale-8,y/detailScale+13);
                const drift=noise(x/346+27,y/346-27);
                let moisture=0;
                if(hasMarsh) {
                    const gx=(x+half)/cell, col=Math.floor(gx), fx=gx-col, q=row*n+col;
                    const a=marsh[q]+(marsh[q+1]-marsh[q])*fx;
                    const b=marsh[q+n]+(marsh[q+n+1]-marsh[q+n])*fx;
                    moisture=fade(.09,.67,a+(b-a)*fy+.08*drift+.045*fine);
                }
                const marshland=(1-ice)*(1-rock)*Math.max(moisture,shore*.36);
                const dry=(desert || arid && !tundra && !alpine) && ice<.7;
                let shade=2.3*drift+2.9*fine+Math.max(-6,Math.min(7,rise*.48));
                let red=0, greenTint=0, blue=0;
                if (dry) {
                    // 同一片沙海共享主风向。沙脊沿横风延伸，迎风坡较长，背风坡有窄阴影。
                    const sand=(1-rock)*(1-marshland)*(1-ice)*(1-shore)*
                        fade(-.42,.44,mass+.46*patch+.15*drift)*(desert?1:.54);
                    const u=(x*cs+y*sn)/sandScale, v=(y*cs-x*sn)/sandScale;
                    const wave=u+.54*patch+.22*drift+.95*mass;
                    const ridge=noise(wave,v*.34+12);
                    const edge=noise(wave+.26,v*.34+12)-ridge;
                    const crest=1-fade(.012,.20,Math.abs(ridge+.08*fine));
                    const lee=1-fade(.015,.38,Math.abs(ridge-.18+.06*fine));
                    const streak=noise(u*2.4+drift,v*.65+23);
                    shade+=sand*(crest*19-lee*12+edge*15+5*streak+3)
                        +mass*5+patch*4.2+drift*2;
                    // 砾漠与风蚀洼地的土色略灰。零星碎石由起伏和颗粒噪声共同决定。
                    const gravel=(1-sand)*fade(-.28,.69,-patch+drift*.6);
                    shade-=gravel*(6+19*fade(.38,.8,fine));
                    red+=6*sand-5*gravel;
                    greenTint+=3*sand-2*gravel;
                    blue-=5*sand-4*gravel;
                    if(upland) {
                        const valley=fade(1,15,-rise+.95*patch);
                        const talus=fade(.026,.116,slope)*fade(-.66,.27,patch+.66*mass);
                        const scrub=fade(.18,.82,patch+.58*mass+.31*drift+valley*.5);
                        const light=Math.max(-1,Math.min(1,(-dx-dy)*9));
                        const strata=Math.abs((h/32)-Math.round(h/32));
                        const ledge=(1-fade(.021,.13,strata))*talus;
                        const shale=fade(.16,.7,fine+.34*drift)*talus;
                        shade+=light*(16+24*talus)+6*drift+3*fine-16*ledge-16*shale+valley*12;
                        red+=6*talus-scrub*21-11*valley;
                        greenTint-=talus*7+scrub*7+3*valley;
                        blue+=talus*6-scrub*5-9*valley;
                    }
                } else if (ice<1) {
                    // 草甸沿低地与水源聚集，原有林冠留在上层。
                    const grass=(1-ice)*(1-rock)*meadow;
                    const lush=grass*(.57*mass+.54*patch+.36*drift+.66*shore-.024*rise);
                    shade+=grass*(3*patch+3*fine-10*fade(.6,.94,fine+.4*drift));
                    red-=lush*13;
                    greenTint+=lush*Math.min(6,green*.19);
                    blue+=lush*3;
                }
                if (marshland>.04) {
                    // 只在湿地、低平河岸表现断续草洲和细汊，不改变海湖轮廓。
                    const wash=noise(x/670+.44*patch,y/225+.76*mass)+.22*drift+.09*fine;
                    const channel=1-fade(.012,.145,Math.abs(wash));
                    shade+=marshland*(wash*8-5*channel);
                    red-=marshland*(18+18*channel);
                    greenTint+=marshland*(4+6*channel);
                    blue+=marshland*(11+22*channel);
                }
                if (rock>.015) {
                    // 裸岩纹理跟随坡向和实际高程，阴面保留深色岩缝。
                    const relief=Math.max(-1,Math.min(1,(dx+dy)*6));
                    const crag=fade(.24,.76,fine+.57*drift);
                    const interval=alpine?75:38;
                    const line=Math.abs(h/interval-Math.round(h/interval))*interval;
                    const contour=1-fade(.22,Math.min(interval*.32,.6+unit*slope*.57),line);
                    shade+=rock*(8*relief+9*drift+7*fine-15*crag-10*contour);
                    red-=rock*4;
                    blue+=rock*5;
                }
                if (ice>.03) {
                    const shear=noise(x/880+.35*drift,y/340+.52*patch)+.13*fine;
                    const crack=(1-fade(.009,.11,Math.abs(shear)))*fade(.06,.8,patch+.22*mass+rock*.4);
                    shade+=ice*(5*patch+3*drift-21*crack);
                    red-=ice*(6+10*crack);
                    greenTint-=ice*1.5;
                    blue+=ice*5;
                }
                const q=k*4;
                pixels[q]+=(shade+red)*blend;
                pixels[q+1]+=(shade+greenTint)*blend;
                pixels[q+2]+=(shade+blue)*blend;
            }
        }

    }
    // 复用城图等高线。每块保留一行一列公共样点，穿过相邻块的线在同一位置相接。
    function contours(terrain,wet,res,unit,tools) {
        const n=33, step=2, width=(n-1)*step, size=width*unit;
        const grid=new Float32Array(n*n), tiles=[];
        for(let j=0;j<res-1;j+=width)for(let i=0;i<res-1;i+=width) {
            let lo=Infinity,hi=-Infinity;
            for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
                const k=Math.min(res-1,j+y*step)*res+Math.min(res-1,i+x*step);
                const h=grid[y*n+x]=terrain[k];
                if(!wet[k]){lo=Math.min(lo,h);hi=Math.max(hi,h);}
            }
            const points=[];
            for(let level=Math.ceil(lo/40)*40;level<hi;level+=40) {
                for(const line of tools.marching(grid,n,level)){
                    let pen=false;
                    for(let k=0;k<line.length;k+=2) {
                        const u=line[k]*step,v=line[k+1]*step;
                        const wi=Math.max(0,Math.min(res-1,i+Math.round(u))), wj=Math.max(0,Math.min(res-1,j+Math.round(v)));
                        if(wet[wj*res+wi]){pen=false;continue;}
                        if(!pen)points.push(-1);
                        points.push(u*unit,v*unit);pen=true;
                    }
                }
            }
            if(points.length)tiles.push({x:(i+.5-res/2)*unit,y:(j+.5-res/2)*unit,size,points:new Float32Array(points)});
        }
        return tiles;
    }
    return {paint,dryRelief,contours};
})();
