// Measured street sections use the settlement's own metre coordinates. Bridges
// occupy independent spans in CityScenery, never another road underneath.
interface CityRoadLayout {
    half: number;
    params: { wArterial: number };
    deep?: { cave?: boolean; sealed?: boolean };
    sitePlan?: { kind: string; cx: number; cy: number; radius: number };
    roads: readonly {
        pts: ArrayLike<number>;
        w: number;
        widths?: ArrayLike<number>;
        cls: number;
        bridge?: boolean | number;
        marketStreet?: boolean;
    }[];
}

class CityRoads {
    private readonly gl: WebGL2RenderingContext;
    private readonly program: WebGLProgram;
    private readonly siteTrail: boolean;
    private readonly buffers: WebGLBuffer[] = [];
    private readonly batches: {
        vao: WebGLVertexArrayObject;
        bounds: TerrainRect;
        edge: number;
        deck: number;
        count: number;
    }[] = [];

    constructor(gl: WebGL2RenderingContext, program: CityProgram, sk: CityRoadLayout, deepKind?: string) {
        this.gl = gl;
        this.program = program(
            `#version 300 es
precision highp float;
${cityProjectionGLSL}
uniform bool sealedCity;
layout(location=0) in vec4 profile;
layout(location=1) in vec4 ends;
layout(location=2) in vec4 section;
layout(location=3) in vec4 joins;
layout(location=4) in vec4 approach;
out vec2 world, local;
out vec3 course;
out vec2 landing;
out float bevel;
flat out float kind;

void main() {
    bool joint = section.w < 0.;
    bool bank = profile.w > 1.5;
    float h, radius;
    kind=section.z;
    if (joint) {
        // All sectors of this junction use an identical paving grid in world
        // metres. Only the outside of the polygon carries a raised kerb.
        bool centre = profile.w<.5;
        radius=approach.z;
        vec2 lane=mix(joins.xy,joins.zw,profile.x);
        vec2 edge=mix(ends.xy,ends.zw,profile.x);
        world=centre ? section.xy : bank ? edge : lane;
        h=centre ? .21*clamp(radius*.38,.42,1.) : bank ? .018 : mix(approach.x,approach.y,profile.x);
        local=mat2(.707107,-.707107,.707107,.707107)*world;
        landing=vec2(100.);
        course=vec3(radius,0.,bank ? 2. : 1.);
        vec2 normal=edge-lane;
        bevel=dot(normal,vec2(-.81,-.59))/max(.01,length(normal));
    } else {
        // Common mitres and cumulative station keep the brick bond unbroken
        // when a road changes heading, flares or crosses a batch boundary.
        vec2 axis=ends.zw-ends.xy;
        vec2 forward=axis/max(length(axis),.00001);
        vec2 right = vec2(-forward.y,forward.x);
        radius = mix(section.x,section.y,profile.x);
        float curb=min(radius*.22,sealedCity ? clamp(radius*.084,.1,.28) : clamp(radius*.128,.14,.55));
        float lane=radius-curb;
        vec2 normal=right+forward*mix(joins.x,joins.y,profile.x);
        float offset=profile.z*(bank ? radius : lane);
        world=mix(ends.xy,ends.zw,profile.x)+normal*offset;
        h=(profile.w<.5 ? .21 : bank ? .018 : .135)*clamp(radius*.38,.42,1.);
        float ds=(joins.w-joins.z)*profile.x;
        local=vec2(joins.z+ds,offset);
        landing=approach.xy+vec2(ds,-ds);
        course=vec3(lane,1.,profile.w);
        if(section.w>0.){
            local=mat2(.707107,-.707107,.707107,.707107)*world;
            landing=vec2(100.);
            course.y=0.;
        }
        bevel=profile.z*dot(normalize(normal),vec2(-.81,-.59));
    }
    gl_Position = cityProject(vec3(world,cityGround(world)+h));
    float bias = min(2., .6+.14*radius)*cityScale/cityLens.z;
    gl_Position.z = (gl_Position.z-bias)*gl_Position.w/max(.01,gl_Position.w-bias);
}`,
            `#version 300 es
precision highp float;
in vec2 world,local;
in vec3 course;
flat in float kind;
in vec2 landing;
in float bevel;
uniform bool shoulder;
uniform int realm;
uniform vec3 trail;
uniform bool sealedCity;
${cityWaterGLSL}
out vec4 color;

${terrainInkGLSL}

vec3 deepStreet(float pixel, float detail, float stain) {
    bool cavern = realm == 1;
    float avenue = kind >= 3. ? 1. : kind == 2. ? .62 : .22;
    vec3 stone = cavern ? mix(vec3(.38,.285,.27),vec3(.625,.464,.321),avenue)
                        : sealedCity ? mix(vec3(.334,.326,.296),vec3(.682,.557,.398),avenue)
                        : mix(vec3(.256,.328,.302),vec3(.662,.606,.458),avenue);
    vec3 inlay = cavern ? vec3(.96,.653,.286) : vec3(.409,.825,.749);
    // Broad changes in the bedding remain visible after the paver joints fade.
    float strata=wash(world*vec2(.036,.021))+.42*stain;
    stone *= .98+.17*strata;
    stone=mix(stone,stone*vec3(.65,.95,1.1),.48*(1.-avenue)*smoothstep(-.48,.47,strata));
    if (shoulder) {
        float outer = smoothstep(1.,2.,course.z);
        vec3 lip = sealedCity ? vec3(.55,.4,.255) : mix(stone,inlay,.23);
        vec3 edge = mix(lip,stone*(sealedCity ? .47 : .65),outer);
        return edge*(.94+.09*bevel);
    }

    // Dressed vault stone or pressure panels. Both patterns disappear before
    // individual joints become narrower than one pixel on the oblique axis.
    vec2 tile = local/(cavern ? vec2(1.65,.82) : vec2(2.4,1.32));
    vec2 aa = max(fwidth(tile),vec2(.001));
    if (!sealedCity) tile.x += .5*mod(floor(tile.y),2.);
    else tile.y+=.5*mod(floor(tile.x*.5),2.);
    vec2 border = abs(fract(tile+.5)-.5);
    vec2 joint = 1.-smoothstep(vec2(.006),vec2(.025)+.62*aa,border);
    float pattern = detail;
    stone *= 1.+pattern*(.082*pigment(floor(tile))-.21*max(joint.x,joint.y));
    stone *= 1.-.12*smoothstep(.75,1.,course.z)*course.y;

    // Measure the inlay inward from the tapered kerb in metres. A guide never
    // goes around a junction disk or crosses an opening into another lane.
    float width = min(.55,course.x*.26);
    float dist = abs(course.x*(1.-course.z)-width);
    float edgeAA = max(.004,.48*fwidth(dist));
    float line = 1.-smoothstep(.025,.06+edgeAA,dist);
    float focus = course.y*(1.-smoothstep(.24,1.35,pixel))*smoothstep(.36,.95,course.x);
    float verge = smoothstep(.7,1.,course.z)*course.y;
    stone *= 1.-.145*verge;
    if(!cavern){
        float strip=1.-smoothstep(.10,.18+edgeAA,dist);
        vec3 kerb=sealedCity ? vec3(.765,.541,.293) : vec3(.68,.695,.535);
        stone=mix(stone,kerb,.69*strip*focus);
    }
    if (sealedCity) {
        float halo = 1.-smoothstep(.04,.32+edgeAA,dist);
        stone += vec3(.17,.56,.52)*focus*(.24*halo+.65*line)*(.65+.35*avenue);
    } else {
        stone = mix(stone,inlay,focus*line*avenue*(cavern ? .78 : .41));
    }
    return stone;
}

void main() {
    if(cityWet(world)>.47) discard;
    vec2 footprint = max(fwidth(world),vec2(.0001));
    float pixel = max(footprint.x,footprint.y);
    float detail = 1.-smoothstep(.14,.52,pixel);
    float stain = wash(world*.19);
    // The cave track rejoins the rock at the survey edge. Under water only
    // the silt swept near a landing is visible, without a kerb or paving.
    if (trail.z > 0.) {
        float reach = length(world-trail.xy)/trail.z;
        float fade = 1.-smoothstep(.54,.96,reach);
        float verge = smoothstep(.37,1.83,course.z+.17*stain);
        if (realm == 1) {
            float grain = .081*stain + .046*wash(.064*world);
            vec3 shale = mix(vec3(.371,.339,.349)+grain,vec3(.112,.104,.145),verge);
            color = vec4(shale,fade*mix(.64,.08,verge));
        } else {
            vec3 silt = mix(vec3(.218,.519,.538),vec3(.061,.209,.289),verge);
            color = vec4(silt,fade*(.24+.09*stain)*(1.-.72*verge));
        }
        return;
    }
    if (realm!=0) {
        color = vec4(deepStreet(pixel,detail,stain),1.);
        return;
    }
    bool rural = kind==0.;
    bool paved = kind>=2.;
    // The same sandstone runs through the market, bridge landings and
    // avenues. Blend the quieter side-street tint over the last few metres.
    bool junction = course.y < .5;
    float threshold=min(landing.x,landing.y);
    vec3 base = rural ? vec3(.790,.651,.456) :
        kind==1. ? vec3(.773,.651,.485) : kind==2. ? vec3(.814,.706,.562) :
        kind==3. ? vec3(.858,.754,.612) : vec3(.852,.743,.591);
    if(paved) base=mix(vec3(.844,.737,.595),base,junction?0.:smoothstep(0.,3.6,threshold));
    base=mix(base,vec3(.944,.803,.569),paved?.64:.23);
    base+=stain*(paved?.115:.143)+.097*paperTooth();
    base=mix(base,vec3(.998,.930,.703),.22*smoothstep(-.13,.43,stain));
    if (shoulder) {
        float outer = smoothstep(1.,2.,course.z);
        vec3 verge;
        if (paved) {
            // Cut curb stones, with a warm lip and a shaded outer face.
            float gap = abs(fract(local.x*.8+.5)-.5);
            float joint = (1.-smoothstep(.012,.044+pixel*.35,gap))*detail*course.y;
            verge = base*(.94-.17*outer+.093*bevel-.14*joint);
        } else {
            vec3 bank = rural ? vec3(.57,.50,.246) : base*.72;
            verge = mix(base*.93,bank,.2+.72*outer+.14*stain)*(.98+.065*bevel);
        }
        color=vec4(mix(verge,vec3(.38,.283,.186),.48*outer),1.);
        return;
    }
    // Fade each frequency before the pattern reaches a single screen pixel.
    // Loose earth blends into a shared crossing. Taper the ruts and the
    // shoulder together so there is no straight cut across a dirt track.
    float wearFade = paved ? 1. : smoothstep(0.,2.6,threshold);
    float rim = course.y*smoothstep(.58,1.,course.z)*wearFade;
    float relief = 1.+.019*bevel*course.z*course.y - rim*(paved ? .061 : .097);
    vec2 slab = local/(junction ? vec2(.71) : kind>=3. ? vec2(1.23,.77) : vec2(.82,.49));
    vec2 aa = max(fwidth(slab),vec2(.001));
    if (paved && detail>0.) {
        if(!junction) slab.x += mod(floor(slab.y),2.)*.5;
        vec2 seam = .5-abs(fract(slab)-.5);
        vec2 edge = 1.-smoothstep(vec2(.014),vec2(.045)+aa*.65,seam);
        float mortar = max(edge.x,edge.y);
        relief += detail*(pigment(floor(slab))*.056 - mortar*.113 + .012);
        // A dressed cross-course finishes each run before the diagonal paving
        // of a junction. Keep the line inside the street, away from the bridge.
        float strip=1.-smoothstep(.28,.35+pixel*.4,threshold);
        float gap=1.-smoothstep(.008,.036+pixel*.4,abs(fract(local.y*.89+.5)-.5));
        float hem=1.-smoothstep(.012,.048+pixel*.55,min(threshold,abs(threshold-.34)));
        relief=mix(relief,1.026-.088*gap-.146*hem,strip*detail);
    }
    if (!paved) {
        // Worn cart tracks follow the road even on tapered rural approaches.
        float track = abs(abs(local.y)-min(.77,course.x*.53));
        float wear = 1.-smoothstep(.09,.31+pixel*.45,track);
        relief -= (rural ? .087 : .052)*wear*(1.-smoothstep(.2,1.3,pixel))*course.y*wearFade;
    }
    if (detail>0.) relief += .026*pigment(floor(world*3.))*detail;
    color=vec4(base*relief,1.);
}`
        );
        gl.useProgram(this.program);
        const trail = deepKind && sk.sitePlan?.kind === 'wonder' ? sk.sitePlan : null;
        this.siteTrail = !!trail;
        const cave = trail ? deepKind === 'cave' : sk.deep?.cave;
        gl.uniform1i(gl.getUniformLocation(this.program, 'realm'), trail || sk.deep ? (cave ? 1 : 2) : 0);
        if (trail)
            gl.uniform3f(gl.getUniformLocation(this.program, 'trail'), trail.cx, trail.cy, cave ? sk.half : trail.radius);
        const sealed = !!sk.deep?.sealed && !sk.deep.cave;
        gl.uniform1i(gl.getUniformLocation(this.program, 'sealedCity'), Number(sealed));

        const groups = CityRoads.layout(sk);
        for (const joint of [true, false]) {
            const sides: number[] = [],
                deck: number[] = [];
            if (joint) {
                const a = [0, 0, 0, 1],
                    b = [1, 0, 0, 1],
                    c = [1, 0, 0, 2],
                    d = [0, 0, 0, 2];
                sides.push(...a, ...b, ...c, ...a, ...c, ...d);
                deck.push(0, 0, 0, 0, ...a, ...b);
            } else {
                for (const sign of [-1, 1]) {
                    const a = [0, 0, sign, 1],
                        b = [1, 0, sign, 1],
                        c = [1, 0, sign, 2],
                        d = [0, 0, sign, 2];
                    sides.push(...a, ...b, ...c, ...a, ...c, ...d);
                    deck.push(0, 0, 0, 0, 1, 0, 0, 0, ...b, 0, 0, 0, 0, ...b, ...a);
                }
            }
            const mesh = this.upload([...sides, ...deck]);
            for (const group of groups.values()) {
                if (group.joint !== joint) continue;
                const vao = gl.createVertexArray();
                gl.bindVertexArray(vao);
                gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
                gl.enableVertexAttribArray(0);
                gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
                this.upload(group.data);
                for (let i = 1; i <= 4; i++) {
                    gl.enableVertexAttribArray(i);
                    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, (i - 1) * 16);
                    gl.vertexAttribDivisor(i, 1);
                }
                this.batches.push({
                    vao,
                    bounds: group.bounds,
                    edge: sides.length / 4,
                    deck: deck.length / 4,
                    count: group.data.length / 16
                });
            }
        }
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    // The layout is built once, before GPU upload. A graph node owns its
    // cross-section: reversed source segments and tile boundaries cannot reset
    // the paving station, open a crack, or leave a kerb across another street.
    static layout(sk: CityRoadLayout) {
        type Batch = { joint: boolean; bounds: TerrainRect; data: number[] };
        const groups = new Map<string, Batch>();
        const tile = Math.max(400, sk.half / 4);
        function emit(joint: boolean, x: number, y: number, r: number, ...values: number[]) {
            const key = Number(joint) + '/' + Math.floor(x / tile) + '/' + Math.floor(y / tile);
            let group = groups.get(key);
            if (!group) {
                group = {
                    joint,
                    bounds: { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity },
                    data: []
                };
                groups.set(key, group);
            }
            const q = group.bounds;
            q.left = Math.min(q.left, x - r);
            q.top = Math.min(q.top, y - r);
            q.right = Math.max(q.right, x + r);
            q.bottom = Math.max(q.bottom, y + r);
            group.data.push(...values);
        }

        // A spoke points out of its junction. Opposite ends belong to one
        // segment, while linked spokes continue the same run around a bend.
        type Spoke = {
            x: number;
            y: number;
            dx: number;
            dy: number;
            length: number;
            radius: number;
            kind: number;
            bridge: boolean;
            angle: number;
            cut: number;
            skew: number;
            apron: number;
            material: number;
            other?: Spoke;
            link?: Spoke;
            visited?: boolean;
        };
        const nodes = new Map<string, Spoke[]>();
        const sealed = sk.deep?.sealed && !sk.deep.cave;
        const curb = (r: number) =>
            Math.min(
                r * 0.22,
                sealed ? Math.min(0.28, Math.max(0.1, r * 0.084)) : Math.min(0.55, Math.max(0.14, r * 0.128))
            );
        const crown = (r: number) => Math.min(1, Math.max(0.42, r * 0.38));
        const tau = 2 * Math.PI;
        for (const road of sk.roads) {
            const p = road.pts,
                n = p.length / 2 - 1;
            const start = (road.widths?.[0] ?? road.w) * 0.5,
                end = (road.widths?.[1] ?? road.w) * 0.5;
            if (start <= 0 || end <= 0) continue;
            const kind = road.marketStreet
                ? 4
                : road.cls === 0
                  ? road.w < sk.params.wArterial * 0.7
                      ? 0
                      : 3
                  : road.cls === 1
                    ? 2
                    : 1;
            for (let i = 0; i < n; i++) {
                const dx = p[i * 2 + 2] - p[i * 2],
                    dy = p[i * 2 + 3] - p[i * 2 + 1],
                    length = Math.hypot(dx, dy);
                if (length < 0.01) continue;
                const spoke = (j: number, s: number): Spoke => {
                    const x = p[j * 2],
                        y = p[j * 2 + 1],
                        key = x + '/' + y;
                    const arm = {
                        x,
                        y,
                        dx: (s * dx) / length,
                        dy: (s * dy) / length,
                        length,
                        kind,
                        radius: start + ((end - start) * j) / n,
                        bridge: !!road.bridge,
                        angle: Math.atan2(s * dy, s * dx),
                        cut: 0,
                        skew: 0,
                        apron: 0,
                        material: kind
                    };
                    const node = nodes.get(key);
                    if (node) node.push(arm);
                    else nodes.set(key, [arm]);
                    return arm;
                };
                const a = spoke(i, 1),
                    b = spoke(i + 1, -1);
                a.other = b;
                b.other = a;
            }
        }
        // At a true intersection, stop each street at the neighbouring
        // sidelines, then triangulate a single paved apron between the mouths.
        for (const arms of nodes.values()) {
            if (arms.every((a) => a.bridge)) continue;
            const [a, b] = arms;
            if (arms.length === 2 && !a.bridge && !b.bridge && Math.min(3, a.kind) === Math.min(3, b.kind)) {
                const dot = a.dx * b.dx + a.dy * b.dy;
                const skew = (a.dx * b.dy - a.dy * b.dx) / (1 - dot);
                const r = (a.radius + b.radius) / 2;
                if (
                    dot < 0.28 &&
                    Math.abs(skew) * r < 0.43 * Math.min(a.length, b.length) &&
                    Math.abs(a.radius - b.radius) < r * 0.46
                ) {
                    a.link = b;
                    b.link = a;
                    a.skew = skew;
                    b.skew = -skew;
                    a.radius = b.radius = r;
                    continue;
                }
            }
            const { x, y } = a;
            const radius = Math.max(...arms.map((s) => s.radius));
            const kind = Math.max(...arms.filter((s) => !s.bridge).map((s) => s.kind));
            arms.sort((u, v) => u.angle - v.angle);
            const angle = (i: number) =>
                i + 1 === arms.length ? arms[0].angle + tau - arms[i].angle : arms[i + 1].angle - arms[i].angle;
            for (let i = 0; i < arms.length; i++) {
                const s = arms[i],
                    t = arms[(i + 1) % arms.length],
                    arc = angle(i);
                if (arc > Math.PI * 0.92) continue;
                const sin = Math.max(0.15, Math.sin(arc)),
                    cos = Math.cos(arc);
                s.cut = Math.max(s.cut, (t.radius + s.radius * cos) / sin);
                t.cut = Math.max(t.cut, (s.radius + t.radius * cos) / sin);
            }
            for (const s of arms) {
                // The bridge deck in CityScenery ends precisely at this node.
                const reach =
                    s.bridge || arms.length === 1
                        ? 0
                        : Math.min(2.25 * radius, Math.max(0.48 * s.radius, s.cut) + 0.35);
                s.cut = Math.min(0.44 * s.length, reach);
                s.apron = reach - s.cut;
                s.material = kind;
            }
            type Corner = [number, number, number, number, number]; // outer xy, inner xy, top
            const corner = (s: Spoke, sign: number): Corner => {
                const wx = x + s.dx * s.cut,
                    wy = y + s.dy * s.cut;
                const r = s.radius,
                    outer = sign * (s.bridge ? r + 0.15 : r),
                    inner = sign * (s.bridge ? r - 0.1 : r - curb(r));
                return [
                    wx - s.dy * outer,
                    wy + s.dx * outer,
                    wx - s.dy * inner,
                    wy + s.dx * inner,
                    (s.bridge ? 0.21 : 0.135) * crown(r)
                ];
            };
            // Collapsed outer corners make the shoulder triangles degenerate at openings.
            const mouth = (p: Corner): Corner => [p[2], p[3], p[2], p[3], p[4]];
            const fan = (p: Corner, q: Corner) => {
                emit(
                    true,
                    x,
                    y,
                    3 * radius + 1,
                    p[0],
                    p[1],
                    q[0],
                    q[1],
                    x,
                    y,
                    kind,
                    -1,
                    p[2],
                    p[3],
                    q[2],
                    q[3],
                    p[4],
                    q[4],
                    radius,
                    0
                );
            };
            for (let i = 0; i < arms.length; i++) {
                const s = arms[i],
                    t = arms[(i + 1) % arms.length];
                const right = corner(s, -1),
                    left = corner(s, 1);
                if (s.cut > 0) {
                    const cx = x + s.dx * s.cut,
                        cy = y + s.dy * s.cut;
                    const mid: Corner = [cx, cy, cx, cy, 0.21 * crown(s.radius)];
                    fan(mouth(right), mid);
                    fan(mid, mouth(left));
                }
                const from = Math.atan2(s.radius, s.cut),
                    turn = angle(i) - from - Math.atan2(t.radius, t.cut);
                let prev = left;
                // Round the back of a cul-de-sac and the outside of very sharp bends.
                const steps = turn > Math.PI * 0.6 ? Math.ceil(turn / 0.58) : 1;
                for (let j = 1; j < steps; j++) {
                    const phi = s.angle + from + (turn * j) / steps,
                        c = Math.cos(phi),
                        d = Math.sin(phi);
                    const r = s.radius + ((t.radius - s.radius) * j) / steps,
                        lane = r - curb(r);
                    const pt: Corner = [x + r * c, y + r * d, x + lane * c, y + lane * d, 0.135 * crown(r)];
                    fan(prev, pt);
                    prev = pt;
                }
                // Close crossings share their paved apron. Do not fold a
                // spuriously reversed triangle or kerb over an adjacent mouth.
                const next = corner(t, -1);
                if ((prev[2] - x) * (next[3] - y) > (prev[3] - y) * (next[2] - x)) fan(prev, next);
            }
        }

        const runs: Spoke[] = [];
        const trace = (head: Spoke) => {
            let s: Spoke | undefined = head,
                total = 0;
            runs.length = 0;
            while (s && !s.visited) {
                const t: Spoke = s.other!;
                s.visited = t.visited = true;
                runs.push(s);
                total += s.length - s.cut - t.cut;
                s = t.link;
            }
            const tail = runs[runs.length - 1].other!;
            const begin = head.apron,
                finish = total - tail.apron;
            // Between close junctions or a bridge and the next street there
            // may not even be space for three full courses. Continue the
            // plaza paving across that entire connector.
            const shared =
                head.cut > 0 &&
                tail.cut > 0 &&
                finish - begin < Math.max(2.55, 1.15 * Math.max(head.radius, tail.radius));
            // Fit an integer number of pavers around a closed circuit.
            const brick = sk.deep ? (sk.deep.cave ? 1.65 : 2.4) : head.kind >= 3 ? 1.23 : 0.82;
            const scale = head.link ? (Math.max(1, Math.round(total / brick)) * brick) / total : 1;
            const seams = shared ? [] : [begin, finish];
            let station = 0;
            for (const arm of runs) {
                const end = arm.other!,
                    len = arm.length - arm.cut - end.cut;
                const steps = Math.ceil(len / (sk.deep?.cave ? 3 : 8));
                const x = arm.x + arm.cut * arm.dx,
                    y = arm.y + arm.cut * arm.dy;
                const r = arm.radius,
                    dr = end.radius - r;
                let distance = 0;
                const step = len / steps;
                while (distance < len) {
                    const start = station + distance,
                        u = distance / len;
                    let next = Math.min(len, distance + step);
                    // Terminate whole bays at the two seams, even on a very
                    // short street linking consecutive intersections.
                    for (const stop of seams) {
                        if (stop - start > 0.03 && station + next - stop > 0.03) next = stop - station;
                    }
                    if (len - next < 0.03) next = len;
                    const v = next / len,
                        stop = station + next;
                    distance = next;
                    const centre = (start + stop) / 2;
                    const apron = shared || centre < begin || centre > finish;
                    const material = apron
                        ? shared || finish < begin
                            ? Math.max(head.material, tail.material)
                            : centre < begin
                              ? head.material
                              : tail.material
                        : arm.kind;
                    const a = x + arm.dx * len * u,
                        b = y + arm.dy * len * u,
                        c = x + arm.dx * len * v,
                        d = y + arm.dy * len * v;
                    const skew = (t: number) => arm.skew * (1 - t) + end.skew * t;
                    emit(
                        false,
                        (a + c) / 2,
                        (b + d) / 2,
                        4 + 1.8 * Math.max(r, end.radius),
                        a,
                        b,
                        c,
                        d,
                        r + dr * u,
                        r + dr * v,
                        material,
                        Number(apron),
                        skew(u),
                        skew(v),
                        start * scale,
                        stop * scale,
                        head.link ? 1e4 : start - begin,
                        tail.link ? 1e4 : finish - start,
                        0,
                        0
                    );
                }
                station += len;
            }
        };
        // Start at junctions and endpoints first. Only closed loops remain afterwards.
        for (const arms of nodes.values()) for (const s of arms) if (!s.bridge && !s.visited && !s.link) trace(s);
        for (const arms of nodes.values()) for (const s of arms) if (!s.bridge && !s.visited) trace(s);
        return groups;
    }

