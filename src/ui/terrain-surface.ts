// The map remains in its native equirectangular grid. Screen units in the camera are CSS pixels.
interface TerrainRect {
    left: number;
    top: number;
    right: number;
    bottom: number;
}
interface TerrainField extends TerrainRect {
    w: number;
    h: number;
    pixels: Uint16Array;
    lake?: Uint8Array;
}
interface TerrainPose {
    width: number;
    height: number;
    cx: number;
    cy: number;
    scale: number;
    focal: number;
    cos: number;
    sin: number;
    tiltCos: number;
    tiltSin: number;
    lift: number;
    sea: number;
}
interface TerrainRenderer {
    gl: WebGL2RenderingContext;
    program: CityProgram;
    mods: SceneStyle | undefined;
    resume(): void;
    towns: TerrainSettlements;
    upload(field: TerrainField): void;
    setPaper(batch?: TerrainPaperBatch): void;
    paint(
        source: HTMLCanvasElement | null,
        rect: TerrainRect,
        camera: TerrainPose,
        lines: boolean,
        paper: boolean,
        dark: boolean,
        moving: boolean,
        region: string | null
    ): void;
    drawRoads(frame: TerrainRoadFrame, c: TerrainPose, r: TerrainRect, dark: boolean, spans: TerrainRoadBridge[]): void;
    dispose(): void;
}
(function (G) {
    'use strict';
    // A regular indexed mesh. gl_VertexID determines XY; the extra row on each edge
    // folds down to the cut face of the relief. No per-frame vertex uploads.
    const vertex = `#version 300 es
    precision highp float;
    uniform highp sampler2D dem;
    uniform vec4 grid, field, pose, spin, frame;
    uniform vec2 mesh, relief;
    out vec2 uv, descent;
    out float altitude, side, shade, air;
    ${terrainProjection}
    float meters(vec2 p){
        vec2 h=textureLod(dem,p,0.).rg;
        return dot(h,vec2(255.,65280.))-16384.;
    }
    float heightAt(vec2 p){
        float e=meters(p);
        return max(0.,e)+min(0.,e)*relief.y;
    }
    void main(){
        int width=int(mesh.x)+3;
        vec2 cell=vec2(gl_VertexID%width,gl_VertexID/width)-1.;
        vec2 bounded=clamp(cell,vec2(0.),mesh);
        uv=bounded/mesh;
        vec2 g=grid.xy+grid.zw*uv;
        vec2 p=(g-field.xy)/field.zw;
        altitude=meters(p);
        float elevation=heightAt(p);
        float z=elevation*relief.x;
        side=0.;
        if(any(notEqual(cell,bounded))){z=-frame.w;side=1.;}
        vec2 d=(g-pose.xy)*pose.z;
        gl_Position=projectTerrain(vec3(d,z),spin,vec3(frame.xy,pose.w));
        air=smoothstep(1.,1.72,gl_Position.w);
        // Stable light in world space. Filter the gradient over at least one height
        // sample, then test the horizon at three distances along the light ray.
        vec2 stepUV=grid.zw/(mesh*field.zw);
        vec2 delta=max(stepUV,vec2(.65)/vec2(textureSize(dem,0)));
        vec2 dx=vec2(delta.x,0.),dy=vec2(0.,delta.y);
        float l=heightAt(p-dx),r=heightAt(p+dx);
        float u=heightAt(p-dy),b=heightAt(p+dy);
        vec2 slope=vec2(l-r,u-b)*relief.x/(delta*field.zw*pose.z*2.);
        vec3 normal=normalize(vec3(slope*.75,1.));
        descent=normal.xy;
        float light=dot(normal,vec3(-.59,-.43,.683));
        vec2 ray=-delta*vec2(1.,.73);
        float len=length(ray*field.zw)*pose.z;
        float horizon=max((heightAt(p+ray*3.)-elevation)*.3333,
                      max((heightAt(p+ray*8.)-elevation)*.125,(heightAt(p+ray*18.)-elevation)*.05556));
        float shadow=smoothstep(.45,1.5,horizon*relief.x/len);
        float valley=clamp(((l+r+u+b)*.25-elevation)*relief.x/len,0.,1.);
        shade=(light-.683)*.52-.14*shadow-.1*valley;
    }`;
    const fragment = `#version 300 es
    precision highp float;
    uniform sampler2D atlas, realms;
    uniform vec4 style, landMod, seaMod;
    uniform float exposure, worldWidth;
    uniform vec2 realmSpan;
    uniform vec4 grid;
    uniform bool illustrated, enchanted;
    ${terrainInkGLSL}
    in vec2 uv, descent;
    in float altitude,side,shade,air;
    out vec4 color;
    float contour(float level){
        float s=max(fwidth(level),.00001);
        float delta=abs(fract(level+.5)-.5);
        return (1.-smoothstep(.05,.50,s))*(1.-smoothstep(.1,.85,delta/s));
    }
    float waterMask(vec3 ink){
        return smoothstep(-.012,.084,ink.b-ink.r)*(1.-smoothstep(.82,.955,ink.r));
    }
    // 逐格强度与平面图共用格心和经度环绕，局部高程瓦片切换时位置不变；显式按真实世界跨度归一化以兼容降采样纹理。
    float realmCoverage(){
        if(!enchanted) return 0.;
        vec2 pos=(grid.xy+uv*grid.zw)/realmSpan;
        return smoothstep(.04,.58,texture(realms,pos).r);
    }
    // Short tapered hachures follow the downslope vector. Jitter the four
    // nearest centres in map space so an orbit never rotates the brush marks.
    float hachures(vec2 p,vec2 axis,float pixel) {
        vec2 cell=floor(p);
        float ink=0.;
        for(int i=0;i<4;i++) {
            vec2 k=cell+vec2(i%2,i/2);
            vec2 jitter=vec2(pigment(k),pigment(k+37.));
            vec2 d=p-k-jitter*.58;
            float along=dot(d,axis)+.015;
            float crosswise=dot(d,vec2(-axis.y,axis.x))+.32*along*jitter.x;
            float radius=(.164+.11*jitter.y)*clamp(.83-along*1.42,.15,1.);
            float rim=max(abs(crosswise+.15*along*along)-radius,abs(along)-.43-.16*jitter.x);
            ink=max(ink,1.-smoothstep(-.035,.049+.62*pixel,rim));
        }
        return ink*(1.-smoothstep(.28,.78,pixel));
    }
    // Survey and painted relief use the same depth scale. Recolour open water
    // only. Ice, rivers and thematic colours are carried by the source atlas.
    vec3 seaInk(float depth) {
        vec3 shelf=mix(vec3(.645,.853,.781),vec3(.355,.699,.747),smoothstep(0.,450.,depth));
        return mix(shelf,vec3(.192,.445,.643),smoothstep(180.,4760.,depth));
    }
    // Stable pigment pools in map space. Heights are in metres, before vertical exaggeration.
    vec3 atlasWash(vec3 source,float line,float coverage) {
        vec2 pos=(grid.xy+uv*grid.zw)*(1024./worldWidth);
        pos.x=mod(pos.x,1024.);
        // 隐式屏幕导数与邻域纹理采样放在统一控制流顶部，严格满足 GLSL ES 3.00 / Metal 规范。
        float pixel=length(fwidth(pos));
        vec2 dx=.74*dFdx(uv),dy=.74*dFdy(uv);
        vec4 west=texture(atlas,uv-dx),east=texture(atlas,uv+dx);
        vec4 north=texture(atlas,uv-dy),south=texture(atlas,uv+dy);
        float keep=realmCoverage();
        float around=.25*(waterMask(west.rgb)+waterMask(east.rgb)+waterMask(north.rgb)+waterMask(south.rgb));
        float center=waterMask(source);
        float wet=mix(center,around,.42);
        float openSea=smoothstep(5.,150.,-altitude)*smoothstep(.80,.92,source.b);
        wet=mix(wet,1.,openSea);
        float margin=1.-.25*(west.a+east.a+north.a+south.a);
        float broad=wash(pos*.125);
        float broken=wash(pos*.54+broad*1.65);
        float bright=dot(source,vec3(.30,.55,.15));
        float depth=max(0.,-altitude);
        vec3 sea=seaInk(depth);
        float reef=1.-smoothstep(20.,122.+95.*pixel,abs(depth-116.+38.*broken));
        sea+=.028*broad+.016*broken+.22*(bright-.808)+.061*reef*(1.-smoothstep(.9,2.6,pixel));
        float channel=max(1.-smoothstep(.53,.745,bright),smoothstep(0.,175.,altitude));
        // 纯开阔海面（无岸线、无河流、无魔导覆盖）跳过陆地草地与双层 4-tap hachures 计算，逐像素数学等价。
        if(wet>=.999 && keep<=.001 && margin<=.001 && coverage<=.001) {
            if(channel>.001) {
                float fine=wash(pos*1.82+broken)*(1.-smoothstep(.32,1.13,pixel));
                float fleck=wash(pos*5.6)*(1.-smoothstep(.12,.42,pixel));
                float bloom=broad+.68*broken+.44*fine+.30*fleck;
                vec3 estuary=mix(vec3(.032,.184,.292),vec3(.251,.527,.539),smoothstep(.33,.76,bright));
                estuary=mix(estuary,vec3(.641,.791,.715)+.087*bloom,smoothstep(.55,.77,bright));
                sea=mix(sea,estuary,channel);
            }
            return sea+.113*paperTooth();
        }
        float fine=wash(pos*1.82+broken)*(1.-smoothstep(.32,1.13,pixel));
        float fleck=wash(pos*5.6)*(1.-smoothstep(.12,.42,pixel));
        float bloom=broad+.68*broken+.44*fine+.30*fleck;
        float h=altitude+clamp(altitude,0.,1160.)*.37*bloom;
        float slope=length(descent);
        float hills=smoothstep(.045,.38,slope)*smoothstep(48.,470.,altitude);
        float valley=smoothstep(.03,.145,source.g-source.r-.035*broken);
        // Patchy transparent washes leave dry paper along yellow uplands.
        float meadow=1.-smoothstep(5.,720.,h+224.*bloom);
        float green=clamp(.66*meadow+.24*valley+.38*broken+.17*fine-.10*broad,0.,1.);
        vec3 land=mix(vec3(.932,.892,.609),vec3(.713,.822,.402),smoothstep(.06,.73,green));
        land=mix(land,vec3(.265,.553,.269),smoothstep(.61,1.18,green-.08*bloom));
        land=mix(land,vec3(.964,.843,.631),smoothstep(820.,2030.,h));
        land=mix(land,vec3(.884,.558,.354),smoothstep(1540.,3490.,h));
        float snow=max(smoothstep(3670.,5390.,h),smoothstep(.75,.94,min(source.b,source.r)));
        land=mix(land,vec3(.996,.970,.873),snow);

        float stroke=bright-(.78-.24*smoothstep(1050.,3200.,h)+.36*snow);
        float light=shade+.62*stroke+.094*broken+.086*fine+.052*fleck;
        vec3 cool=mix(vec3(.059,.300,.272),vec3(.104,.249,.343),smoothstep(340.,1480.,h));
        // 平原（hills==0）或远景（pixel*0.67>=0.78）下 hachures 贡献恒为 0，直接跳过 2x4-tap 晕渲循环。
        float brush=0.;
        if(hills>.001 && pixel<1.18) {
            vec2 axis=descent/max(.0001,slope);
            vec2 offset=pos+vec2(broken,fine)*.26;
            brush=hachures(offset*.67,axis,pixel*.67);
            if(pixel<.44) brush+=.57*hachures(offset*1.83,axis,pixel*1.83);
        }
        float sideLight=smoothstep(-.12,.19,-light);
        float ink=.56*smoothstep(.012,.418,-light)+hills*(.065+.42*brush)*sideLight;
        land=mix(land,cool,clamp(ink,0.,.845));
        land=mix(land,vec3(1.,.968,.749),smoothstep(.05,.25,light)*(.53+.25*brush*hills));
        land+=vec3(.113,.082,.048)*bloom+.16*stroke;
        land=mix(land,cool,style.z*line*.67*smoothstep(18.,190.,altitude));

        vec3 estuary=mix(vec3(.032,.184,.292),vec3(.251,.527,.539),smoothstep(.33,.76,bright));
        estuary=mix(estuary,vec3(.641,.791,.715)+.087*bloom,smoothstep(.55,.77,bright));
        sea=mix(sea,estuary,channel);
        float flood=max(0.,margin-coverage)*(1.-wet);
        land=mix(land,vec3(.275,.515,.302)+.08*bloom,flood);
        float bank=smoothstep(.037,.34,abs(center-around))*(1.-openSea);
        vec3 tint=mix(mix(land,sea,wet),vec3(.053,.241,.291),bank*.80);
        float mark=max(1.-smoothstep(.21,.45,bright),smoothstep(.25,.46,source.r-source.g));
        tint=mix(tint,source,mark*(1.-wet));
        // 冰原、火原等沿用地表材质，保留三维明暗和笔触，最后再画河网。
        float reliefLight=.61*shade-.1*brush*hills*sideLight-style.z*line*.67;
        tint=mix(tint,source*(1.+reliefLight)+.03*bloom,keep);
        // Preserve fractional coverage on thin tributaries. Broad channels
        // darken towards the middle and take the local water colour at the mouth.
        float river=min(1.,mix(coverage,margin,.18)/.8);
        vec3 stream=mix(vec3(.296,.620,.680),vec3(.145,.459,.572),smoothstep(.19,.79,margin));
        stream+=.034*broken+.024*fine;
        stream=mix(stream,sea,wet*.86*(1.-keep));
        return mix(tint,stream,river)+.113*paperTooth();
    }
    void main(){
        vec4 texel=texture(atlas,uv);
        vec3 ink=texel.rgb;
        float level=altitude/style.x;
        float line=contour(level)*.11+contour(level*.25)*.15;
        float land=smoothstep(8.,180.,altitude);
        vec4 pigment=altitude>0. ? landMod : seaMod;
        vec3 paper;
        if(illustrated){
            paper=atlasWash(ink,line,1.-texel.a);
            paper=mix(paper,pigment.rgb*(.38+.98*dot(paper,vec3(.30,.55,.15))),pigment.a);
        }else{
            // Preserve the atlas legend on thematic maps. The relief topic receives
            // warmer key light and cool ambient fill on slopes.
            if(style.y>.5){
                // Light survey paper on the terrain layer only. Retain blue waterways
                // and dark road strokes while softening the hypsometric base.
                float chroma=ink.b-max(ink.r,ink.g);
                float water=max(smoothstep(.01,.11,chroma),smoothstep(.07,.25,ink.b-ink.r));
                float ordinary=1.-realmCoverage();
                float mask=ordinary*(1.-water)*smoothstep(.21,.54,dot(ink,vec3(.3,.55,.15)));
                vec3 reliefInk=mix(vec3(.97,.96,.94),vec3(.91,.762,.589),smoothstep(.035,.51,abs(shade)));
                reliefInk*=.84+.16*dot(ink,vec3(.3,.55,.15));
                ink=mix(ink,reliefInk,.9*mask);
                float ocean=water*smoothstep(0.,80.,-altitude)*(1.-smoothstep(.68,.90,ink.r));
                ink=mix(ink,seaInk(-altitude),ordinary*ocean*.62);
            }
            ink=mix(ink,pigment.rgb*(.38+.98*dot(ink,vec3(.30,.55,.15))),pigment.a);
            float strength=mix(.67,.88,style.y);
            vec3 light=mix(vec3(.76,.86,1.),vec3(1.,.94,.82),smoothstep(-.55,.06,shade));
            paper=ink*(1.+strength*max(-.63,shade));
            paper+=max(-shade,0.)*vec3(.012,.025,.052);
            paper+=max(shade,0.)*light*.23;
            paper=mix(paper,paper*light,land*.22*style.y);
            paper*=(1.-line*land*style.z);
        }
        paper*=1.+exposure;
        vec3 haze=mix(vec3(.92,.91,.88),vec3(.12,.15,.16),style.w);
        paper=mix(paper,haze,air*.33);
        vec3 edge=mix(vec3(.45,.39,.30),vec3(.12,.14,.16),style.w);
        float band=.04*sin(side*25.);
        color=vec4(mix(paper,edge+band+.1*(1.-side),smoothstep(.0,.06,side)),1.);
    }`;

    function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
        const p = gl.createProgram()!;
        for (const [type, source] of [
            [gl.VERTEX_SHADER, vs],
            [gl.FRAGMENT_SHADER, fs]
        ] as const) {
            const shader = gl.createShader(type)!;
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(p, shader);
            gl.deleteShader(shader);
        }
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
            const reason =
                gl
                    .getAttachedShaders(p)
                    ?.map((s) => gl.getShaderInfoLog(s))
                    .join(' ')
                    .trim() || gl.getProgramInfoLog(p);
            gl.deleteProgram(p);
            throw new Error('三维地形着色器不可用 ' + reason);
        }
        gl.useProgram(p);
        return p;
    }
    function createSurface(
        cv: HTMLCanvasElement,
        compact: boolean,
        world: TerrainSociety & { magic?: { strength?: Uint8Array } | null }
    ): TerrainRenderer {
        const context = cv.getContext('webgl2', {
            antialias: !compact,
            depth: true,
            alpha: true,
            powerPreference: 'low-power'
        });
        if (!context) throw new Error('三维地形需要 WebGL 2，请开启浏览器硬件加速');
        const gl = context;
        const mods = SceneMods.create(world.modVisuals);
        const compile: CityProgram = (vs,fs) => program(gl,vs,fs);
        const material = (key:string) => {
            const draw = mods?.paint(gl,compile,key) ?? compile;
            return (_gl:WebGL2RenderingContext,vs:string,fs:string) => draw(vs,fs);
        };
        let townProg: WebGLProgram | undefined;
        let solidProg: WebGLProgram | undefined;
        let towns: TerrainSettlements | undefined;
        let roads: ReturnType<typeof TerrainRoads.create> | undefined;
        let p: WebGLProgram | undefined;
        let surface: WebGLTexture | null = null;
        let color: WebGLTexture | null = null;
        let realms: WebGLTexture | null = null;
        let indices: WebGLBuffer | null = null;
        let uniforms: {
            grid: WebGLUniformLocation | null;
            field: WebGLUniformLocation | null;
            pose: WebGLUniformLocation | null;
            spin: WebGLUniformLocation | null;
            frame: WebGLUniformLocation | null;
            mesh: WebGLUniformLocation | null;
            relief: WebGLUniformLocation | null;
            landMod: WebGLUniformLocation | null;
            seaMod: WebGLUniformLocation | null;
            exposure: WebGLUniformLocation | null;
            illustrated: WebGLUniformLocation | null;
            style: WebGLUniformLocation | null;
        };
        try {
            townProg = program(gl, terrainTownVertex, terrainTownFragment);
            solidProg = program(gl, terrainSolidVertex, terrainSolidFragment);
            towns = new TerrainSettlements(
                gl,
                townProg,
                solidProg,
                compact,
                world,
                mods
            );
            townProg = solidProg = undefined;
            roads = TerrainRoads.create(gl, material('roads'), compact, world.W);
            p = program(gl, vertex, fragment);
            const loc = (k: string) => gl.getUniformLocation(p!, k);
            uniforms = {
                grid: loc('grid'),
                field: loc('field'),
                pose: loc('pose'),
                spin: loc('spin'),
                frame: loc('frame'),
                mesh: loc('mesh'),
                relief: loc('relief'),
                landMod: loc('landMod'), seaMod: loc('seaMod'), exposure: loc('exposure'),
                illustrated: loc('illustrated'),
                style: loc('style')
            };
            gl.uniform1f(loc('worldWidth'), world.W);
            surface = gl.createTexture();
            color = gl.createTexture();
            const strength = world.magic?.strength;
            if (strength) realms = gl.createTexture();
            gl.uniform1i(loc('enchanted'), Number(!!realms));
            const realmH = strength ? Math.max(1, Math.floor(strength.length / Math.max(1, world.W))) : Math.max(1, Math.floor(world.W / 2));
            gl.uniform2f(loc('realmSpan'), Math.max(1, world.W), realmH);
            indices = gl.createBuffer();
            gl.bindVertexArray(null);
            gl.enable(gl.DEPTH_TEST);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
            gl.clearColor(0, 0, 0, 0);
            const maxTex = Math.max(2048, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096);
            const downsampleU8 = (src: Uint8Array, sw: number, sh: number): { data: Uint8Array; w: number; h: number } => {
                if (sw <= maxTex && sh <= maxTex) return { data: src, w: sw, h: sh };
                const ratio = Math.min(maxTex / sw, maxTex / sh);
                const dw = Math.max(2, Math.floor(sw * ratio));
                const dh = Math.max(2, Math.floor(sh * ratio));
                const out = new Uint8Array(dw * dh);
                for (let y = 0; y < dh; y++) {
                    const sy = Math.min(sh - 1, Math.floor(((y + 0.5) * sh) / dh));
                    const sRow = sy * sw;
                    const dRow = y * dw;
                    for (let x = 0; x < dw; x++) {
                        const sx = Math.min(sw - 1, Math.floor(((x + 0.5) * sw) / dw));
                        out[dRow + x] = src[sRow + sx];
                    }
                }
                return { data: out, w: dw, h: dh };
            };
            for (const [unit, tex, name] of [
                [0, surface, 'dem'],
                [1, color, 'atlas'],
                [5, realms, 'realms'] // 2–4 分别供聚落、道路和纸面插画使用。
            ] as const) {
                if (!tex) continue;
                gl.activeTexture(gl.TEXTURE0 + unit);
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, tex === realms ? gl.REPEAT : gl.CLAMP_TO_EDGE);
                gl.uniform1i(loc(name), unit);
                if (tex === realms && strength) {
                    const fitted = downsampleU8(strength, world.W, Math.floor(strength.length / world.W));
                    gl.texImage2D(
                        gl.TEXTURE_2D, 0, gl.R8, fitted.w, fitted.h, 0, gl.RED, gl.UNSIGNED_BYTE, fitted.data
                    );
                }
            }
        } catch (error) {
            if (indices) gl.deleteBuffer(indices);
            if (surface) gl.deleteTexture(surface);
            if (color) gl.deleteTexture(color);
            if (realms) gl.deleteTexture(realms);
            if (p) gl.deleteProgram(p);
            if (townProg) gl.deleteProgram(townProg);
            if (solidProg) gl.deleteProgram(solidProg);
            roads?.dispose();
            towns?.dispose();
            throw error;
        }
        const townsRef = towns;
        const roadsRef = roads;
        const pRef = p;
        let field: TerrainField;
        let cards: ReturnType<typeof TerrainPaper.create> | undefined;
        let cols = 0,
            rows = 0,
            count = 0;
        let demW = 0,
            demH = 0,
            colorW = 0,
            colorH = 0;
        // 缓存运动态与静止态常用的网格索引缓冲（最多 4 槽 LRU），避免拖动↔静止切换反复分配上传大 Uint32Array。
        const meshCache = new Map<string, { ibo: WebGLBuffer; count: number; cols: number; rows: number }>();
        let activeIbo: WebGLBuffer | null = indices;
        function tessellate(nx: number, ny: number) {
            if (cols === nx && rows === ny) return;
            cols = nx;
            rows = ny;
            const key = nx + 'x' + ny;
            const hit = meshCache.get(key);
            if (hit) {
                meshCache.delete(key);
                meshCache.set(key, hit);
                activeIbo = hit.ibo;
                count = hit.count;
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, hit.ibo);
                gl.uniform2f(uniforms.mesh, nx, ny);
                return;
            }
            const w = nx + 3;
            // Fixed primitive restart is always enabled in WebGL 2.
            const ix = new Uint32Array((w * 2 + 1) * (ny + 2));
            let i = 0;
            for (let y = 0; y < ny + 2; y++) {
                for (let x = 0; x < w; x++) {
                    ix[i++] = y * w + x;
                    ix[i++] = (y + 1) * w + x;
                }
                ix[i++] = 0xffffffff;
            }
            count = i;
            let ibo: WebGLBuffer;
            if (meshCache.size === 0 && indices) {
                ibo = indices;
            } else if (meshCache.size >= 4) {
                const oldestKey = meshCache.keys().next().value!;
                const oldest = meshCache.get(oldestKey)!;
                meshCache.delete(oldestKey);
                ibo = oldest.ibo;
            } else {
                ibo = gl.createBuffer()!;
            }
            activeIbo = ibo;
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
            meshCache.set(key, { ibo, count, cols: nx, rows: ny });
            gl.uniform2f(uniforms.mesh, nx, ny);
        }
        return {
            towns: townsRef,
            gl,
            mods,
            program: compile,
            resume() {
                gl.bindVertexArray(null);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, activeIbo);
                if (realms) {
                    gl.activeTexture(gl.TEXTURE5);
                    gl.bindTexture(gl.TEXTURE_2D, realms);
                }
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, surface);
                gl.activeTexture(gl.TEXTURE1);
                gl.bindTexture(gl.TEXTURE_2D, color);
                gl.enable(gl.DEPTH_TEST);
                gl.depthMask(true);
                gl.disable(gl.BLEND);
                gl.clearColor(0, 0, 0, 0);
            },
            setPaper(batch) {
                if (!batch?.items.length) {
                    cards?.dispose();
                    cards = undefined;
                    return;
                }
                cards ??= TerrainPaper.create(gl, material('paper'), compact, mods?.scale('treeSize'));
                cards.upload(batch);
            },
            upload(f) {
                field = f;
                townsRef.setField(f);
                gl.useProgram(pRef);
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, surface);
                gl.texParameteri(
                    gl.TEXTURE_2D,
                    gl.TEXTURE_WRAP_S,
                    f.left === 0 && f.right === f.w ? gl.REPEAT : gl.CLAMP_TO_EDGE
                );
                const maxDem = Math.max(2048, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096);
                let upW = f.w,
                    upH = f.h,
                    upPixels = f.pixels;
                if (upW > maxDem || upH > maxDem) {
                    const ratio = Math.min(maxDem / upW, maxDem / upH);
                    const dw = Math.max(2, Math.floor(upW * ratio));
                    const dh = Math.max(2, Math.floor(upH * ratio));
                    const scaled = new Uint16Array(dw * dh);
                    for (let y = 0; y < dh; y++) {
                        const sy = Math.min(upH - 1, Math.floor(((y + 0.5) * upH) / dh));
                        const sRow = sy * upW;
                        const dRow = y * dw;
                        for (let x = 0; x < dw; x++) {
                            const sx = Math.min(upW - 1, Math.floor(((x + 0.5) * upW) / dw));
                            scaled[dRow + x] = upPixels[sRow + sx];
                        }
                    }
                    upPixels = scaled;
                    upW = dw;
                    upH = dh;
                }
                const bytes = new Uint8Array(upPixels.buffer, upPixels.byteOffset, upPixels.byteLength);
                if (demW === upW && demH === upH) {
                    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, upW, upH, gl.RG, gl.UNSIGNED_BYTE, bytes);
                } else {
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, upW, upH, 0, gl.RG, gl.UNSIGNED_BYTE, bytes);
                    demW = upW;
                    demH = upH;
                }
                gl.uniform4f(uniforms.field, f.left, f.top, f.right - f.left, f.bottom - f.top);
            },
            paint(source, r, c, lines, paper, dark, moving, region) {
                const w = r.right - r.left,
                    h = r.bottom - r.top;
                if (!(w > 1e-6 && h > 1e-6 && c.width > 0 && c.height > 0)) return;
                gl.useProgram(pRef);
                if (source) {
                    gl.activeTexture(gl.TEXTURE1);
                    gl.bindTexture(gl.TEXTURE_2D, color);
                    if (colorW === source.width && colorH === source.height) {
                        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
                    } else {
                        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
                        colorW = source.width;
                        colorH = source.height;
                    }
                }
                const pixels = compact ? 1150000 : 2680000;
                const dpr = Math.min(devicePixelRatio, Math.sqrt(pixels / (c.width * c.height)), 1.6);
                const width = Math.max(1, Math.round(c.width * dpr)),
                    height = Math.max(1, Math.round(c.height * dpr));
                if (cv.width !== width || cv.height !== height) {
                    cv.width = width;
                    cv.height = height;
                    gl.viewport(0, 0, width, height);
                }
                const limit = (compact ? 110000 : 330000) * (moving ? 0.44 : 1);
                const density = Math.min(c.scale * 0.72, Math.sqrt(limit / (w * h)));
                tessellate(
                    Math.max(16, Math.ceil((w * density) / 16) * 16),
                    Math.max(16, Math.ceil((h * density) / 16) * 16)
                );
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, activeIbo);
                gl.uniform4f(uniforms.frame, c.width, c.height, 0, Math.max(10, c.sea * 11000 * c.lift + 6));
                if (mods) {
                    gl.uniform4f(uniforms.landMod, ...mods.tint(region ?? ''));
                    gl.uniform4f(uniforms.seaMod, ...mods.tint(region === 'ground' ? 'sea' : region ?? ''));
                    gl.uniform1f(uniforms.exposure, region ? mods.sun - 1 : 0);
                }
                gl.uniform1i(uniforms.illustrated, Number(region === 'ground' && !paper));
                gl.uniform4f(uniforms.grid, r.left, r.top, w, h);
                gl.uniform4f(uniforms.pose, c.cx, c.cy, c.scale, c.focal);
                gl.uniform4f(uniforms.spin, c.cos, c.sin, c.tiltCos, c.tiltSin);
                gl.uniform2f(uniforms.relief, c.lift, c.sea);
                gl.uniform4f(
                    uniforms.style,
                    c.lift < 0.009 ? 1000 : c.lift < 0.02 ? 500 : 250,
                    paper ? 1 : 0,
                    lines ? 1 : 0,
                    dark ? 1 : 0
                );
                townsRef.setGrid(r, cols, rows);
                gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
                gl.drawElements(gl.TRIANGLE_STRIP, count, gl.UNSIGNED_INT, 0);
                cards?.draw(c, r, field, cols, rows);
            },
            drawRoads(frame, c, r, dark, spans) {
                roadsRef.draw(frame, c, r, field, cols, rows, dark, spans);
            },
            dispose() {
                cards?.dispose();
                roadsRef.dispose();
                townsRef.dispose();
                const deleted = new Set<WebGLBuffer>();
                for (const entry of meshCache.values()) {
                    gl.deleteBuffer(entry.ibo);
                    deleted.add(entry.ibo);
                }
                meshCache.clear();
                if (indices && !deleted.has(indices)) gl.deleteBuffer(indices);
                gl.deleteTexture(surface);
                gl.deleteTexture(color);
                gl.deleteTexture(realms);
                gl.deleteProgram(pRef);
                gl.bindVertexArray(null);
                cv.width = cv.height = 1;
                gl.getExtension('WEBGL_lose_context')?.loseContext();
            }
        };
    }
    Object.assign(G, { createTerrainSurface: createSurface });
})(globalThis);
