// Final, translucent pass for sealed seabed districts. Every shell has the
// same vertical aspect, so neighbouring roofs meet on a straight chord in XY.
class CityDomes {
    private readonly gl: WebGL2RenderingContext;
    private readonly shader: WebGLProgram;
    private readonly shell: WebGLUniformLocation | null;
    private readonly planes: WebGLUniformLocation | null;
    private readonly roofs: { x: number; y: number; r: number; cuts: Float32Array }[] = [];
    private static readonly sectors = 96;
    private static readonly rows = 20;
    private static readonly stride = (CityDomes.sectors + 1) * 2 + 2;

    constructor(
        gl: WebGL2RenderingContext,
        program: CityProgram,
        shells: readonly { x: number; y: number; r: number }[],
        ice=false
    ) {
        this.gl = gl;
        let maxCuts = 1;
        // Keep the higher glass surface at every overlap. Test containment
        // before dividing by distance, including coincident centres.
        next: for (const [i, { x, y, r }] of shells.entries()) {
            const cuts: number[] = [];
            for (const [j, other] of shells.entries()) {
                if (i === j) continue;
                const dx = other.x - x,
                    dy = other.y - y,
                    d = Math.hypot(dx, dy);
                if (d + r <= other.r && (r < other.r || j < i)) continue next;
                if (d >= r + other.r || d + other.r <= r) continue;
                cuts.push(dx / d, dy / d, (r * r - other.r * other.r + d * d) / (2 * d * r));
            }
            maxCuts = Math.max(maxCuts, cuts.length / 3);
            this.roofs.push({ x, y, r, cuts: new Float32Array(cuts) });
        }
        this.shader = program(
            `#version 300 es
precision highp float;
${cityProjectionGLSL}
uniform vec4 shell;
out vec3 radial, eye;
out vec2 pane;
flat out float fade;
void main(){
    // Two repeated vertices connect neighbouring strips without separate draws.
    int row=gl_VertexID/${CityDomes.stride};
    int k=clamp(gl_VertexID%${CityDomes.stride}-1,0,${CityDomes.stride - 3});
    vec2 uv=vec2(k/2,row+k%2)/vec2(${CityDomes.sectors}.,${CityDomes.rows}.);
    float a=uv.x*6.2831853, b=uv.y*1.5707963;
    radial=vec3(vec2(cos(a),sin(a))*cos(b),sin(b));
    pane=uv*vec2(12.,3.);
    vec2 xy=shell.xy+radial.xy*shell.z;
    // Use the shared DEM underneath both roofs. This also keeps the foot
    // seated on the seafloor as vertical exaggeration changes.
    float z=cityGround(xy)+.32+radial.z*shell.z*.56;
    gl_Position=cityProject(vec3(xy,z));
    eye=vec3(citySpin.yx*citySpin.w,citySpin.z)*cityLens.z-
        vec3(xy-cityCenter,z-cityBase)*cityScale;
    float span=shell.z*cityScale/min(cityLens.x,cityLens.y);
    fade=(1.-smoothstep(1.5,4.,cityScale))*(1.-smoothstep(.82,1.78,span));
}`,
            `#version 300 es
precision highp float;
uniform vec4 shell;
uniform vec3 planes[${maxCuts}];
in vec3 radial, eye;
in vec2 pane;
flat in float fade;
out vec4 color;
void main(){
    float gap=3.;
    for(int i=0; i<int(shell.w); ++i)
        gap=min(gap,planes[i].z-dot(radial.xy,planes[i].xy));
    float seam=1.-smoothstep(0.,max(.001,1.3*fwidth(gap)),gap);
    vec2 pixel=max(fwidth(pane),vec2(.0001));
    vec2 distanceToBar=abs(fract(pane+.5)-.5);
    vec2 lattice=1.-smoothstep(vec2(0.),pixel*1.15,distanceToBar);
    float ribs=max(lattice.x*(1.-smoothstep(.78,.97,radial.z)),lattice.y);
    float foot=1.-smoothstep(.012,.024+pixel.y*.78,radial.z);
    vec3 n=normalize(vec3(radial.xy,radial.z/.56));
    vec3 v=normalize(eye);
    float facing=dot(n,v);
    if(gap<0. || (facing<0. && foot<.01)) discard;
    float edge=1.-clamp(abs(facing),0.,1.);
    float fresnel=edge*edge*edge;
    vec3 halfLight=normalize(v+normalize(vec3(-.74,-.53,.77)));
    float shine=max(dot(n,halfLight),0.);
    float gleam=.18*pow(shine,22.)+.31*pow(shine,184.);
    vec3 tint=mix(vec3(.224,.735,.838),vec3(.825,1.,.989),
                  clamp(.74*fresnel+2.25*gleam+.4*seam+.52*ribs,0.,1.));
    tint=mix(tint,vec3(.212,.633,.688),foot*.78);
    float alpha=.039+.32*fresnel+gleam+.112*ribs+.245*seam+.38*foot;
    if(${ice}) {
        float facet=abs(fract(pane.x+pane.y)-.5);
        float diagonal=1.-smoothstep(.018,.022+fwidth(facet),facet);
        tint=mix(vec3(.32,.685,.87),vec3(.95,1.,1.),min(1.,.25+.38*diagonal+.7*ribs+.45*fresnel));
        alpha+=.124+.31*ribs+.21*diagonal+.1*pow(radial.z,6.);
    }
    color=vec4(tint,fade*min(.82,alpha));
}`
        );
        this.shell = gl.getUniformLocation(this.shader, 'shell');
        this.planes = gl.getUniformLocation(this.shader, 'planes[0]');
    }

    draw(frame: CitySceneFrame): void {
        const { gl } = this;
        const { scale, width, height } = frame.pose;
        if (scale >= 4 || !this.roofs.length) return;
        frame.bind(this.shader);
        gl.bindVertexArray(null);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.depthMask(false);
        for (const { x, y, r, cuts } of this.roofs) {
            if (r * scale >= 1.78 * Math.min(width, height)) continue;
            gl.uniform4f(this.shell, x, y, r, cuts.length / 3);
            if (cuts.length) gl.uniform3fv(this.planes, cuts);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, CityDomes.stride * CityDomes.rows);
        }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
    }

    dispose(): void {
        this.gl.deleteProgram(this.shader);
    }
}
