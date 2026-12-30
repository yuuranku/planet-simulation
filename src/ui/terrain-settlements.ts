interface TerrainWonder {
    size?: {w:number;d:number;h:number};
    now?: string;
    id: string;
    proto: string;
}
interface TerrainSettlement {
    x: number;
    y: number;
    pop: number;
    tier: string;
    lib?: string;
    civ: number;
    capital?: number;
    seat?: number;
    type?: string;
}
interface TerrainSociety {
    modVisuals?: Readonly<Record<string,string>>;
    cfg: NameGenConfig;
    cultures: NameCulture[];
    cities: TerrainSettlement[];
    W: number;
}
interface TerrainPlacement {
    design: ReliefTown;
    x: number;
    y: number;
    radius: number;
    top: number;
    bottom: number;
    hidden: boolean;
    dx: number;
    dy: number;
    z: number;
    unit: number;
}

// Terrain, walls, gates and settlements all write the same perspective depth.
// Local XY is measured from the camera target to avoid precision loss at high zoom.
const terrainProjection = `
vec4 projectTerrain(vec3 p, vec4 spin, vec3 lens){
    vec2 q=vec2(dot(p.xy,vec2(spin.x,-spin.y)),dot(p.xy,spin.yx));
    float w=1.-(q.y*spin.w+p.z*spin.z)/lens.z;
    return vec4(2.*vec2(q.x,p.z*spin.w-q.y*spin.z)/lens.xy,w-.75,w);
}`;
// The print uses the same pigments at icon and street scales. Noise belongs to
// the map or mesh. Only the fine tooth of the paper stays in display pixels.
const terrainInkGLSL = `
float pigment(vec2 p) {
    vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z)-.5;
}
float wash(vec2 p) {
    vec2 i=floor(p), t=fract(p);
    t=t*t*(3.-2.*t);
    return mix(mix(pigment(i),pigment(i+vec2(1,0)),t.x),
               mix(pigment(i+vec2(0,1)),pigment(i+1.),t.x),t.y);
}

float paperTooth() {
    vec2 p=mod(gl_FragCoord.xy,4096.);
    // A few longer fibres break up the even digital stipple.
    return .78*pigment(floor(p))+.39*wash(p*vec2(.19,.43));
}
vec3 masonryInk(vec3 rgb) {
    float l=dot(rgb,vec3(.30,.55,.15));
    float vermilion=smoothstep(.075,.29,rgb.r-rgb.g)*(1.-smoothstep(.54,.88,l));
    float tile=smoothstep(.005,.103,max(rgb.b,rgb.g)-rgb.r);
    vec3 ink=vec3(.074,.166,.194), ivory=vec3(1.,.945,.742);
    vec3 stone=mix(ink,ivory,smoothstep(.008,.96,l));
    vec3 clay=mix(vec3(.527,.103,.068),vec3(1.,.458,.191),smoothstep(.12,.68,l));
    vec3 slate=mix(vec3(.050,.172,.216),vec3(.518,.694,.612),smoothstep(.08,.68,l));
    vec3 tint=mix(mix(stone,slate,tile),clay,vermilion);
    return mix(rgb,tint,.79)+.084*paperTooth();
}
vec3 printedMasonry(vec3 rgb, vec3 pos) {
    vec2 q=pos.xy+vec2(.34,-.71)*pos.z;
    float pixel=length(fwidth(q));
    float pool=wash(q*.33);
    float grain=wash(q*1.46+.74*pool)*(1.-smoothstep(.26,1.,pixel));
    // Local deposits and pale gaps in the wash. The wall grain climbs with its height.
    float stain=(pool+.57*grain)*(1.-smoothstep(1.,4.,pixel));
    vec3 tint=masonryInk(rgb);
    return mix(tint,vec3(.980,.875,.639),.17*smoothstep(.05,.55,stain))
           +vec3(.152,.138,.103)*stain;
}`;

// Shear along the terrain's fixed light direction. Each mesh keeps a small
// depth image in local space; its instances share it at every camera angle.
const terrainSun = `
vec3 sunlight(vec3 p){
    return vec3((p.xy+p.z*vec2(.59,.43)/.683+15.)/38.,(22.-p.z)/32.);
}`;

const terrainSolidVertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 paint;
uniform vec4 spin;
uniform vec3 lens;
uniform bool bake;
out vec3 ink;
${terrainProjection}
${terrainSun}
void main(){
    gl_Position=bake ? vec4(sunlight(vertex)*2.-1.,1.) : projectTerrain(vertex,spin,lens);
    ink=paint;
}`;
const terrainSolidFragment = `#version 300 es
precision highp float;
in vec3 ink;
uniform vec4 works;
${terrainInkGLSL}
out vec4 outputColor;
void main(){outputColor=vec4(mix(masonryInk(ink),works.rgb*(.38+.98*dot(ink,vec3(.30,.55,.15))),works.a),1.);}`;

// Roads and building foundations meet the same triangles, including during motion.
const terrainGround = `
uniform vec4 lattice, texels;
uniform vec2 relief;
uniform highp sampler2D dem;
float heightAt(vec2 cell){
    vec2 h=textureLod(dem,texels.xy+cell*texels.zw,0.).rg;
    float z=(dot(h,vec2(255.,65280.))-16384.)*relief.x;
    return max(z,0.)+min(z,0.)*relief.y;
}
float groundAt(vec2 xy){
    vec2 g=(xy-lattice.xy)/lattice.zw;
    vec2 i=floor(g),f=fract(g);
    if(f.x+f.y>1.){i+=1.;f-=1.;}
    vec2 d=sign(f);
    f=abs(f);
    return heightAt(i)*(1.-f.x-f.y)+heightAt(i+vec2(d.x,0.))*f.x+heightAt(i+vec2(0.,d.y))*f.y;
}`;

const terrainTownVertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 paint;
layout(location=2) in vec4 placement;
uniform vec4 spin;
uniform vec3 lens;
uniform highp int width;
uniform bool rooted;
out vec3 ink, local;
out float haze;
${terrainProjection}
${terrainGround}
void main(){
    vec3 origin=placement.xyz;
    float scale=placement.w;
    vec3 p;
    if(width>0){
        // Follow exactly the same grid and strip diagonal as the visible terrain.
        // Duplicate the end vertices to join successive rows with degenerate triangles.
        int row=gl_VertexID/width;
        int col=clamp(gl_VertexID%width-1,0,width-3);
        vec2 first=max(vec2(0.),floor((origin.xy-15.*scale-lattice.xy)/lattice.zw));
        vec2 cell=first+vec2(col/2,row+col%2);
        p=vec3(lattice.xy+cell*lattice.zw,heightAt(cell));
        ink=vec3(0.);
    }else{
        p=origin+vertex*scale;
        // The root fans and understory follow the actual triangle below each vertex.
        // Ease back into the rigid trunk above them. Buildings keep level roofs.
        if(rooted && vertex.z<5.){
            p.z+=(groundAt(p.xy)-origin.z)*(1.-smoothstep(1.65,5.,vertex.z));
        }else if(vertex.z<0.){
            p.z=min(p.z,groundAt(p.xy)-.2);
        }
        float tone=dot(paint,vec3(.28,.57,.15));
        ink=mix(vec3(tone)*vec3(1.025,1.,.955),paint,.84);
    }
    local=(p-origin)/scale;
    gl_Position=projectTerrain(p,spin,lens);
    if(width>0) gl_Position.z-=.000025*gl_Position.w;
    haze=smoothstep(1.,1.72,gl_Position.w);
}`;
const terrainTownFragment = `#version 300 es
precision highp float;
uniform highp sampler2DShadow sunDepth;
uniform vec2 sceneLight;
uniform float townRed;
uniform bool landform;
uniform bool rooted;
uniform highp int width;
in vec3 ink, local;
in float haze;
out vec4 outputColor;
${terrainSun}
${terrainInkGLSL}
float shade(vec3 s, float r){
    vec2 e=vec2(r,-r)/38.;
    return 1.-.25*(texture(sunDepth,s+vec3(e.xx,0.))+texture(sunDepth,s+vec3(e.xy,0.))
                 +texture(sunDepth,s+vec3(e.yx,0.))+texture(sunDepth,s+vec3(e.yy,0.)));
}
void main(){
    vec3 s=sunlight(local);
    if(width>0){
        if(s.z>=1. || min(s.x,s.y)<0. || max(s.x,s.y)>1.) discard;
        float shadowAmount=shade(s,.46);
        float contact=shade(vec3(sunlight(vec3(local.xy,0.)).xy,.68),.92);
        float alpha=(.31*shadowAmount+.14*contact)*(1.-haze*.4);
        if(rooted){
            // Soft contact under the roots stays separate from the long cast shadow.
            float edge=length(local.xy)+wash(local.xy*.53)*2.;
            alpha+=.34*(1.-smoothstep(3.,10.,edge))*(1.-alpha);
        }
        outputColor=vec4(.064,.142,.155,alpha*(1.+sceneLight.y));
    }else{
        // A small receiver bias keeps sunlit roof ridges clean at icon sizes.
        s.z-=.024;
        float shadow=shade(s,.16);
        vec3 pigment=landform ? ink+.028*paperTooth() : printedMasonry(ink,local);
        if(rooted && local.z>5. && ink.g>ink.r){
            vec2 uv=local.xy+local.z*vec2(.4,.83);
            float leaf=wash(uv*2.3)+.62*wash(uv*5.1);
            pigment+=vec3(.13,.16,.06)*leaf+vec3(.21,.16,.04)*smoothstep(.31,.7,leaf);
        }
        vec3 albedo=pigment*mix(vec3(1.03,1.01,.97),vec3(.77,.80,.87),shadow);
        // Red accents at atlas scale, with the masonry still visible below the roofline.
        float height=smoothstep(.12,1.85,local.z);
        float value=dot(albedo,vec3(.30,.55,.15));
        vec3 lacquer=mix(vec3(.56,.082,.057),vec3(1.,.253,.120),value);
        albedo=mix(albedo,lacquer,townRed*(.28+.72*height));
        albedo+=vec3(.021,.021,.012);
        outputColor=vec4(mix(albedo,vec3(.89,.88,.85),haze*.33)*(1.+sceneLight.x),1.);
    }
}`;