    private upload(data: number[]) {
        const gl = this.gl,
            buffer = gl.createBuffer();
        this.buffers.push(buffer);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        return buffer;
    }

    draw(frame: CitySceneFrame): void {
        if (!this.batches.length) return;
        const { gl, bounds } = frame;
        frame.bind(this.program);
        // Draw on the terrain before structures. Leave its depth intact for
        // buildings, bridge decks and their shadows at street level.
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(false);
        if (this.siteTrail) {
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }
        for (const shoulder of [true, false]) {
            gl.uniform1i(gl.getUniformLocation(this.program, 'shoulder'), Number(shoulder));
            for (const b of this.batches) {
                const q = b.bounds;
                if (q.left > bounds.right || q.right < bounds.left || q.top > bounds.bottom || q.bottom < bounds.top)
                    continue;
                gl.bindVertexArray(b.vao);
                gl.drawArraysInstanced(gl.TRIANGLES, shoulder ? 0 : b.edge, shoulder ? b.edge : b.deck, b.count);
            }
        }
        gl.bindVertexArray(null);
        if (this.siteTrail) gl.disable(gl.BLEND);
        gl.depthMask(true);
    }

    dispose(): void {
        for (const { vao } of this.batches) this.gl.deleteVertexArray(vao);
        for (const buffer of this.buffers) this.gl.deleteBuffer(buffer);
        this.gl.deleteProgram(this.program);
    }
}
