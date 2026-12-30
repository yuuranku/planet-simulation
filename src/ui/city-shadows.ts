// Merge projected silhouettes into a single R8 mask. Even overlapping eaves,
// roof triangles and adjoining walls can darken a pixel only once.
class CityShadows {
    private readonly gl: WebGL2RenderingContext;
    private readonly target: WebGLFramebuffer;
    private readonly mask: WebGLTexture;
    private readonly depth: WebGLRenderbuffer;
    private readonly shader: WebGLProgram;
    private readonly occluder: WebGLProgram;
    private width = 0;
    private height = 0;
    readonly casters: { draw(frame: CitySceneFrame, shadow: boolean): void }[] = [];

    constructor(gl: WebGL2RenderingContext, program: CityProgram) {
        this.gl = gl;
        this.shader = program(
            `#version 300 es
out vec2 uv;
void main(){
    uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    gl_Position=vec4(uv*2.-1.,0.,1.);
}`,
            `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D mask;
out vec4 color;
void main(){
    vec2 d=1.14/vec2(textureSize(mask,0));
    // Separable 1:2:1 weights in a single pass. Linear samples soften the
    // outer fringe without bleeding the silhouette into neighbouring yards.
    float a=4.*texture(mask,uv).r;
    a+=2.*(texture(mask,uv+vec2(d.x,0.)).r+texture(mask,uv-vec2(d.x,0.)).r+
           texture(mask,uv+vec2(0.,d.y)).r+texture(mask,uv-vec2(0.,d.y)).r);
    a+=texture(mask,uv+d).r+texture(mask,uv-d).r+
       texture(mask,uv+vec2(-d.x,d.y)).r+texture(mask,uv+vec2(d.x,-d.y)).r;
    color=vec4(.060,.235,.296,a/14.5);
}`
        );
        // Pre-pass writes terrain depth slightly recessed beneath the ground so shadows
        // cast on the far side of mesas, ridges and craters are occluded instead of
        // bleeding through solid summits onto the foreground plateau.
        this.occluder = program(
            `#version 300 es
precision highp float;
${cityProjectionGLSL}
vec2 locationOf(vec2 cell, float last) {
    vec2 f=(cell-cityRim.x)/(last-2.*cityRim.x);
    vec2 d=max(max(-cell,cell-last)+cityRim.x,0.)/cityRim.x;
    return (clamp(f,0.,1.)*2.-1.)*(cityHalf+cityRim.y*d*d);
}
void main(){
    int n=textureSize(cityDem,0).x;
    int stride=(n+3)*2;
    int k=gl_VertexID%stride;
    int i=clamp((k-1)/2,0,n+1)-1;
    int j=gl_VertexID/stride-1+((k+1)%2);
    if(k==0) j--;
    if(k==stride-1) j++;
    ivec2 cell=clamp(ivec2(i,j),ivec2(0),ivec2(n-1));
    float last=float(n-1);
    vec2 pos=locationOf(vec2(cell),last);
    if(i<0 || i>=n) pos.x=sign(pos.x)*52000.;
    if(j<0 || j>=n) pos.y=sign(pos.y)*52000.;
    float z=texelFetch(cityDem,cell,0).r*cityLift-.85;
    gl_Position=cityProject(vec3(pos,z));
}`,
            `#version 300 es
precision highp float;
void main(){}`
        );
        this.mask = gl.createTexture()!;
        this.depth = gl.createRenderbuffer()!;
        this.target = gl.createFramebuffer()!;
        // The shared terrain renderer retains its road mask on unit 3.
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, this.mask);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, 1, 1);
        gl.bindRenderbuffer(gl.RENDERBUFFER, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.mask, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.useProgram(this.shader);
        gl.uniform1i(gl.getUniformLocation(this.shader, 'mask'), 7);
    }

    draw(frame: CitySceneFrame) {
        const { gl } = this;
        const w = gl.drawingBufferWidth,
            h = gl.drawingBufferHeight;
        const ratio = Math.min(0.8, Math.sqrt(1350000 / (w * h)));
        const width = Math.max(1, Math.round(w * ratio)),
            height = Math.max(1, Math.round(h * ratio));
        gl.activeTexture(gl.TEXTURE7);
        if (this.width !== width || this.height !== height) {
            this.width = width;
            this.height = height;
            gl.bindTexture(gl.TEXTURE_2D, this.mask);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, null);
            gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
            gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
            gl.bindRenderbuffer(gl.RENDERBUFFER, null);
        }
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
        gl.viewport(0, 0, width, height);
        gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
        if (frame.terrainVertices) {
            gl.disable(gl.BLEND);
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LESS);
            gl.depthMask(true);
            gl.clear(gl.DEPTH_BUFFER_BIT);
            gl.colorMask(false, false, false, false);
            gl.enable(gl.POLYGON_OFFSET_FILL);
            gl.polygonOffset(2, 4);
            frame.bind(this.occluder);
            gl.bindVertexArray(null);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, frame.terrainVertices);
            gl.disable(gl.POLYGON_OFFSET_FILL);
            gl.colorMask(true, true, true, true);
            gl.depthMask(false);
            gl.depthFunc(gl.LEQUAL);
        } else {
            gl.depthMask(false);
            gl.disable(gl.DEPTH_TEST);
        }
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.MAX);
        for (const layer of this.casters) layer.draw(frame, true);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, w, h);
        gl.disable(gl.DEPTH_TEST);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.useProgram(this.shader);
        gl.bindTexture(gl.TEXTURE_2D, this.mask);
        gl.bindVertexArray(null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
        gl.depthFunc(gl.LESS);
        gl.enable(gl.DEPTH_TEST);
    }

    dispose() {
        this.gl.deleteFramebuffer(this.target);
        this.gl.deleteRenderbuffer(this.depth);
        this.gl.deleteTexture(this.mask);
        this.gl.deleteProgram(this.shader);
        this.gl.deleteProgram(this.occluder);
    }
}