interface TerrainPlanMesh {
    vao: WebGLVertexArrayObject;
    buffer: WebGLBuffer;
    sunDepth: WebGLTexture;
    count: number;
}
// One immutable mesh and light map per template, one instance per visible settlement.
class TerrainSettlements {
    private readonly meshes = new Map<string, TerrainPlanMesh>();
    private readonly groups = new Map<string, { design: ReliefTown; fine: boolean; points: number[]; unit: number }>();
    private readonly instances: WebGLBuffer;
    private readonly engineering: WebGLBuffer;
    private instanceScratch = new Float32Array(256);
    private instanceCap = 0;
    private workCap = 0;
    private readonly workVAO: WebGLVertexArrayObject;
    private readonly shadowVAO: WebGLVertexArrayObject;
    private readonly baker: WebGLFramebuffer;
    private readonly forts = new WeakMap<{ x: number; y: number }, string>();
    private readonly spin: WebGLUniformLocation | null;
    private readonly lens: WebGLUniformLocation | null;
    private readonly workSpin: WebGLUniformLocation | null;
    private readonly workLens: WebGLUniformLocation | null;
    private readonly width: WebGLUniformLocation | null;
    private readonly rooted: WebGLUniformLocation | null;
    private readonly landform: WebGLUniformLocation | null;
    private readonly townRed: WebGLUniformLocation | null;
    private readonly bake: WebGLUniformLocation | null;
    private readonly lattice: WebGLUniformLocation | null;
    private readonly texels: WebGLUniformLocation | null;
    private readonly relief: WebGLUniformLocation | null;
    private readonly limit: number;
    private readonly traditions = new Map<string, string>();
    private readonly cultures: NameCulture[];
    private field!: TerrainField;
    private left = 0;
    private top = 0;
    private columns = 0;
    private rows = 0;
    private sx = 1;
    private sy = 1;
    private readonly gl: WebGL2RenderingContext;
    private readonly program: WebGLProgram;
    private readonly solid: WebGLProgram;
    private readonly world: TerrainSociety;
    private readonly mods: SceneStyle | undefined;
    constructor(
        gl: WebGL2RenderingContext,
        program: WebGLProgram,
        solid: WebGLProgram,
        compact: boolean,
        world: TerrainSociety,
        mods?: SceneStyle
    ) {
        this.gl = gl;
        this.program = program;
        this.solid = solid;
        this.world = world;
        this.mods = mods;
        this.workSpin = gl.getUniformLocation(solid, 'spin');
        this.workLens = gl.getUniformLocation(solid, 'lens');
        this.bake = gl.getUniformLocation(solid, 'bake');
        this.lattice = gl.getUniformLocation(program, 'lattice');
        this.texels = gl.getUniformLocation(program, 'texels');
        this.relief = gl.getUniformLocation(program, 'relief');
        this.width = gl.getUniformLocation(program, 'width');
        this.rooted = gl.getUniformLocation(program, 'rooted');
        this.landform = gl.getUniformLocation(program, 'landform');
        this.townRed = gl.getUniformLocation(program, 'townRed');
        if (mods) {
            gl.useProgram(solid);
            gl.uniform4f(gl.getUniformLocation(solid, 'works'), ...mods.tint('works'));
        }
        gl.useProgram(program);
        if (mods) gl.uniform2f(gl.getUniformLocation(program, 'sceneLight'), mods.sun - 1, mods.shadow - 1);
        gl.uniform1i(gl.getUniformLocation(program, 'sunDepth'), 2);
        gl.uniform1i(gl.getUniformLocation(program, 'dem'), 0);
        this.baker = gl.createFramebuffer()!;
        this.shadowVAO = gl.createVertexArray()!;
        this.instances = gl.createBuffer()!;
        gl.bindVertexArray(this.shadowVAO);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0);
        gl.vertexAttribDivisor(2, 1);
        this.engineering = gl.createBuffer()!;
        this.workVAO = gl.createVertexArray()!;
        gl.bindVertexArray(this.workVAO);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.engineering);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
        gl.bindVertexArray(null);
        this.spin = gl.getUniformLocation(program, 'spin');
        this.lens = gl.getUniformLocation(program, 'lens');
        this.limit = compact ? 32 : 72;
        this.cultures = world.cultures;
        const { NameGen } = globalThis as typeof globalThis & { NameGen: NameGenApi };
        for (const lib of NameGen.libraries(world.cfg)) {
            const details = lib['x'] as { city?: { tradition?: string } } | undefined;
            this.traditions.set(
                lib.id,
                chooseTradition({ id: lib.id, cat: lib.cat, style: lib['style'], plan: details?.city ?? null })
            );
        }
    }
    plan(ct: TerrainSettlement, port: boolean, override?: string): ReliefTown {
        const civ = this.cultures[ct.civ];
        const lib = ct.lib || civ?.libraryId || '';
        const tradition =
            override && Object.hasOwn(TRADITIONS, override)
                ? override
                : (this.traditions.get(lib) ?? chooseTradition({ id: lib, cat: civ?.subsistence }));
        // Use the population of the displayed year. A seat in a small polity
        // carries its standard without inheriting a metropolis's neighbourhoods.
        const rank =
            ct.pop >= 25000 || (ct.tier === 'metropolis' && ct.pop >= 10000)
                ? 4
                : ct.pop >= 10000
                  ? 3
                  : ct.pop >= 3000
                    ? 2
                    : ct.pop >= 1000
                      ? 1
                      : 0;
        const office = ct.capital !== undefined ? 'capital' : ct.seat !== undefined ? 'seat' : undefined;
        // Keep the same skyline when zooming, panning, changing themes or renaming a city.
        const seed = Math.imul(Math.floor(ct.x * 100), 73856093) ^ Math.imul(Math.floor(ct.y * 100), 19349663);
        return { tradition, rank, office, variant: (seed >>> 0) % 3, port };
    }
    fortTradition(f: { x: number; y: number }): string {
        const saved = this.forts.get(f);
        if (saved) return saved;
        const { W, cities } = this.world;
        let best = Infinity,
            tradition = 'east';
        for (const city of cities) {
            let x = city.x - f.x;
            x -= Math.round(x / W) * W;
            const distance = x * x + (city.y - f.y) ** 2;
            if (distance < best && city.pop > 0) {
                best = distance;
                tradition = this.plan(city, false).tradition;
            }
        }
        this.forts.set(f, tradition);
        return tradition;
    }
    add(p: TerrainPlacement) {
        const d = p.design;
        const fine = p.radius >= 10;
        const key = [d.tradition, d.rank, d.variant, +d.port, +fine, d.fort, d.office, d.deep, d.wonder, d.age, d.landform, d.formSeed,d.survey?.w,d.survey?.d,d.survey?.h,d.survey?.culture,d.survey?.quay].join('/');
        let g = this.groups.get(key);
        if (!g) {
            g = { design: d, fine, points: [], unit: 0 };
            this.groups.set(key, g);
        }
        g.unit = Math.max(g.unit, p.unit);
        g.points.push(p.dx, p.dy, p.z, p.unit);
    }
    private mesh(design: ReliefTown, fine: boolean): TerrainPlanMesh {
        const gl = this.gl;
        const verts = TerrainArchitecture.build(design, fine, this.mods);
        const vao = gl.createVertexArray()!,
            buffer = gl.createBuffer()!;
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
        const count = verts.length / 6;
        // A 64² 16-bit depth texture costs 8 KiB and is created only once per plan.
        const sunDepth = gl.createTexture()!;
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, sunDepth);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, 64, 64);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sunDepth, 0);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, count);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0);
        gl.vertexAttribDivisor(2, 1);
        return { vao, buffer, count, sunDepth };
    }
    private drop(key: string) {
        const m = this.meshes.get(key)!;
        this.gl.deleteVertexArray(m.vao);
        this.gl.deleteBuffer(m.buffer);
        this.gl.deleteTexture(m.sunDepth);
        this.meshes.delete(key);
    }
    setField(f: TerrainField) {
        this.field = f;
    }
    setGrid(r: TerrainRect, columns: number, rows: number) {
        this.left = r.left;
        this.top = r.top;
        this.columns = columns;
        this.rows = rows;
        this.sx = (r.right - r.left) / columns;
        this.sy = (r.bottom - r.top) / rows;
    }
    // Same diagonal as the indexed terrain strip, including its coarser moving mesh.
    ground(x: number, y: number, sample: (x: number, y: number) => number) {
        const u = (x - this.left) / this.sx,
            v = (y - this.top) / this.sy;
        const sign = u - Math.floor(u) + (v - Math.floor(v)) > 1 ? -1 : 1;
        const i = sign === 1 ? Math.floor(u) : Math.ceil(u),
            j = sign === 1 ? Math.floor(v) : Math.ceil(v);
        const a = this.left + i * this.sx,
            b = this.top + j * this.sy;
        const fx = Math.abs(u - i),
            fy = Math.abs(v - j);
        return (1 - fx - fy) * sample(a, b) + fx * sample(a + sign * this.sx, b) + fy * sample(a, b + sign * this.sy);
    }
    draw(c: TerrainPose, works: Float32Array | null, illustrated: boolean) {
        if (!this.groups.size && !works?.length) return;
        const gl = this.gl;
        gl.useProgram(this.solid);
        if (works?.length) {
            gl.uniform1i(this.bake, 0);
            gl.uniform4f(this.workSpin, c.cos, c.sin, c.tiltCos, c.tiltSin);
            gl.uniform3f(this.workLens, c.width, c.height, c.focal);
            gl.bindVertexArray(this.workVAO);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.engineering);
            if (works.byteLength <= this.workCap) {
                gl.bufferSubData(gl.ARRAY_BUFFER, 0, works);
            } else {
                const cap = Math.max(works.byteLength, this.workCap * 2, 16384);
                gl.bufferData(gl.ARRAY_BUFFER, cap, gl.STREAM_DRAW);
                gl.bufferSubData(gl.ARRAY_BUFFER, 0, works);
                this.workCap = cap;
            }
            gl.drawArrays(gl.TRIANGLES, 0, works.length / 6);
            gl.bindVertexArray(null);
        }
        if (!this.groups.size) return;
        let baking = false;
        for (const [key, g] of this.groups) {
            let mesh = this.meshes.get(key);
            if (!mesh) {
                if (!baking) {
                    baking = true;
                    gl.bindFramebuffer(gl.FRAMEBUFFER, this.baker);
                    gl.drawBuffers([gl.NONE]);
                    gl.readBuffer(gl.NONE);
                    gl.viewport(0, 0, 64, 64);
                    gl.uniform1i(this.bake, 1);
                }
                mesh = this.mesh(g.design, g.fine);
            }
            this.meshes.delete(key);
            this.meshes.set(key, mesh);
        }
        if (baking) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        }
        gl.useProgram(this.program);
        gl.uniform4f(this.spin, c.cos, c.sin, c.tiltCos, c.tiltSin);
        gl.uniform3f(this.lens, c.width, c.height, c.focal);
        const dx = this.sx * c.scale,
            dy = this.sy * c.scale;
        gl.uniform4f(this.lattice, (this.left - c.cx) * c.scale, (this.top - c.cy) * c.scale, dx, dy);
        const f = this.field,
            fw = f.right - f.left,
            fh = f.bottom - f.top;
        gl.uniform4f(this.texels, (this.left - f.left) / fw, (this.top - f.top) / fh, this.sx / fw, this.sy / fh);
        gl.uniform2f(this.relief, c.lift, c.sea);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        for (const [key, g] of this.groups) {
            const m = this.meshes.get(key)!;
            gl.bindTexture(gl.TEXTURE_2D, m.sunDepth);
            const len = g.points.length;
            if (len > this.instanceScratch.length) {
                let next = this.instanceScratch.length;
                while (next < len) next *= 2;
                this.instanceScratch = new Float32Array(next);
            }
            for (let i = 0; i < len; i++) this.instanceScratch[i] = g.points[i];
            const view = this.instanceScratch.subarray(0, len);
            if (view.byteLength <= this.instanceCap) {
                gl.bufferSubData(gl.ARRAY_BUFFER, 0, view);
            } else {
                const cap = Math.max(view.byteLength, this.instanceCap * 2, 1024);
                gl.bufferData(gl.ARRAY_BUFFER, cap, gl.STREAM_DRAW);
                gl.bufferSubData(gl.ARRAY_BUFFER, 0, view);
                this.instanceCap = cap;
            }
            const count = len / 4;
            // A full-size crown can exceed the entire terrain grid at close range.
            // Match the clipped strip origin in the shader and bound the shadow, not the tree.
            const columns = Math.min(this.columns, Math.ceil((38 * g.unit) / dx) + 1);
            const rows = Math.min(this.rows, Math.ceil((38 * g.unit) / dy) + 1);
            const width = (columns + 1) * 2 + 2;
            gl.enable(gl.BLEND);
            gl.depthMask(false);
            gl.bindVertexArray(this.shadowVAO);
            gl.uniform1i(this.rooted, g.design.landform === 'magic-worldtree' ? 1 : 0);
            gl.uniform1i(this.width, width);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, width * rows, count);
            gl.depthMask(true);
            gl.disable(gl.BLEND);
            gl.bindVertexArray(m.vao);
            gl.uniform1i(this.width, 0);
            const d = g.design;
            const city = illustrated && !d.fort && !d.wonder && !d.landform && !d.deep;
            gl.uniform1i(this.landform, d.landform ? 1 : 0);
            gl.uniform1f(this.townRed, city ? (g.fine ? .40 : .78) : 0);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, m.count, count);
        }
        gl.bindVertexArray(null);
        // Never evict plans still in view. Otherwise a dense, multicultural
        // viewport would repeatedly regenerate the same meshes on every frame.
        const keep = Math.max(this.limit, this.groups.size);
        while (this.meshes.size > keep) this.drop(this.meshes.keys().next().value!);
        this.groups.clear();
    }
    dispose() {
        for (const key of this.meshes.keys()) this.drop(key);
        this.gl.deleteBuffer(this.engineering);
        this.gl.deleteVertexArray(this.workVAO);
        this.gl.deleteVertexArray(this.shadowVAO);
        this.gl.deleteFramebuffer(this.baker);
        this.gl.deleteBuffer(this.instances);
        this.gl.deleteProgram(this.solid);
        this.gl.deleteProgram(this.program);
    }
}
