/* 以米为坐标在工作线程补绘当前视野。底色、熔岩范围和水域继承区域网格，
   细节在平移后仍采样同一片岩面。河床、林冠、农田和道路在此层上方绘制。 */
self.RegionTexture = (() => {
    'use strict';
    const sat = x => Math.max(0,Math.min(1,x));
    function draw(data,cam,noise2) {
        const {res,half,colors,ember,wet,seed,angle}=data;
        const {cx,cy,w,h,s,dpr}=cam;
        const rift=data.rift, mask=rift?.mask;
        const fault=rift && self.RegionNaturals.riftField(noise2(rift.seed),rift.heading,rift.x,rift.y);
        const scale=Math.min(dpr,Math.sqrt(2050000/Math.max(1,w*h)));
        const width=Math.max(1,Math.ceil(w*scale)), height=Math.max(1,Math.ceil(h*scale));
        const surface=new OffscreenCanvas(width,height), c=surface.getContext('2d',{willReadFrequently:true});
        const image=c.createImageData(width,height), out=image.data;
        const dx=w/(s*width), dy=h/(s*height), grid=res/(2*half);
        const x0=cx-w/(2*s), y0=cy-h/(2*s);
        const noise=noise2(seed), ca=Math.cos(angle),sa=Math.sin(angle);
        // 由粗到细。高频坡面用相邻采样的高差做西北向光照，细于像素的纹理不再叠加。
        const top=new Float32Array(width);
        const step=Math.max(1,dx), level=2**Math.floor(Math.log2(step));
        const gain=sat(2-step/level), light=19/Math.pow(step/12,.62);
        const warp=sat(60/step-1), detail=sat(23/step-1);
        for(let j=0;j<height;j++) {
            const y=y0+(j+.5)*dy;
            const iy=Math.max(0,Math.min(res-1.001,(y+half)*grid-.5)), row=iy|0, b=iy-row;
            let left=0;
            for(let i=0,p=j*width*4;i<width;i++,p+=4) {
                const x=x0+(i+.5)*dx;
                const ix=Math.max(0,Math.min(res-1.001,(x+half)*grid-.5)), a=ix-(ix|0), k=(ix|0)+row*res;
                const c0=(1-a)*(1-b),c1=a*(1-b),c2=b*(1-a),c3=a*b;
                const dry=1-wet[k]*c0-wet[k+1]*c1-wet[k+res]*c2-wet[k+res+1]*c3;
                const heat=ember ? (ember[k]*c0+ember[k+1]*c1+ember[k+res]*c2+ember[k+res+1]*c3)/255 : 0;
                const u=ca*x+sa*y,v=ca*y-sa*x;
                const flow=noise(u/1430+31,v/946-13);
                const fold=noise((u+.62*v)/460,v/352+flow*.6);
                const bed=noise((u-.71*v)/194+fold*.48,(v+.36*u)/147+.27*flow);
                const rock=noise((u+.46*v)/68+.37*bed,(v-.52*u)/57+.32*fold);
                const chip=warp*noise((u-.68*v)/27,(v+.71*u)/22+.4*rock);
                const grit=noise(u/(2.6*level),v/(2.6*level))*(1-gain)+noise(u/(1.3*level),v/(1.3*level))*gain;
                const ridge=Math.abs(.43*fold+.76*bed+.29*rock+.11*chip);
                const z=2.4*fold+bed*.84-1.33*ridge+.46*rock+.22*chip+.14*detail*grit;
                const relief=(i && j) ? z*2-left-top[i] : 0;
                left=top[i]=z;
                const lit=Math.max(-38,Math.min(38,relief*light));
                let shade=(lit+bed*5+rock*4+grit*7+chip*3)*(.12+.88*dry)*(.79+1.38*heat);
                let red=0,green=0,blue=0;
                if(heat>.012 && dry>.3) {
                    // 顺熔流带弯折的张裂和斜交节理。只有局部新鲜断面发亮，边缘是冷却的岩壳。
                    const curl=fold*135+bed*49+rock*19+chip*7+grit*3;
                    const joint=noise((u-.7*v+curl)/507,(v+.58*u+curl)/319+17);
                    const lava=noise(u/1030+12+.29*fold,(v+curl)/412+.6*flow);
                    const pressure=sat(.38+.95*flow+.72*fold+.39*rock+.23*grit);
                    const spread=Math.min(Math.abs(lava)*330, Math.abs(joint)*490+10*(1-pressure));
                    const w=2.3+pressure*9;
                    const fissure=sat((w+step*.49-spread)/Math.max(2,step))*pressure;
                    const glow=w*w/(w*w+spread*spread)*pressure;
                    const rim=sat(1-Math.abs(spread-w*1.7)/27);
                    const f=heat*sat(2*dry-.85);
                    shade+=f*(-22*rim+11*rock-6);
                    red=f*(174*fissure+85*glow);
                    green=f*(91*fissure+17*glow);
                    blue=f*(28*fissure-7*glow);
                }
                const q=k*4,r=q+res*4;
                out[p]=c0*colors[q]+c1*colors[q+4]+c2*colors[r]+c3*colors[r+4]+shade+red;
                out[p+1]=c0*colors[q+1]+c1*colors[q+5]+c2*colors[r+1]+c3*colors[r+5]+shade+green;
                out[p+2]=c0*colors[q+2]+c1*colors[q+6]+c2*colors[r+2]+c3*colors[r+6]+shade+blue;
                if(fault && dry>.5) {
                    const strength=mask[k]*c0+mask[k+1]*c1+mask[k+res]*c2+mask[k+res+1]*c3;
                    const ledge=strength>1 && fault(x,y,step);
                    if(ledge) {
                        const f=ledge.mix*strength/255*sat(2*dry-1);
                        const dust=(7*grit+4*rock+lit*.24)*(1-.72*ledge.cut);
                        out[p]+=(ledge.r+dust-out[p])*f;
                        out[p+1]+=(ledge.g+dust-out[p+1])*f;
                        out[p+2]+=(ledge.b+dust-out[p+2])*f;
                    }
                }
                out[p+3]=255;
            }
        }
        c.putImageData(image,0,0);
        return surface.transferToImageBitmap();
    }
    return {draw};
})();

