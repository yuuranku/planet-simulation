// Town layouts are measured in metres. All passes share one elevation grid and one camera.
type CityProgram = (vs: string, fs: string) => WebGLProgram;
interface CitySceneFrame {
    gl: WebGL2RenderingContext;
    pose: TerrainPose;
    bounds: TerrainRect;
    moving: boolean;
    terrainVertices?: number;
    bind(p: WebGLProgram): void;
}
interface CityBookmark {
    cx: number;
    cy: number;
    zoom: number;
    yaw: number;
    pitch: number;
    lift: string;
}
interface CityExtent {
    district?: boolean;
    cx: number;
    cy: number;
    width: number;
    height: number;
}
interface CityHeightGrid {
    banks?: { size: number; pixels: Uint8Array };
    half: number;
    heights: Float32Array;
    rim: number;
    reach: number;
}
interface CityGroundRenderer {
    hollow?: HollowPlan | null;
    sk:
        | (CityBuildingLayout &
              CitySceneryLayout &
              CityFieldLayout &
              CityPastureLayout &
              CityRoadLayout &
              CityWaterLayout &
              CityCourtLayout &
              HarborLayout &
              CityRuinLayout & { treeGates?: number[][]; siteGeo?: { waterfall?: { heading: number }; topography?: WonderTopography; n: number; elev: Float32Array } })
        | null;
    drawWaterMask(cam: { cx: number; cy: number; w: number; h: number; s: number }): void;
    canvas: HTMLCanvasElement;
    month: number;
    region?: unknown;
    wonderInput?: {
        wonderSite?: { id: string; compoundRadius: number };
        naturalSite?: { id: string; worldSeed: number; proto: string; siteHalf: number; siteMode?: string; geoMeta?: { isIce?: boolean; heading?: number } };
        ancientPort?: string;
        refuge?: { kind: string };
        deep?: { kind: string; heat: number; ore: number };
        workSite?: { proto: string; now?: string; heading?: number; riverW?: number };
        heritage?: { kind: string };
    };
    draw(cam: { cx: number; cy: number; w: number; h: number; s: number; dpr: number; city3d: boolean }): void;
}
interface CityViewport {
    vw: number;
    vh: number;
    cv: HTMLCanvasElement;
    drawDynamic(): void;
    detail: {
        site?: { kind: string } | null;
        selected?: { kind: string; id?: string | number } | null;
        camera: { cx: number; cy: number; s: number; w: number; h: number; dpr: number };
        selectAt(x: number, y: number): void;
    };
}

const citySkyGLSL = `
uniform vec4 skyIsland;
float skyDistance(vec2 pos) {
    vec2 p = (pos-skyIsland.xy)/skyIsland.zw;
    float a = atan(p.y,p.x);
    return length(p)-1.-.055*sin(5.*a+.7)-.032*sin(9.*a)-.027*cos(17.*a)-.013*sin(29.*a);
}`;

const cityProjectionGLSL = `
${terrainProjection}
${citySkyGLSL}
uniform vec3 cityLens;
uniform vec4 citySpin;
uniform vec2 cityCenter, cityRim;
uniform float cityScale, cityHalf, cityBase, cityLift;
uniform highp sampler2D cityDem;

float cityGround(vec2 xy) {
    float n = float(textureSize(cityDem, 0).x - 1);
    vec2 p = cityRim.x + clamp(xy / cityHalf * .5 + .5,0.,1.) * (n-2.*cityRim.x);
    p += sign(xy)*sqrt(clamp((abs(xy)-cityHalf)/cityRim.y,0.,1.))*cityRim.x;
    ivec2 i = ivec2(min(p, vec2(n - 1.)));
    vec2 f = p - vec2(i);
    float b = texelFetch(cityDem, i + ivec2(1,0), 0).r;
    float c = texelFetch(cityDem, i + ivec2(0,1), 0).r;
    // Interpolate along the same diagonal as the ground strip.
    float t = 1. - f.x - f.y;
    float h = t >= 0.
        ? texelFetch(cityDem, i, 0).r * t + b * f.x + c * f.y
        : texelFetch(cityDem, i + ivec2(1), 0).r * (-t) + b * (1.-f.y) + c * (1.-f.x);
    return h * cityLift;
}
vec4 cityProject(vec3 p) {
    vec4 clip=projectTerrain(vec3(p.xy - cityCenter, p.z - cityBase) * cityScale, citySpin, cityLens);
    if(skyIsland.z>0. && skyDistance(p.xy)>.006) clip.z=2.*clip.w;
    return clip;
}`;

const cityWaterGLSL = `
uniform sampler2D wideWater, nearWater;
uniform vec4 floorRect, detailRect;
uniform bool previewEdge;
float cityWet(vec2 pos) {
    vec2 uv=(pos-detailRect.xy)/detailRect.zw;
    vec2 wide=(pos-floorRect.xy)/floorRect.zw;
    vec2 edge=min(uv,1.-uv);
    float nearMix=smoothstep(0.,.065,min(edge.x,edge.y));
    if(previewEdge) {
        vec2 wEdge=min(wide,1.-wide);
        nearMix*=smoothstep(.005,.055,min(wEdge.x,wEdge.y));
    }
    return mix(texture(wideWater,wide).r,texture(nearWater,uv).r,nearMix);
}`;

const cityTurfGLSL = `
${terrainInkGLSL}
vec3 cityTurf(vec3 rgb,vec2 pos,float pixel) {
    float grain=pigment(floor(pos*4.))*(1.-smoothstep(.12,.48,pixel));
    float pool=wash(pos*.036)+.48*wash(pos*.17)*(1.-smoothstep(2.,8.,pixel));
    float grass=smoothstep(.17,.38,rgb.g-rgb.b)*(1.-smoothstep(.03,.13,rgb.r-rgb.g));
    // Yellow ochre at the streets, sap green in meadows and cooler green in shade.
    float light=dot(rgb,vec3(.30,.55,.15));
    float foliage=smoothstep(-.045,.091,rgb.g-rgb.r);
    vec3 fields=mix(vec3(.189,.420,.237),vec3(.821,.863,.459),smoothstep(.27,.83,light));
    vec3 earth=mix(vec3(.532,.336,.202),vec3(1.,.934,.708),smoothstep(.28,.90,light));
    float soil=smoothstep(.014,.163,max(rgb.r,rgb.g)-rgb.b);
    vec3 turf=mix(rgb,mix(earth,fields,max(foliage,grass)),.76*soil);
    float drift=wash(pos*.006);
    float poolEdge=1.-smoothstep(.008,.11,abs(pool+.47*drift-.135));
    turf+=vec3(.134,.094,.038)*drift;
    turf+=pool*mix(vec3(.103,.081,.049),vec3(.24,.165,.066),grass);
    turf-=poolEdge*vec3(.048,.032,.019)*soil;
    turf+=grain*(.055+grass*.06);
    return turf+.102*paperTooth();
}
`;

const CityScene = (function () {
    // Units 5 and 6 contain shoreline masks, 7 belongs to CityShadows.
    const hydroUnit = 8;
    'use strict';
    type XY = [number, number];
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const vertex = `#version 300 es
precision highp float;
${cityProjectionGLSL}
out vec2 pos;
out vec3 vNormal;
out float vElev;
out float shade;
out vec2 landLight;
uniform highp int geology;
uniform bool waterLayer;
vec2 locationOf(vec2 cell, float last) {
    vec2 f=(cell-cityRim.x)/(last-2.*cityRim.x);
    vec2 d=max(max(-cell,cell-last)+cityRim.x,0.)/cityRim.x;
    return (clamp(f,0.,1.)*2.-1.)*(cityHalf+cityRim.y*d*d);
}
void main() {
    int n = textureSize(cityDem, 0).x;
    // A duplicate vertex at each end joins consecutive strips without a visible seam.
    int stride = (n + 3) * 2;
    int k = gl_VertexID % stride;
    int i = clamp((k-1)/2, 0, n+1)-1;
    int j = gl_VertexID / stride - 1 + ((k+1)%2);
    if(k==0) j--;
    if(k==stride-1) j++;
    ivec2 cell = clamp(ivec2(i,j),ivec2(0),ivec2(n-1));
    float last=float(n-1);
    pos=locationOf(vec2(cell),last);
    if(i<0 || i>=n) pos.x=sign(pos.x)*52000.;
    if(j<0 || j>=n) pos.y=sign(pos.y)*52000.;
    float rawZ=texelFetch(cityDem,cell,0).r;
    float z=rawZ*cityLift;
    if(skyIsland.z>0. && waterLayer) z=-skyIsland.w*1.12;
    gl_Position=projectTerrain(vec3(pos-cityCenter,z-cityBase-(waterLayer?.65:0.))*cityScale,citySpin,cityLens);
    vElev=rawZ;
    vNormal=vec3(0.,0.,1.);
    shade=1.;
    landLight=vec2(1.);
    if(!waterLayer) {
        ivec2 l=max(cell-1,ivec2(0)),r=min(cell+1,ivec2(n-1));
        vec2 run=locationOf(vec2(r),last)-locationOf(vec2(l),last);
        vec2 rise=vec2(texelFetch(cityDem,ivec2(r.x,cell.y),0).r-texelFetch(cityDem,ivec2(l.x,cell.y),0).r,
            texelFetch(cityDem,ivec2(cell.x,r.y),0).r-texelFetch(cityDem,ivec2(cell.x,l.y),0).r);
        vec3 normal=normalize(vec3(-rise*cityLift/run,1.));
        vNormal=normal;
        // Trace the sunward horizon in world metres. Broad concavities retain less skylight.
        if(geology>0) {
            float horizon=0.;
            for(float d=18.;d<=1152.;d*=2.) {
                float height=cityGround(pos-vec2(.807,.591)*d);
                horizon=max(horizon,(height-z)/d);
            }
            vec2 dx=vec2(56.,0.);
            float bowl=cityGround(pos+dx)+cityGround(pos-dx)+cityGround(pos+dx.yx)+cityGround(pos-dx.yx)-4.*z;
            landLight=vec2(1.-smoothstep(.78,1.26,horizon),1.-.26*smoothstep(4.,102.,bowl));
        }
        shade=clamp(.43+.8*dot(normal,vec3(-.56,-.41,.715)),.60,1.17);
    }
}`;
    const fragment = `#version 300 es
precision highp float;
in vec2 pos;
in vec3 vNormal;
in float vElev;
in float shade;
in vec2 landLight;
uniform highp int geology;
uniform vec2 cityCenter;
uniform float cityHalf, coreZ, cityLift;
uniform vec4 harbourAxis;
uniform vec2 harbourSize;
uniform float seaClimate;
    uniform vec2 siteAxis;
${citySkyGLSL}
uniform bool waterLayer;
uniform sampler2D townFloor, townDetail, siteHydro;
uniform bool townBanks;
uniform int realm;
uniform vec4 sceneLand, sceneWater;
uniform float waterSurveyMix;
uniform bool rootCoast;
uniform vec4 workAxis;
uniform float workWidth;
${cityWaterGLSL}
out vec4 color;

${cityTurfGLSL}
    // Oblique planes share heights at the boundaries and retain their own slope.
    vec3 rockFacet(vec2 p) {
        p.x+=.43*p.y;
        vec2 i=floor(p), f=fract(p);
        float upper=step(1.,f.x+f.y);
        float direction=1.-2.*upper;
        vec2 corner=i+upper;
        float a=pigment(corner);
        vec2 slope=direction*(vec2(pigment(corner+vec2(direction,0.)),
                                   pigment(corner+vec2(0.,direction)))-a);
        return vec3(a+dot(slope,f-upper),slope.x,slope.y+.43*slope.x);
    }
    // Bedding follows a gently folded elevation plane. Two different fracture
    // directions break it up, including where a top-down image would stretch.
    vec3 weatheredRock(vec3 albedo, inout vec3 normal, float amount, float pixel) {
        vec2 strike=mat2(.875,.484,-.484,.875)*siteAxis;
        vec2 crossBed=vec2(-strike.y,strike.x);
        vec2 q=vec2(dot(pos,strike),dot(pos,crossBed));
        float fold=26.*wash(q*.0038)+6.*wash(q*.014);
        float bed=vElev+.094*q.y-.059*q.x+fold;
        float detail=1.-smoothstep(3.,11.,pixel);
        float grit=1.-smoothstep(1.5,6.,pixel);
        // Displace the two joint systems independently. Keep variation along
        // both ground axes even where the surface is nearly level.
        vec2 warp=vec2(wash(q*.018),wash(vec2(q.y-.33*q.x,q.x+.61*bed)*.022));
        vec3 slab=rockFacet(vec2(q.x+.31*bed+.21*q.y,q.y+.78*bed-.17*q.x)*vec2(.031,.023)+warp*.81);
        vec3 flake=rockFacet(vec2(q.y-.53*q.x-.21*bed,q.x+.80*bed+.44*q.y)*vec2(.053,.045)+warp.yx+.47*slab.x);
        vec3 slope=vec3(strike*slab.y,.5*slab.z)+detail*vec3(crossBed*flake.y,.72*flake.z);
        normal=normalize(normal-.175*amount*(slope-normal*dot(slope,normal)));
        float split=abs(slab.x+.31*flake.x);
        float joint=(1.-smoothstep(.008,.098,split))*smoothstep(-.15,.21,flake.x+.37*warp.y);
        float shade=.32*slab.x+detail*(.37*flake.x-.31*joint);
        if(geology==4 || geology==5 || geology==18) {
            float seam=wash(vec2(bed*.048+.21*flake.x, .0043*(q.x+q.y)));
            float clay=wash(vec2(bed*.015+.18*seam, q.y*.0027));
            shade+=.30*clay+detail*(.34*seam-.14*(1.-smoothstep(.01,.1,abs(seam-.12))));
            albedo*=1.+amount*vec3(.067,.012,-.087)*clay;
        }
        shade+=grit*.26*wash(vec2(q.x+bed,q.y-.27*bed)*.14);
        return albedo*(1.+amount*clamp(shade,-.49,.34));
    }
// Sample the shoreline mask at three scales in metres to preserve shoal width.
float shallows(sampler2D mask,vec2 uv,vec2 extent) {
    float lod=log2(float(textureSize(mask,0).x)/extent.x);
    float coastal=textureLod(mask,uv,lod+6.22).r;
    float shoal=textureLod(mask,uv,lod+4.42).r;
    float bank=textureLod(mask,uv,lod+2.10).r;
    return 1.-dot(vec3(coastal,shoal,bank),vec3(.44,.36,.20));
}
void main() {
    if(workWidth>0.) {
        vec2 p=pos-workAxis.xy, d=workAxis.zw-workAxis.xy;
        float t=dot(p,d)/max(1.,dot(d,d));
        if(t>0. && t<1. && length(p-t*d)<workWidth) discard;
    }
    vec2 uv=(pos-detailRect.xy)/detailRect.zw;
    vec2 wide=(pos-floorRect.xy)/floorRect.zw;
    vec2 edge=min(uv,1.-uv);
    float mixIn=smoothstep(0.,.065,min(edge.x,edge.y));
    if(previewEdge) {
        vec2 wEdge=min(wide,1.-wide);
        mixIn*=smoothstep(.005,.055,min(wEdge.x,wEdge.y));
    }
    if(skyIsland.z>0.){
        float distance=skyDistance(pos);
        if(waterLayer){
            vec2 p=(pos-skyIsland.xy)/skyIsland.w;
            float vapor=wash(p*1.2)+.46*wash(p*3.7)+.19*wash(p*9.)+.062*wash(p*23.);
            float shadow=smoothstep(.57,1.2,length(p-vec2(.41,.36)));
            vec3 cold=mix(vec3(.36,.56,.70),vec3(.52,.74,.87),shadow);
            color=vec4(mix(cold,vec3(.996,.981,.942),smoothstep(-.18,.39,vapor)*.86),1.);
            return;
        }
        if(distance>0.) discard;
    }
    float wet=skyIsland.z>0. ? 0. : cityWet(pos);
    float pixel=length(fwidth(pos));
    vec3 surface=vec3(pos,vElev*cityLift);
    vec3 dx=dFdx(surface),dy=dFdy(surface);
    float rockPixel=max(length(dx),length(dy));
    vec2 local=pos/cityHalf;
    bool grotto=realm==1 && geology>=41 && geology<=50;
    float townWeight=townBanks ? 1.-smoothstep(.71,1.,max(abs(local.x),abs(local.y))) : 0.;
    vec2 survey=townBanks ? texture(siteHydro,.5+.5*local).rg : vec2(0.);
    float bankDist=abs(255.*survey.r-128.);
    float river=smoothstep(.57,.93,survey.g);
    float sea=1.-smoothstep(.04,.41,survey.g);
    if(waterLayer) {
        // shallows 使用显式 textureLod，不依赖隐式屏幕导数，仅在真正需要浅滩渐变的分支采样。
        float shelf=mix(shallows(wideWater,wide,floorRect.zw),shallows(nearWater,uv,detailRect.zw),mixIn);
        // 以米为单位绘制水彩色带。沿码头投影内港，堤内消浪，港口以外保留长涌。
        vec2 normal = harbourAxis.zw;
        vec2 delta = pos-harbourAxis.xy;
        vec2 across = vec2(dot(delta,vec2(normal.y,-normal.x)), dot(delta,normal));
        float harbour = 0.;
        if (harbourSize.x>0.) {
            vec2 lens=(across-vec2(0.,.31*harbourSize.x))/(harbourSize.yx*vec2(1.17,.84)+vec2(16.,9.));
            harbour=1.-smoothstep(.65,1.16,length(lens));
        }
        float current=wash(pos*.0032)+.34*wash(pos*.011);
        float detailFade=1.-smoothstep(.32,3.,pixel);
        vec2 flow=harbourSize.x>0. ? across : mat2(.91,-.415,.415,.91)*pos;
        float arc=wash(pos*.019);
        float swell=wash(vec2(.027*flow.x,.094*flow.y+.75*arc));
        float ripple=wash(vec2(.079*flow.x,.27*flow.y+swell*1.2));
        float exposed=sea*(1.-harbour*.87);
        float bankWater=max(shelf,(1.-smoothstep(1.,96.,bankDist))*townWeight*.36);
        float depth=clamp(bankWater+.036*arc+.07*current+.08*harbour,0.,1.);
        vec3 offshore=mix(vec3(.152,.409,.568),vec3(.212,.555,.667),.47+.52*current);
        vec3 water=mix(offshore,vec3(.248,.646,.680),smoothstep(.015,.32,depth));
        water=mix(water,vec3(.565,.790,.706),smoothstep(.27,.72,depth));
        // 冷海转灰蓝，季风和热带岸外的浅滩偏绿。只在海面调色，保留河道和湖泊的底色。
        vec3 polar=mix(vec3(.212,.377,.525),vec3(.564,.742,.772),smoothstep(.0,.57,depth));
        water=mix(water,polar,sea*max(-seaClimate,0.)*.73);
        water+=vec3(-.036,.044,.008)*sea*max(seaClimate,0.)*smoothstep(.04,.3,depth);
        // 低频风带只留若干断开的锋线。远景抑制细纹，避免缩放时闪烁。
        float surfNoise=wash(vec2(.084*flow.x,.13*flow.y));
        float crest=abs(fract(flow.y*.16+1.48*swell+.57*arc+.24*ripple)-.5);
        float glint=(1.-smoothstep(.016,.093,crest))*smoothstep(.155,.44,ripple+.41*surfNoise);
        glint*=smoothstep(-.14,.23,arc+.56*current)*(1.-smoothstep(.26,1.25,pixel));
        water+=detailFade*(vec3(.022,.033,.033)*swell+vec3(.254,.294,.271)*glint)*(.21+.79*exposed);
        float runup=1.-smoothstep(.01,.09,abs(shelf+.055*arc-.51));
        float breaker=runup*smoothstep(-.15,.27,surfNoise)*exposed;
        float foam=breaker*detailFade;
        water=mix(water,vec3(.882,.964,.900),foam*.62);
        // 仅对大漩涡、珊瑚礁、风暴眼等具有水面彩绘的自然奇观柔和融入底图，消除 wet=.6 硬切青边。
        if(waterSurveyMix>0.) {
            vec3 survey=mix(texture(townFloor,wide).rgb,texture(townDetail,uv).rgb,mixIn);
            float blendMask=smoothstep(.44,.86,wet)*(1.-.55*smoothstep(.58,.96,shelf))*waterSurveyMix;
            if(geology>=28 && geology<=30) {
                vec2 along=vec2(dot(pos,siteAxis),dot(pos,vec2(-siteAxis.y,siteAxis.x)));
                float drift=wash(along*vec2(.007,.012))+.31*swell;
                float gleam=wash(along*vec2(.031,.087)+.72*drift)+.26*ripple;
                float bank=smoothstep(.19,.84,shelf+.173*arc);
                if(geology==28) {
                    float lime=smoothstep(.54,.92,survey.g+.062*drift);
                    vec3 spring=mix(vec3(.029,.397,.652),vec3(.126,.801,.749),smoothstep(.328,.714,survey.g));
                    spring=mix(spring,vec3(.667,.864,.528),lime);
                    survey=mix(survey,spring,.65)+.039*gleam;
                    survey=mix(survey,vec3(.843,.982,.834),.374*bank);
                } else if(geology==29) {
                    survey*=vec3(.87,1.04,1.11)+.042*gleam;
                    survey+=vec3(.143,.211,.177)*bank*smoothstep(.19,.51,survey.g);
                } else {
                    // One fragmented sky runs across all the reflective pans.
                    float light=smoothstep(-.18,.61,drift+.17*arc);
                    vec3 sky=mix(vec3(.306,.255,.617),vec3(.391,.825,.925),smoothstep(.183,.72,survey.g));
                    sky=mix(sky,vec3(.988,.782,.867),.71*light);
                    float flash=smoothstep(.381,.751,gleam+.31*drift)*(1.-smoothstep(5.,15.,pixel));
                    survey=mix(survey,sky,.76)+vec3(.26,.27,.23)*(flash+.56*bank);
                }
                blendMask=smoothstep(.41,.92,wet)*waterSurveyMix;
            }
            water=mix(water,survey,blendMask);
        }
        if(geology>0) {
            float chop=wash(pos*.036)+.45*wash(pos*.093);
            float shoal=smoothstep(.05,.62,shelf+.083*chop);
            water+=vec3(.044,.064,.062)*chop*(1.-.76*waterSurveyMix)*(1.-.54*sea)*(1.-smoothstep(8.,38.,pixel));
            if(geology==24 || geology==25 || geology==12 || geology==27) {
                // Wave trains cross the coast along the surveyed sea axis.
                // Local depth colouring fades out before the detail texture ends.
                bool glacier=geology==25;
                bool marsh=geology==12 || geology==27;
                vec2 uvw=vec2(dot(pos,siteAxis),dot(pos,vec2(-siteAxis.y,siteAxis.x)));
                float drift=wash(uvw*vec2(.014,.006))+.36*current;
                float wave=wash(uvw*vec2(.009,.056)+drift)+.59*wash(uvw*vec2(.043,.13)+.67*chop);
                float feather=1.-smoothstep(.39,.84,length(local)+.07*drift);
                vec3 shoals=texture(townDetail,uv).rgb;
                vec3 blue=glacier ? vec3(.062,.223,.323) : vec3(.054,.254,.352);
                vec3 pale=glacier ? vec3(.235,.577,.681) : vec3(.144,.562,.582);
                if(marsh) {
                    blue=geology==12 ? vec3(.066,.257,.319) : vec3(.082,.315,.403);
                    pale=geology==12 ? vec3(.342,.604,.477) : vec3(.336,.684,.629);
                }
                float inlet=smoothstep(-.08,.45,shelf+.11*current+.055*drift);
                vec3 seaBed=mix(blue,pale,.29+.56*inlet+.19*drift+.14*current);
                seaBed=mix(seaBed,shoals,feather*(marsh?.76:.57));
                float foamLine=1.-smoothstep(.008,.103,abs(shelf+.088*chop+.041*wave-.141));
                float breaking=foamLine*smoothstep(-.086,.38,wave+.55*current);
                float light=smoothstep(.42,.78,wave+.36*ripple);
                seaBed+=vec3(.038,.068,.077)*((marsh?.38:.79)*wave+.52*drift+.66*chop)+.089*light;
                seaBed=mix(seaBed,vec3(.81,.971,.947),breaking*(marsh?.114:glacier?.17:.79));
                water=mix(water,seaBed,.94*(1.-smoothstep(1.12,3.91,length(local)+.09*current)));
            }
            if(geology==19||geology==20){
                vec2 wave=vec2(dot(pos,siteAxis),dot(pos,vec2(-siteAxis.y,siteAxis.x)));
                float wind=wash(wave*vec2(.0069,.0097));
                float swell=wash(wave*vec2(.023,.049)+vec2(0.,1.39*wind));
                float ripple=wash(wave*vec2(.047,.109)+wind);
                float strand=smoothstep(.37,.564,swell+.462*ripple);
                float froth=strand*smoothstep(-.13,.27,wind+.67*current);
                float reach=1.-smoothstep(.391,.884,length(local)+.09*current);
                vec3 blue=mix(vec3(.062,.226,.331),vec3(.064,.434,.504),.25+.37*current+.41*wind);
                water=mix(water,blue,(.18+.27*(1.-reach))*reach);
                water+=vec3(.049,.082,.091)*(swell+.442*ripple+.56*wind)*reach;
                water=mix(water,vec3(.749,.918,.888),.205*froth*reach);
            }
            if(geology==4 || geology==9 || geology==11) {
                vec3 pool=mix(vec3(.083,.343,.412),vec3(.236,.609,.581),.36+.52*shoal+.19*current);
                water=mix(water,pool,.59);
            }
            if(geology==10) {
                vec2 q=pos/cityHalf;
                // The reef shelf follows the mapped strike beyond the depth texture.
                float a=dot(q,siteAxis), b=dot(q,vec2(-siteAxis.y,siteAxis.x));
                float axis=.14*sin(a/.44)+.06*sin(6.*a)+.18*wash(pos*.002);
                float across=b-axis;
                float crestDist=abs(across-.23-.053*sin(5.*a));
                float shoals=(1.-smoothstep(.02,.23,crestDist))*smoothstep(-.34,.4,current+wash(pos*.004));
                float bank=1.-smoothstep(.15,.84,abs(across)+.24*current);
                float cover=1.-smoothstep(.54,1.,max(abs(q.x),abs(q.y)));
                float depth=mix(.86-.4*bank-.35*shoals,texture(siteHydro,clamp(.5+.5*q,0.,1.)).r,cover);
                float light=1.-smoothstep(.08,.88,depth+.085*chop);
                vec3 lagoon=mix(vec3(.149,.407,.555),vec3(.075,.72,.698),light);
                float crest=1.-smoothstep(.036,.33,depth+.09*chop);
                lagoon=mix(lagoon,vec3(.646,.871,.728),crest*.87);
                float surf=1.-smoothstep(.022,.095,abs(depth-.27+.077*chop));
                lagoon+=vec3(.32,.24,.22)*surf*smoothstep(.035,.42,wash(pos*.062)+.41*chop);
                water=mix(water,lagoon+.075*chop,mix((.63*bank+.21*shoals)*(1.-smoothstep(.72,2.77,abs(a)+.35*current)),.94,cover));
            }
        }
        if(townWeight>0.) {
            float swell=wash(pos*.024)+.56*wash(pos*.067);
            float width=mix(52.,11.,river)*(1.+.25*current);
            float sandbar=1.-smoothstep(1.,width,bankDist+swell*width*.18);
            vec3 deep=mix(water,vec3(.051,.249,.349),river);
            vec3 shallowsTint=mix(vec3(.231,.479,.436),vec3(.324,.633,.594),sea);
            vec3 surface=mix(deep,shallowsTint,sandbar);
            float breakLine=1.-smoothstep(.25,3.9,abs(bankDist-6.+4.*swell));
            float spray=breakLine*smoothstep(-.13,.38,surfNoise+.6*swell);
            surface+=vec3(.021,.038,.042)*(current+.31*swell)+vec3(.45,.43,.37)*exposed*spray;
            // Return to the regional water by distance from shore, before the survey
            // ends. Deep water used to reveal the square outline of the town.
            float coastMix=1.-smoothstep(48.,121.,bankDist+12.*swell);
            water=mix(water,surface,townWeight*coastMix*(.51+.35*sandbar));
        }
        if(realm==0){
            // Narrow waterways collect more pigment than open water. Follow
            // the surveyed shore, keeping the wave crests of open harbours.
            float inlet=smoothstep(.12,.47,shelf)*(1.-foam)*(1.-.78*sea);
            float stream=current+.47*swell+.28*ripple;
            float bank=1.-smoothstep(.48,.97,wet);
            vec3 channel=mix(vec3(.068,.272,.365),vec3(.247,.519,.538),smoothstep(-.5,.53,stream));
            water=mix(water,channel,.64*inlet*(1.-waterSurveyMix));
            vec3 bankInk=geology==28 ? vec3(.654,.782,.661) : geology==30 ? vec3(.694,.701,.808) : vec3(.054,.207,.271);
            water=mix(water,bankInk,.84*bank);
            water+=.036*paperTooth()+.024*current+.009*swell;
        }
        water=mix(water,sceneWater.rgb*(.38+.98*dot(water,vec3(.30,.55,.15))),sceneWater.a);
        vec3 wetEdgeBase=vec3(.099,.269,.281);
        if(geology==28 || geology==30) wetEdgeBase=vec3(.718,.827,.745);
        if (grotto) {
            float gloss=wash(pos*.047)+.39*wash(pos*.136)+.41*current;
            float shallows=smoothstep(.04,.82,shelf+.16*gloss);
            float rim=1.-smoothstep(.39,.98,wet);
            float lum=clamp(.24+.49*shallows+.12*gloss+.11*swell+.13*rim,0.,1.);
            vec3 pool=geology==50 ? vec3(.056,.152,.136) : vec3(.029,.152,.232);
            vec3 glint=geology==50 ? vec3(.218,.461,.322) : vec3(.118,.664,.637);
            if (geology==44) glint=vec3(.314,.543,.756);
            water=mix(pool,glint,lum);
            if (geology==46) {
                float d=length(local);
                float ring=sin(361.*d+1.13*gloss+2.63*current);
                water+=vec3(.069,.323,.36)*(.89+.21*ring)*exp(-19.*d*d);
            }
            wetEdgeBase=pool*.77;
        }
        color=vec4(mix(wetEdgeBase,water,smoothstep(.10,.54,wet)),1.);
    } else {
        vec3 rgb=mix(texture(townFloor,wide).rgb,texture(townDetail,uv).rgb,mixIn);
        if(wet>.47) discard;
        vec3 turf=cityTurf(rgb,pos,pixel);
        vec3 nrm=normalize(vNormal);
        float steep=1.-clamp(nrm.z,0.,1.);
        // 海岸陆侧过渡：平缓岸线现柔和沙滩与湿沙浸润带，陡峭岬角现湿润海蚀潮痕。
        if(realm==0) {
            float shelf=mix(shallows(wideWater,wide,floorRect.zw),shallows(nearWater,uv,detailRect.zw),mixIn);
            float shoreZone=smoothstep(.04,.46,wet);
            float dryStrand=smoothstep(.28,.82,shelf)*(1.-smoothstep(.06,.38,wet))*(1.-smoothstep(.05,.24,steep));
            float sandGrain=wash(pos*.19)+.45*pigment(floor(pos*1.8))*(1.-smoothstep(.25,1.2,pixel));
            vec3 drySand=mix(turf,vec3(.78,.72,.56)+vec3(.045,.038,.025)*sandGrain,.34*dryStrand*(1.-smoothstep(.15,.58,turf.g-turf.r+.35)));
            turf=drySand;
            if(shoreZone>0.) {
                float flatShore=1.-smoothstep(.08,.32,steep);
                vec3 wetSand=mix(turf*vec3(.72,.69,.62),vec3(.52,.47,.37)+vec3(.03)*sandGrain,.42*flatShore);
                vec3 tideRock=turf*vec3(.54,.55,.57)+vec3(.015,.02,.024);
                vec3 bankCol=mix(tideRock,wetSand,flatShore);
                turf=mix(turf,bankCol,shoreZone*(.62+.24*flatShore));
            }
            // 陡崖与山体程序化非周期天然岩层理 + 垂直岩裂隙：消除 2D 顶视拉伸糊感，同时避免规整正弦等高线斑马纹。
            float cliff=geology>0 ? 0. : smoothstep(.14,.48,steep);
            if(cliff>0.) {
                float cliffFade=1.-smoothstep(4.,28.,pixel);
                float strataWarp=wash(pos*.009)*14.+wash(pos*.028)*4.5;
                float zWarp=vElev+strataWarp;
                float broadBand=wash(vec2(zWarp*.038,(pos.x+pos.y)*.0028));
                float fineBand=wash(vec2(zWarp*.105,(pos.x-pos.y)*.0065));
                float crag=wash(vec2((pos.x-pos.y)*.075,vElev*.022))+
                    .5*wash(vec2((pos.x+pos.y)*.16,vElev*.055));
                float grain=wash(vec2(pos.x*.22,pos.y*.22+vElev*.18))*(1.-smoothstep(.8,6.,pixel));
                float lum=dot(turf,vec3(.30,.55,.15));
                vec3 rockTint=mix(turf,vec3(lum*1.03,lum*.98,lum*.93),cliff*.28);
                float reliefMod=cliffFade*(.16*broadBand+.09*fineBand-.15*smoothstep(.10,.55,-crag)+.07*grain);
                turf=mix(turf,rockTint*(1.+reliefMod),cliff);
            }
        }
        if(townWeight>0. && bankDist<104.) {
            // A low point bar catches gravel and sand. Steep, wave-cut shores expose the rock below.
            float weather=wash(pos*.009)+.5*wash(pos*.026);
            float grit=wash(pos*.147)+.5*wash(pos*.35);
            float slope=length(nrm.xy);
            float bluff=smoothstep(.10,.32,slope+.065*weather);
            float width=mix(26.+13.*sea,13.,river)*(.94+.67*weather)*(1.-.64*bluff);
            float d=bankDist-3.1*grit;
            float beach=1.-smoothstep(.42*width,1.22*width,d);
            float wetSand=1.-smoothstep(1.,.55*width+1.,d);
            float bed=wash(vec2(vElev*.18,(pos.x+pos.y)*.012))+grit*.43;
            vec3 shingle=mix(vec3(.855,.776,.59),vec3(.718,.656,.505),river);
            vec3 pebble=shingle+.115*grit+.065*weather-vec3(.18,.14,.087)*wetSand;
            vec3 rock=vec3(.506,.484,.442)+vec3(.175,.144,.12)*bed+.07*weather;
            float reeds=smoothstep(.01,.36,weather+.3*grit)*(1.-sea)*(1.-bluff);
            float fringe=1.-smoothstep(width,2.28*width+8.,d);
            turf=mix(turf,vec3(.326,.497,.261)+grit*.09,fringe*reeds*.48*townWeight);
            turf=mix(turf,pebble,beach*townWeight*(.844-.32*reeds));
            turf=mix(turf,rock,bluff*(1.-smoothstep(21.,97.,d))*townWeight*.91);
        }
        if(geology==13) {
            // Long, wind-aligned grain disappears below the pixel scale.
            vec2 uv=vec2(dot(pos,siteAxis),dot(pos,vec2(-siteAxis.y,siteAxis.x)));
            float gravel=wash(uv*.0031)+.32*wash(uv*.0121);
            float runout=smoothstep(.47,.96,length(local)+.079*gravel);
            vec3 sand=mix(vec3(.61,.382,.247),vec3(.893,.749,.502),.53+.388*gravel);
            turf=mix(turf,sand,runout*(1.-smoothstep(1.23,2.64,length(local)))*.817);
            float comb=uv.x+.73*wash(uv*vec2(.08,.029))+.116*wash(uv*vec2(.27,.041));
            float speck=pigment(floor(pos*2.6))-.5;
            turf*=1.+(.035*sin(3.25*comb)+.041*speck)*(1.-smoothstep(.36,1.1,pixel));
        } else if(geology==28 || geology==29) {
            float fold=wash(pos*.014)+.37*wash(pos*.074);
            float bed=wash(vec2(vElev*.131+.417*fold,dot(pos,siteAxis)*.029));
            float fleck=wash(pos*.161)+.57*wash(pos*.364);
            if(geology==28) {
                float chalk=smoothstep(.58,.87,rgb.r)*smoothstep(.291,.62,rgb.b);
                vec3 shell=rgb+.076*bed+.047*fleck;
                shell=mix(shell,vec3(.916,.736,.449),.36*steep*smoothstep(.07,.51,fold));
                turf=mix(turf,shell,clamp(chalk+.621*steep,0.,1.));
            } else {
                float cliff=smoothstep(.034,.41,steep+.062*fold);
                vec3 rock=mix(vec3(.23,.277,.289),vec3(.694,.677,.58),.48+.373*bed+.23*fold+.12*fleck);
                float moss=smoothstep(.17,.542,fold+.19*fleck);
                rock=mix(rock,vec3(.17,.292,.142),.451*moss);
                turf=mix(turf,mix(rgb,rock,.58),.94*cliff);
            }
        } else if(geology==30) {
            float crust=smoothstep(.44,.73,rgb.b)*smoothstep(.75,.87,rgb.b-rgb.g+1.);
            if(crust>.018) {
                vec2 p=pos*.037+.27*wash(pos*.013)+.046*wash(pos*.147);
                vec2 m=vec2(9.);
                for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) {
                    vec2 cell=floor(p)+vec2(i,j);
                    vec2 centre=cell+.12+.76*vec2(pigment(cell),pigment(cell+vec2(71.,-43.)));
                    float d=dot(p-centre,p-centre);
                    m=vec2(min(m.x,d),min(m.y,max(m.x,d)));
                }
                float joint=(1.-smoothstep(.011,.074,m.y-m.x))*(1.-smoothstep(2.,9.,pixel));
                float salt=wash(pos*.029)+.32*wash(pos*.154);
                vec3 clay=mix(rgb,vec3(.633,.461,.548),.36*joint)+.061*salt;
                turf=mix(turf,clay,crust);
            }
        } else if(geology==14) {
            float glint=wash(pos*.0042)+.14*wash(pos*.054);
            float shelf=smoothstep(.26,.74,length(local)+glint*.08)*(1.-smoothstep(1.16,2.44,length(local)));
            vec3 slate=mix(vec3(.149,.234,.309),vec3(.615,.746,.812),
                smoothstep(.09,.846,.24+.34*glint+(vElev-coreZ)*.0018-.45*steep));
            turf=mix(turf,slate,shelf*.842);
            turf*=1.+.073*glint;
        } else if(geology==15 || geology==17) {
            // Petal-sized glints and darker leaf gaps, with no striated rock in the grass.
            float fleck=wash(pos*.396)+.35*wash(pos*.875);
            float pollen=smoothstep(.29,.61,fleck)*smoothstep(.02,.28,rgb.r-rgb.g);
            vec3 field=rgb*(1.+.166*fleck)+.031*paperTooth();
            vec3 tip=geology==17?vec3(.983,.656,.127):vec3(1.,.88,.692);
            turf=mix(field,tip,(geology==17?.26:.57)*pollen);
        } else if(geology==12 || geology==27) {
            float bar=wash(pos*.008)+.54*wash(pos*.027);
            float ripple=wash(pos*.107)+.63*wash(pos*.253);
            float rim=1.-smoothstep(1.,7.,vElev+2.4*bar+.67*ripple);
            vec3 grass=geology==27 ? vec3(.476,.611,.389) : vec3(.321,.459,.258);
            vec3 earth=geology==27 ? vec3(.574,.579,.397) : vec3(.556,.475,.319);
            vec3 marsh=mix(grass,earth,smoothstep(-.33,.61,bar+.37*ripple));
            vec3 mud=mix(vec3(.225,.312,.255),vec3(.594,.531,.373),.39+.53*bar);
            marsh=mix(mix(rgb,marsh,.47),mud,.71*rim)+.057*ripple+.031*paperTooth();
            turf=mix(turf,marsh,1.-smoothstep(.46,1.54,length(local)+.111*bar));
        } else if(geology==24 || geology==25) {
            float along=dot(pos,siteAxis);
            float fold=wash(pos*.008)+.34*wash(pos*.016);
            float grain=wash((pos+.27*vElev)*.049)+.42*wash(pos*.121);
            float layer=wash(vec2(along*.006,(vElev+.093*along)*.073)+.21*fold);
            float vein=wash(vec2(vElev*.167+.33*grain,along*.021));
            float face=smoothstep(.052,.33,steep+.091*grain+.052*fold);
            float reach=1.-smoothstep(.86,2.65,length(local)+.082*fold);
            vec3 cliff;
            if(geology==24) {
                vec3 head=mix(vec3(.31,.342,.208),vec3(.698,.619,.411),.46+.37*fold+.22*grain);
                vec3 rock=mix(vec3(.371,.339,.308),vec3(.773,.679,.538),.44+.51*layer+.19*vein+.18*grain);
                float tide=1.-smoothstep(6.,41.,vElev+5.*grain+3.*vein);
                cliff=mix(mix(rgb,head,.53),rock,face*.88);
                cliff=mix(cliff,vec3(.238,.267,.273)+.088*grain,.71*tide);
            } else {
                // Cold rock, wind-packed snow and exposed turquoise ice have
                // separate values. Preserve the cracks cut into the ice tongue.
                float snow=smoothstep(158.,301.,vElev+55.*fold+41.*grain-286.*steep);
                float ice=smoothstep(.203,.41,rgb.b-rgb.r+.127*(rgb.g-rgb.r));
                vec3 shale=vec3(.273,.353,.445)+.102*layer+.082*vein+.121*grain;
                vec3 powder=vec3(.814,.872,.913)+.046*grain+.062*fold;
                cliff=mix(shale,powder,snow);
                cliff=mix(cliff,rgb,.28+.69*ice);
            }
            turf=mix(turf,cliff+.026*paperTooth(),reach);
        } else if(geology==26) {
            float stria=wash(pos*.0121)+.521*wash(pos*.0417)+.24*wash(pos*.153);
            float slope=smoothstep(.081,.414,steep+.069*stria);
            vec3 ice=mix(vec3(.438,.554,.633),vec3(.942,.969,1.),.803+.217*stria);
            vec3 face=vec3(.254,.274,.309)+.061*stria;
            float icePatch=clamp(.582+.318*stria+.631*(rgb.b-rgb.r),.0,.95);
            float snowfield=1.-smoothstep(.49,.818,length(local)-.057*stria);
            turf=mix(rgb,mix(ice,face,slope),snowfield*icePatch);
            turf+=.029*paperTooth();
        } else if(geology==21 || geology==22 || geology==23) {
            float band=wash(pos*.009)+.381*wash(pos*.029);
            float seam=wash(vec2(.036*vElev+.12*band,.003*(pos.y-pos.x)));
            float grain=wash(pos*.085-vElev*.024)+.4*wash(pos*.157);
            float stone=smoothstep(.085,.421,steep+.046*grain+.184*band);
            vec3 grade=vec3(.58,.549,.47)+.085*seam+.096*band;
            if(geology==22) grade=vec3(.337,.268,.253)+.08*seam+.056*band;
            turf=mix(rgb,grade,.751*stone)+.034*grain+.032*paperTooth();
            if(geology!=22) {
                float basin=smoothstep(.21,.42,rgb.g)*(1.-stone);
                turf=mix(turf,vec3(.293,.37,.2)+.112*band+.061*grain,.264*basin);
            }
        } else if(geology==19) {
            float tide=wash(pos*.031)+.42*wash(pos*.068);
            float cliff=smoothstep(.171,.624,steep+.141*tide);
            float stratum=wash(vec2(vElev*.067+tide*.16,pos.y*.032));
            vec3 rocks=mix(vec3(.157,.177,.171),vec3(.563,.47,.36),.43+.28*stratum+.067*tide);
            turf=mix(rgb,rocks,cliff*.77)+.051*tide+.042*paperTooth();
        } else if(geology==18){
            float drift=wash(pos*.003);
            float sand=wash(pos*.033)+.46*wash(pos*.102);
            float talus=wash(vec2(pos.x+pos.y,pos.y-pos.x+vElev)*.008);
            float lens=wash(vec2(vElev+pos.y*.129,pos.x+pos.y)*vec2(.007,.0014)+.29*talus);
            float cap=smoothstep(108.,396.,vElev-coreZ+104.*lens);
            vec3 rock=mix(vec3(.335,.213,.168),vec3(.861,.733,.536),.387+.23*cap+.46*lens+.23*talus+.068*sand);
            vec3 bed=mix(rgb,vec3(.687,.538,.369)+drift*.223,.52*smoothstep(.61,1.32,length(local)));
            turf=mix(bed,rock,smoothstep(.024,.348,steep+.043*sand)*.786);
            turf+=.028*paperTooth()+.034*sand;
        } else if(geology>0 && realm==0) {
            // Project beds in elevation and fractures across the slope, so vertical faces keep their grain.
            float fold=wash(pos*.004)*21.+wash(pos*.019)*5.;
            float bed=vElev+fold+dot(pos,vec2(.044,-.025));
            float band=wash(vec2(bed*.044,dot(pos,vec2(.003,.002))));
            float grain=wash(vec2((pos.x-pos.y)*.067,bed*.034))+.46*wash(vec2((pos.x+pos.y)*.15,bed*.084));
            if(geology!=4 && geology!=5) {
                // Reserve bed-aligned grain for exposed sedimentary faces.
                vec2 drift=pos+vec2(fold,band*16.);
                grain=wash(drift*.022)+.32*wash(drift*.059)*(1.-smoothstep(4.,15.,pixel));
                band=wash(drift*.009);
            }
            float fissure=(1.-smoothstep(.025,.13,abs(grain)))*smoothstep(.02,.31,band-.43*grain);
            float strata=wash(vec2(bed*.16,(pos.x+pos.y)*.015));
            float stone=smoothstep(.033,.32,steep+.067*grain+.032*band);
            vec3 rock=vec3(.52,.49,.445);
            if(geology==2) rock=vec3(.475,.482,.491);
            if(geology==3) rock=vec3(.354,.319,.313);
            if(geology==4 || geology==5) rock=mix(vec3(.55,.37,.29),vec3(.79,.626,.45),.53+.68*band);
            if(geology==6) rock=vec3(.585,.721,.784);
            if(geology==7 || geology==9) {
                float shelf=wash(vec2(bed*.033,(pos.x+pos.y)*.003));
                rock=mix(vec3(.386,.427,.414),vec3(.72,.666,.55),smoothstep(-.36,.46,shelf));
            }
            float detail=1.-smoothstep(3.,18.,pixel);
            rock*=1.+.15*band+detail*(.095*strata+.16*grain-.16*fissure);
            float ice=geology==2 || geology==6 ? smoothstep(.63,.89,turf.b+.07*grain-.32*steep) : 0.;
            turf=mix(turf,rock,stone*(geology==1 || geology==8 ? .42 : .76)*(1.-ice));
            turf*=1.+detail*(.07*grain-.055*fissure*stone);
            float radius=length(pos)/cityHalf;
            if(geology==2 || geology==6) {
                float snowLine=geology==6 ? coreZ-460. : max(1450.,coreZ-825.);
                float wind=wash(pos*.007)+.55*grain;
                if(geology==2) {
                    // One cool, diffuse palette across the rock, wind-packed slopes and snowfield.
                    float high=smoothstep(-540.,190.,vElev-snowLine+157.*wind);
                    float scoured=steep+.068*dot(nrm.xy,vec2(.8,-.6))-.13*wind+.068*band;
                    float exposed=smoothstep(.145,.52,scoured);
                    vec3 shale=vec3(.465,.484,.552)+.071*band+.046*wind+.035*grain;
                    vec3 pack=vec3(.824,.833,.875)+.057*wind+.031*grain;
                    turf=mix(turf,mix(pack,shale,exposed),high*.93);
                } else {
                    float cap=smoothstep(-130.,230.,vElev-snowLine+190.*wind);
                    float snow=cap*(1.-smoothstep(.29,.76,steep-.125*wind));
                    // Let blue ice, moraine and the surveyed firn line show through fresh snow.
                    vec3 firn=vec3(.835,.879,.918)+.064*wind+.028*grain;
                    turf=mix(turf,firn,snow*(.34+.24*smoothstep(.67,.93,turf.r)));
                }
            }
            if(geology==11) {
                vec2 q=pos/cityHalf;
                float a=dot(q,siteAxis), b=dot(q,vec2(-siteAxis.y,siteAxis.x));
                float sand=smoothstep(.29,.97,length(vec2(.84*a,1.83*b))+.3*band+.19*grain);
                float dune=wash(pos*.003)+.4*wash(pos*.019);
                turf=mix(turf,vec3(.79,.651,.43)+.14*dune+.047*grain,sand*.78);
            }
            if(geology==3) {
                float ash=1.-smoothstep(.37,1.84,radius+.23*grain+.33*band);
                float fault=1.-smoothstep(.01,.11,abs(grain+.4*band));
                float hot=(1.-smoothstep(.031,.16,radius))*(1.-smoothstep(12.,220.,vElev-coreZ));
                turf=mix(turf,vec3(.395,.343,.315)*(.98+.23*band+.17*grain),ash*.34);
                turf+=vec3(1.6,.34,.058)*hot*(.26+.94*fault);
            }
        }
        // The pool of light on the rock and the filtered blue on the seafloor
        // inherit the surveyed terrain pigment, including veins and vent glow.
        if(realm==1){
            float light=smoothstep(.3,.91,rgb.r);
            turf=mix(turf*vec3(.51,.46,.57),turf*vec3(.77,.677,.64),light);
            turf+=vec3(.036,.017,.049);
            if(geology==0){
                float deposits=wash(pos*.026)+.461*wash(pos*.054+vElev*.017);
                float basin=wash(pos*.011+.38*deposits)+.3*wash(vec2(pos.x*.051,vElev*.18));
                vec3 mineral=mix(vec3(.057,.081,.122),vec3(.118,.268,.251),.392+.992*basin);
                float bare=smoothstep(.1,.37,steep+.149*deposits);
                turf=mix(turf*vec3(.67,.79,.921),mineral,.489+.241*basin-.191*bare);
                turf+=.098*deposits+.041*paperTooth();
                float paths=smoothstep(.069,.331,rgb.r-rgb.b+.044*deposits);
                float luminous=smoothstep(.038,.167,rgb.g-rgb.r);
                turf=mix(turf,rgb*vec3(.822,.696,.597)*(.942+.272*deposits+.056*paperTooth()),paths);
                turf=mix(turf,rgb*vec3(.611,.863,.945)*(.974+.177*deposits),luminous);
            } else if (grotto) {
                vec2 plane=pos+vElev*vec2(.16,.28);
                float grain=wash(plane*.041)+.42*wash(plane*.117);
                float bedding=wash(vec2(dot(plane,vec2(.009,.005)),vElev*.081+.24*grain));
                float rib=wash(pos*.012+vec2(.47*bedding,.23*grain));
                float stepFace=smoothstep(.05,.41,steep);
                float seam=1.-smoothstep(.024,.194,abs(bedding+.41*rib+.09*grain));
                float pattern=.109*grain+.057*bedding+.146*rib-.047*stepFace*seam+.041*paperTooth();
                vec3 mineral=rgb*vec3(.73,.76,.87)+vec3(.017,.032,.062);
                if (geology==41 || geology==45 || geology==49) mineral=rgb*vec3(.79,.736,.62)+vec3(.014,.026,.031);
                if (geology==42 || geology==43 || geology==46) mineral=mix(mineral,vec3(.087,.218,.248),.54);
                if (geology==48) mineral=mix(mineral,vec3(.076,.15,.238),.41);
                turf=mineral*(1.+pattern*1.74)+vec3(.073,.134,.179)*pattern;
                if (geology==43) turf+=vec3(.064,.323,.287)*smoothstep(.029,.51,wet);
                if (geology==46) turf+=vec3(.089,.322,.341)*exp(-12.6*dot(local,local));
                if (geology==50) turf+=vec3(.059,.142,.037)*smoothstep(.06,.54,grain);
            }
         } else if(geology==16) {
            float flake=wash(pos*.097+vElev*.024)+.44*wash(pos*.174);
            float tube=smoothstep(.13,.51,rgb.r);
            float ledge=sin(vElev*.326+2.16*flake);
            turf=rgb+vec3(.041,.046,.034)*flake+.062*paperTooth();
            turf*=1.+.058*tube*ledge;
            turf=mix(turf,vec3(.052,.169,.218),steep*.45);
        } else if(realm==2){
            float sand=smoothstep(.01,.24,rgb.r-rgb.b);
            turf=mix(turf*vec3(.65,.876,.966),vec3(.23,.46,.505)+.27*turf,sand);
        }
        turf=mix(turf,sceneLand.rgb*(.38+.98*dot(turf,vec3(.30,.55,.15))),sceneLand.a);
        // 暖日光 + 冷天光半球光照，增强山体、绝壁与海岸岬角的立体层次。
        bool dryRock=geology==2 || geology==3 || geology==4 || geology==5 || geology==18 || (geology>=21 && geology<=23) || geology==26;
        float exposure=0.;
        if(realm==0 && geology>0 && geology!=13 && geology!=12 && geology!=27) {
            exposure=smoothstep(.018,.204,steep);
            if (geology==14 || geology==6) exposure*=.65;
            float visible=exposure*(1.-smoothstep(12.,42.,rockPixel));
            if (visible>.01) {
                // Retain a little of the actual escarpment angle where smoothed
                // vertex normals would round off a crest. Reject edge-on facets.
                if (dryRock) {
                    vec3 tri=cross(dx,dy);
                    tri*=sign(tri.z)/max(.0001,length(tri));
                    nrm=normalize(mix(nrm,tri,.36*visible*smoothstep(.55,.92,dot(nrm,tri))));
                }
                turf=weatheredRock(turf,nrm,visible,rockPixel);
            }
        }
        vec3 sunDir=normalize(vec3(-.56,-.41,.715));
        float sunAmt=max(0.,dot(nrm,sunDir));
        float hemi=.5+.5*nrm.z;
        vec3 litColor=turf*(vec3(.44,.48,.55)*hemi+vec3(.16,.15,.14)+vec3(.68,.63,.54)*sunAmt);
        // 保持与原 shade 相当的整体明度，避免平坦农田过曝或过暗。
        float flatBoost=mix(1.,clamp(shade/max(.001,dot(vec3(.30,.55,.15),vec3(.44,.48,.55)*hemi+vec3(.16,.15,.14)+vec3(.68,.63,.54)*sunAmt)),.86,1.14),1.-smoothstep(.05,.25,steep));
        if(geology>0) {
            vec3 sky=vec3(.569,.602,.661)*(.84+.16*nrm.z);
            litColor=turf*(sky+vec3(.625,.585,.519)*sunAmt*landLight.x)*landLight.y;
            if(geology==13) {
                vec3 amber=vec3(.604,.507,.492)+vec3(.59,.626,.641)*sunAmt*landLight.x;
                litColor=turf*amber*landLight.y;
            } else if(geology==2) {
                float scatter=.32+.68*landLight.x;
                vec3 diffuse=vec3(.596,.62,.68)+vec3(.531,.492,.453)*sunAmt*scatter;
                litColor=turf*diffuse*mix(1.,landLight.y,.55);
            }
            if(geology==14) {
                litColor=turf*(vec3(.338,.458,.658)+vec3(.418,.475,.499)*sunAmt)*landLight.y;
            }
            float haze=1.-exp(-.000065*length(pos-cityCenter));
            if(realm==2){
                float lightwell=exp(-4.8*dot(local,local));
                vec3 sea=mix(vec3(.027,.077,.147),vec3(.036,.23,.313),lightwell);
                litColor=mix(litColor,sea,.161+.362*smoothstep(.23,.95,length(local)));
            }else if(grotto){
                float fissure=wash(local*5.73)+.36*wash(local*17.16);
                float d=length(local)+.047*fissure;
                float shaft=exp(-14.71*d*d);
                vec3 sky=vec3(.314,.404,.517)+vec3(.48,.46,.31)*shaft;
                litColor=turf*(sky+vec3(.48,.47,.432)*sunAmt*landLight.x)*(.83+.17*fissure);
                vec3 mist=geology==49?vec3(.136,.061,.095):vec3(.033,.074,.119);
                if(geology==41 || geology==45) mist=vec3(.083,.065,.102);
                litColor=mix(litColor,mist,.073+.64*smoothstep(.132,.647,d));
            }else if(realm==0){
                litColor=mix(litColor,vec3(.716,.789,.84),haze*.72);
            }
            flatBoost=1.;
        }
        vec3 paint=litColor*flatBoost;
        if(realm==0 && geology!=13 && geology!=14 && geology!=15) {
            float edgeShade=1.-smoothstep(.03,.56,sunAmt*landLight.x);
            float value=dot(paint,vec3(.30,.55,.15));
            vec3 shadow=mix(vec3(.058,.202,.236),vec3(.485,.618,.605),value);
            // A horizontal bench below a cliff receives the same skylight as
            // the cliff itself. A blue pigment here would read as standing water.
            if (dryRock) shadow=mix(paint,vec3(.92,1.03,1.15)*value,.36);
            paint=mix(paint,shadow,.60*edgeShade);
            float warmth=dryRock ? .041 : .17-.14*exposure;
            paint=mix(paint,vec3(.974,.893,.642),warmth*smoothstep(.77,.99,sunAmt));
        }
        color=vec4(paint,1.);
    }
    // Fade the edge of a local survey into coastal haze until the surrounding
    // region arrives. A world tree can extend beyond the port's map on entry.
    if(realm!=0 && skyIsland.z<=0.) {
        // No surface hinterland belongs in an undersea trench or a cave.
        // Ease the outer slopes into the same water column or unlit vault.
        vec2 st=pos/cityHalf;
        float ridge=wash(st*3.87)+.41*wash(st*10.4)+.095*wash(st*37.);
        float gulf=length(st*vec2(.938,1.))+.057*ridge;
        float outlying=max(max(abs(st.x),abs(st.y)),gulf*.83);
        float tissue=.57+.38*ridge+.19*wash(st*1.56);
        vec3 farRock=mix(vec3(.037,.035,.061),vec3(.237,.188,.205),tissue);
        if (grotto)
            farRock=mix(vec3(.017,.018,.041),vec3(.087,.102,.161),tissue);
        vec3 deepSea=mix(vec3(.016,.047,.103),vec3(.039,.19,.244),tissue);
        vec3 surround=realm==1?farRock:deepSea;
        color.rgb=mix(color.rgb,surround,smoothstep(.618,.986,outlying));
    } else if(rootCoast){
        vec2 delta=abs(wide-.5)*2.;
        float mist=smoothstep(.68,.93,max(delta.x,delta.y)+.13*wash(pos*.002));
        if(mist>0.){
            vec3 sea=vec3(.45,.66,.70)+.16*wash(pos*.0017);
            vec3 haze=mix(sea,vec3(.95,.955,.88),.54+.47*wash(pos*.003)+.19*wash(pos*.014));
            color.rgb=mix(color.rgb,haze,mist);
        }
    } else if(previewEdge && skyIsland.z<=0.) {
        // 周边广域地形尚未到达时，将核心测绘框外的裙边柔和淡入大气薄雾，消除 CLAMP_TO_EDGE 拉伸条纹与直切海面。
        vec2 delta=abs(wide-.5)*2.;
        float distOut=max(delta.x,delta.y)+.09*wash(pos*.0018);
        float mist=smoothstep(.84,1.27,distOut);
        if(mist>0.) {
            vec3 landFog=vec3(.825,.812,.762)+.035*wash(pos*.0024);
            vec3 seaFog=vec3(.485,.655,.735)+.04*wash(pos*.002);
            // A low-resolution shoreline fades into the haze. Reusing the clamped
            // last wet pixel here would extend every inlet in a straight line.
            float level=log2(max(1.,float(textureSize(wideWater,0).x)*.11));
            float coast=textureLod(wideWater,wide,level).r;
            vec3 targetFog=mix(landFog,seaFog,smoothstep(.06,.94,coast));
            color.rgb=mix(color.rgb,targetFog,mist);
        }
    }
}`;
    return class CityScene {
        private readonly gl: WebGL2RenderingContext;
        private readonly ground: WebGLProgram;
        private readonly sky: CityExtent | null;
        private readonly mesh: CityHeightGrid;
        private readonly layers: { draw(frame: CitySceneFrame): void; dispose(): void }[] = [];
        private readonly uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
        private readonly textures: WebGLTexture[] = [];
        private readonly n: number;
        private readonly half: number;
        private overview: TerrainRect | null = null;
        private detail: TerrainRect | null = null;
        private readonly texSize = new Map<number, [number, number]>();
        private floorVersion = 0;
        private lastDrawKey = '';
        private timer = 0;
        private cx = 0;
        private cy = 0;
        private minH = 0;
        private maxH = 0;
        private baseH = 0;
        // Refit the overview on resize until the first manual camera gesture.
        private townSpan = 0;
        private pose: TerrainPose;
        private pointers = new Map<number, XY>();
        private down: XY | null = null;
        private dragAnchor: { x: number; y: number; h: number } | null = null;
        private readonly onBlur = () => {
            this.pointers.clear();
            this.down = null;
            this.dragAnchor = null;
        };
        scale = 1;
        private readonly m: CityViewport;
        private readonly r: CityGroundRenderer;
        private readonly area: CityExtent;
        private readonly compact: boolean;
        private readonly plane: (c: TerrainPose, x: number, y: number, z: number) => XY;
        private hydroTex: WebGLTexture | null = null;
        constructor(
            m: CityViewport,
            surface: TerrainRenderer,
            r: CityGroundRenderer,
            area: CityExtent,
            compact: boolean,
            pose: TerrainPose,
            plane: (c: TerrainPose, x: number, y: number, z: number) => XY,
            mesh: CityHeightGrid
        ) {
            this.m = m;
            this.r = r;
            this.area = area;
            this.compact = compact;
            this.plane = plane;
            const { gl, program, mods } = surface;
            const paint = (key:string) => mods?.paint(gl,program,key) ?? program;
            this.gl = gl;
            const initialLift = Number.isFinite(pose.lift) && (pose.lift === 0 || pose.lift >= 0.1) ? pose.lift : 1;
            this.pose = {
                ...pose,
                lift: initialLift,
                focal: Math.max(1, m.vw * 1.9, m.vh * 2.8)
            };
            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function')
                window.addEventListener('blur', this.onBlur);
            if (typeof document !== 'undefined' && typeof document.addEventListener === 'function')
                document.addEventListener('visibilitychange', this.onVisibility);
            // Keep the cached survey and 2D city untouched, even when the mesh family changes.
            const source = r.sk;
            const arch = source ? mods?.architecture(source.params.tradition) : undefined;
            const archDef = arch ? TRADITIONS[arch.style] : undefined;
            const sk = source && arch && archDef && source.params.tradition !== arch.style
                ? { ...source, params: { ...source.params, tradition: arch.style, palette: null,
                    axes: { ...source.params.axes, culture: archDef.family } } }
                : source;
            this.sky = sk?.params.wonderCityForm === 'city-floating' ? CityDistricts.extent(sk) : null;
            if (sk?.params.wonderCityForm === 'city-under')
                mesh = { ...mesh, heights: CityDistricts.excavate(mesh, CityDistricts.extent(sk)) };
            this.mesh = mesh;
            this.half = mesh.half;
            this.n = Math.sqrt(mesh.heights.length);
            this.ground = paint('floor')(vertex, fragment);
            gl.useProgram(this.ground);
            const natProto = this.r.wonderInput?.naturalSite?.proto ?? '';
            const heading = (['nat-arches','nat-icefjord','nat-mangrove','magic-tidemeadow'].includes(natProto)
                ? sk?.siteGeo?.topography?.heading : this.r.wonderInput?.naturalSite?.geoMeta?.heading) ?? 0;
            gl.uniform2f(gl.getUniformLocation(this.ground, 'siteAxis'), Math.cos(heading), Math.sin(heading));
            gl.uniform1f(gl.getUniformLocation(this.ground, 'coreZ'), mesh.heights[(mesh.heights.length - 1) / 2]);
            const geology: Record<string, number> = {
                'nat-travertine': 28, 'nat-sinkholes': 29, 'magic-saltglass': 30,
                'nat-summit': 2, 'nat-volcano': 3, 'nat-canyon': 4, 'nat-rift': 4, 'nat-mesa': 5,
                'nat-arches': 24, 'nat-icefjord': 25, 'magic-tidemeadow': 27,
                'cave-hourglass': 41, 'cave-pillars': 42, 'cave-cascades': 43, 'cave-roses': 44,
                'cave-fossils': 45, 'cave-pearl': 46, 'cave-sleeper': 47, 'cave-curtains': 48,
                'cave-breath': 49, 'cave-roots': 50,
                'magic-frost': 6, 'nat-strait': 7, 'nat-forest': 8, 'nat-waterfall': 9,
                'nat-smokers': 16, 'sea-bluehole': 16, 'sea-whalefall': 16, 'sea-brine': 16, 'sea-harp': 16,
                'sea-ribbons': 16, 'sea-pumice': 16, 'sea-snow': 16,
                'magic-fall': 9, 'nat-reef': 10, 'nat-oasis': 11, 'nat-mangrove': 12, 'nat-dunes': 13, 'magic-veil': 14, 'magic-mistflowers': 15, 'sea-fans':16,'magic-amber':17,'magic-skysteps':18,'magic-tortoise':19, 'magic-tidewall':20,'nat-pinnacles':21,'magic-candles':22,'magic-belfry':23,'magic-risesnow':26
            };
            const material = geology[natProto] ?? (this.r.wonderInput?.naturalSite?.geoMeta?.isIce ? 6 : 1);
            gl.uniform1i(gl.getUniformLocation(this.ground, 'geology'), natProto ? material : 0);
            const climate = sk?.landscape.zone;
            const waterTint = climate === 'tundra' || climate === 'boreal' ? -1
                : climate === 'rainforest' || climate === 'monsoon' || climate === 'savanna' ? 1 : 0;
            gl.uniform1f(gl.getUniformLocation(this.ground, 'seaClimate'), waterTint);
            const basin = sk && CityHarbor.basin(sk.docks);
            if (basin) {
                gl.uniform4f(gl.getUniformLocation(this.ground, 'harbourAxis'), basin.cx, basin.cy, basin.dx, basin.dy);
                gl.uniform2f(gl.getUniformLocation(this.ground, 'harbourSize'), basin.reach, basin.span);
            }
            const hasReefHydro = natProto === 'nat-reef' && !!sk?.siteGeo;
            const hasTownBanks = !!mesh.banks && !hasReefHydro;
            gl.uniform1i(gl.getUniformLocation(this.ground, 'siteHydro'), hasReefHydro || hasTownBanks ? hydroUnit : 0);
            gl.uniform1i(gl.getUniformLocation(this.ground, 'townBanks'), Number(hasTownBanks));
            const surveyWaterProtos = new Set([
                'magic-maelstrom',
                'magic-tortoise',
                'magic-tidewall',
                'magic-storm',
                'magic-spring',
                'magic-ringsea',
                'magic-shatter',
                'nat-greatlake'
            ]);
            const stained = ['nat-travertine', 'nat-sinkholes', 'magic-saltglass', 'magic-skywater'].includes(natProto);
            const waterSurveyMix = stained ? 0.96 : natProto === 'nat-reef' ? 0.26 : surveyWaterProtos.has(natProto) ? 0.72 : natProto === 'nat-delta' ? 0.22 : 0;
            gl.uniform1f(gl.getUniformLocation(this.ground, 'waterSurveyMix'), waterSurveyMix);
            const deep = r.wonderInput?.deep;
            const region =
                sk?.params.wonderCityForm === 'city-under' || deep?.kind === 'cave'
                    ? 'cave'
                    : deep || natProto === 'nat-smokers'
                      ? 'reef'
                      : 'ground';
            gl.uniform1i(gl.getUniformLocation(this.ground, 'realm'), region === 'cave' ? 1 : region === 'reef' ? 2 : 0);
            if (mods) {
                gl.uniform4f(gl.getUniformLocation(this.ground, 'sceneLand'), ...mods.tint(region));
                gl.uniform4f(gl.getUniformLocation(this.ground, 'sceneWater'), ...mods.tint('water'));
            }
            try {
                if (sk) {
                    const plans = CityWonders.plans(r);
                    this.mesh = mesh = CityWonders.siteTerrain(r, plans, mesh);
                    if (r.wonderInput?.workSite) {
                        CityWorks.grade(r, mesh);
                        const cut = CityWorks.section(r);
                        if (cut) {
                            gl.useProgram(this.ground);
                            gl.uniform4f(gl.getUniformLocation(this.ground, 'workAxis'), cut.x, cut.y, cut.u, cut.v);
                            gl.uniform1f(gl.getUniformLocation(this.ground, 'workWidth'), cut.width);
                        }
                    }
                    this.layers.push(new CityWater(gl, paint('banks'), sk));
                    if (!this.sky && sk.params.wonderCityForm !== 'city-under')
                        this.layers.push(new CityFields(gl, paint('fields'), sk));
                    this.layers.push(new CityRoads(gl, paint('roads'), sk, deep?.kind));
                    const shadows = new CityShadows(gl, paint('shadow'));
                    this.layers.push(shadows);
                    const addCaster = (layer: {
                        draw(frame: CitySceneFrame, shadow?: boolean): void;
                        dispose(): void;
                    }) => {
                        this.layers.push(layer);
                        shadows.casters.push(layer);
                    };
                    const heightAt = (x: number, y: number) => this.rawHeight(x, y);
                    const { district, reserved } = CityDistricts.build(r, mesh, this.sky, heightAt);
                    addCaster(new CityBuildings(gl, paint('buildings'), sk, reserved, arch, heightAt));
                    addCaster(new CityScenery(gl, paint('scenery'), sk, mods, arch));
                    addCaster(new CityCourtyards(gl, paint('walls'), sk));
                    if (sk.pastures?.length) addCaster(new CityPastures(gl, paint('pastures'), sk));
                    const structure =
                        sk.station || r.wonderInput?.workSite
                            ? CityWorks.build(r)
                            : r.wonderInput?.heritage
                              ? CityRuins.heritage(sk, r.wonderInput.heritage.kind)
                              : undefined;
                    if (plans.length || structure?.data.length)
                        addCaster(new CityWonders.Layer(gl, paint(r.wonderInput?.workSite || sk.station ? 'works' : 'wonders'), plans, sk.params.tradition, structure, mods));
                    if (district.data.length) {
                        const layer = new CityWonders.Layer(gl, paint('wonders'), [], sk.params.tradition, district);
                        // The island is terrain. Projecting its underside darkens the entire town.
                        if (this.sky) this.layers.push(layer);
                        else addCaster(layer);
                    }
                    if (r.wonderInput?.naturalSite || sk.siteGeo?.topography || sk.treeGates || r.wonderInput?.ancientPort === 'root')
                        addCaster(new CityNaturals(gl, paint('naturals'), r));
                    const harbor = new CityHarbor(gl, paint('harbor'), sk, r.wonderInput?.ancientPort);
                    if (r.wonderInput?.ancientPort === 'root') addCaster(harbor);
                    else this.layers.push(harbor);
                    if (r.wonderInput?.refuge?.kind === 'dome') {
                        const { cx, cy, width, height } = CityDistricts.extent(sk);
                        this.layers.push(
                            new CityDomes(gl, paint('reef'), [{ x: cx, y: cy, r: Math.max(width, height) * 0.51 }], true)
                        );
                    }
                    if (sk.deep?.sealed && sk.deep.shells.length)
                        this.layers.push(new CityDomes(gl, paint('reef'), sk.deep.shells));
                } else if (r.wonderInput?.naturalSite) this.layers.push(new CityNaturals(gl, paint('naturals'), r));
                const reef = r.wonderInput?.naturalSite?.proto === 'nat-reef' ? sk?.siteGeo : undefined;
                const useBanks = !!mesh.banks && !reef;
                const units = [0, 1, 2, 5, 6];
                if (reef || useBanks) units.push(hydroUnit);
                for (const unit of units) {
                    const texture = gl.createTexture()!;
                    this.textures.push(texture);
                    gl.activeTexture(gl.TEXTURE0 + unit);
                    gl.bindTexture(gl.TEXTURE_2D, texture);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, unit ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, unit ? gl.LINEAR : gl.NEAREST);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                    if (!unit)
                        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, this.n, this.n, 0, gl.RED, gl.FLOAT, mesh.heights);
                    if (unit === hydroUnit && useBanks && mesh.banks) {
                        this.hydroTex = texture;
                        const { size, pixels } = mesh.banks;
                        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, size, size, 0, gl.RG, gl.UNSIGNED_BYTE, pixels);
                        gl.generateMipmap(gl.TEXTURE_2D);
                    } else if (unit === hydroUnit && reef) {
                        this.hydroTex = texture;
                        // Water vertices stay level. A separate depth field reveals the submerged reef and channels.
                        const depth = new Uint8Array(reef.elev.length);
                        for (let i = 0; i < depth.length; i++) depth[i] = clamp(-reef.elev[i] * 6, 0, 255);
                        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, reef.n, reef.n, 0, gl.RED, gl.UNSIGNED_BYTE, depth);
                        gl.generateMipmap(gl.TEXTURE_2D);
                    }
                }
                this.updateHeightRange();
                this.focus(area, true);
            } catch (error) {
                this.dispose();
                throw error;
            }
        }

        private fit(b: CityExtent) {
            return Math.min(this.m.vw / Math.max(1, b.width), this.m.vh / Math.max(1, b.height));
        }
        // Fit the surveyed town in the same perspective as projectTerrain. At a given
        // depth d, a point spans +/- halfFrame * (1 / scale - d) in view metres.
        // Intersect those constraints to centre the visible silhouette, even at a bend
        // in the coast where two corners of the map's rectangular extent are empty.
        private frameTown(sk: NonNullable<CityGroundRenderer['sk']>) {
            const c = this.pose;
            const { cx, cy } = this.area;
            // Leave a control column for the compass and zoom buttons, even in a narrow map pane.
            const margin = Math.min(68, this.m.vw * 0.12);
            const halfW = Math.max(1, Math.min(this.m.vw * this.townSpan / 2, this.m.vw / 2 - margin));
            const halfH = Math.max(1, this.m.vh * this.townSpan / 2);
            let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity, nearest = -Infinity;
            const include = (x: number, y: number) => {
                const dx = x - cx, dy = y - cy;
                const u = dx * c.cos - dy * c.sin, v = dx * c.sin + dy * c.cos;
                const ground = (this.rawHeight(x, y) - this.baseH) * c.lift;
                // Leave room for rooflines and gate towers above the ground.
                for (const z of [ground, ground + 16]) {
                    const h = v * c.tiltCos - z * c.tiltSin;
                    const d = (v * c.tiltSin + z * c.tiltCos) / c.focal;
                    left = Math.min(left, u - halfW * d);
                    right = Math.max(right, u + halfW * d);
                    top = Math.min(top, h - halfH * d);
                    bottom = Math.max(bottom, h + halfH * d);
                    nearest = Math.max(nearest, d);
                }
            };
            // Match TownView.layoutBounds: include the main street of an open town,
            // but leave distant villages and mountain-pass wing walls out of the shot.
            const walls = sk.fort?.walls ?? [];
            const blocks: readonly { kind: number; bbox?: ArrayLike<number>; village?: boolean; suburb?: boolean }[] = sk.blocks;
            for (const { bbox: box, village, suburb } of blocks) {
                if (!box || (village && (walls.length || !suburb))) continue;
                include(box[0], box[1]);
                include(box[2], box[1]);
                include(box[0], box[3]);
                include(box[2], box[3]);
            }
            const path = (points: ArrayLike<number>) => {
                for (let i = 0; i < points.length; i += 2) include(points[i], points[i + 1]);
            };
            for (const wall of walls) if (sk.city?.kind !== 'pass' || wall.kind !== 'wing') path(wall.pts);
            for (const dock of sk.docks) path(dock.poly);
            if (!Number.isFinite(left)) {
                this.scale = Math.min(3.4, this.townSpan * this.fit(this.area));
                return;
            }
            // A harbour arm or one long approach street can put the middle of the
            // silhouette over water. Aim towards the town's surveyed centre, using
            // the spare room on each axis and at most 15% extra camera distance.
            let distance = Math.max((right - left) / (2 * halfW), (bottom - top) / (2 * halfH));
            let du = (left + right) / 2, dv = (top + bottom) / (2 * c.tiltCos);
            const core = sk.sitePlan;
            // A small root landing can lie well away from the road junction. Keep both
            // in the measured frame. A visible mother tree has its own panorama in focus().
            const landing = this.r.wonderInput?.ancientPort === 'root' && !sk.terrainImage?.buttress?.stem &&
                sk.docks.length > 0 && distance < 1 / 3.4;
            if (core?.kind === 'city' && !landing) {
                const dx = core.cx - cx, dy = core.cy - cy;
                const u = dx * c.cos - dy * c.sin;
                const z = (this.rawHeight(core.cx, core.cy) - this.baseH) * c.lift;
                const h = (dx * c.sin + dy * c.cos) * c.tiltCos - z * c.tiltSin;
                const centred = Math.max(Math.max(right - u, u - left) / halfW, Math.max(bottom - h, h - top) / halfH);
                distance = Math.min(centred, distance * 1.15);
                du = clamp(u, right - halfW * distance, left + halfW * distance);
                dv = clamp(h, bottom - halfH * distance, top + halfH * distance) / c.tiltCos;
            }
            this.cx = cx + du * c.cos + dv * c.sin;
            this.cy = cy + dv * c.cos - du * c.sin;
            const shift = dv * c.tiltSin / c.focal;
            // projectTerrain clips at w = .375. Keep the nearest roof behind that plane.
            this.scale = 1 / Math.max(1 / (landing ? 6.5 : 3.4), distance - shift, (nearest - shift) / 0.62);
        }
        focus(b = this.area, entering = false) {
            this.cx = b.cx;
            this.cy = b.cy;
            const fit = this.fit(b);
            const sk = this.r.sk;
            const trunk = sk?.terrainImage?.buttress?.stem;
            this.townSpan = 0;
            if (b.district) {
                // Inspector bounds include a street or waterfront margin. Keep the same
                // framing for a revisit and for every stage of the original footprint.
                this.scale = Math.min(5.2, 1.055 * fit);
            } else if (entering && trunk && this.r.wonderInput?.ancientPort === 'root') {
                const width = Math.max(4220, Math.abs(trunk.cx - b.cx) + b.width / 2 + 2200);
                this.cx =
                    (trunk.cx + b.cx) * 0.5 +
                    Math.sign(trunk.cx - b.cx) * Math.min(630, Math.abs(trunk.cx - b.cx) * 0.37);
                this.cy = trunk.cy - (870 * this.pose.tiltSin) / Math.max(0.5, this.pose.tiltCos);
                this.scale = Math.min(this.m.vw / (1.17 * width), this.m.vh / 4510);
            } else if (entering && sk?.treeGates?.length) {
                // Include the cut rim and the gate approaches, not only the city floor.
                this.cx = b.cx;
                this.cy = b.cy - 76;
                this.scale = 0.73 * this.fit(b);
            } else if (entering && this.sky) {
                this.cx = this.sky.cx;
                this.cy = this.sky.cy;
                this.scale = 0.84 * this.fit(this.sky);
            } else if (entering && (this.r.wonderInput?.refuge?.kind === 'dome' || sk?.deep?.shells?.length === 1)) {
                const shell = sk?.deep?.shells[0];
                const extent = shell
                    ? { cx: shell.x, cy: shell.y, width: 2 * shell.r, height: 2 * shell.r }
                    : CityDistricts.extent(sk!);
                this.cx = extent.cx;
                this.cy = extent.cy;
                this.scale = 0.92 * this.fit(extent);
            } else if (b === this.area && sk && this.m.detail.site?.kind === 'city' && this.m.detail.selected?.kind === 'city') {
                this.townSpan = entering ? 0.90 : 0.76;
            } else {
                const natural = this.r.wonderInput?.naturalSite;
                if (entering && natural?.proto === 'nat-greatlake') {
                    this.scale = Math.min(this.m.vw, this.m.vh) / (this.half * 1.92);
                } else if (entering && natural?.siteMode === 'landmark-ground') {
                    const height = LandmarkKits.height(natural.proto, LandmarkKits.seed(natural.worldSeed, natural.id)) * LandmarkTerrain.metresPerUnit(natural.siteHalf);
                    const { tiltCos, tiltSin, cos, sin } = this.pose;
                    const shift = height * (natural.proto === "magic-tortoise" ? -.123 : .34) * tiltSin / Math.max(.52, tiltCos);
                    this.cx -= sin * shift;
                    this.cy -= cos * shift;
                    this.scale = Math.min(this.m.vw / (natural.siteHalf * 1.58),
                        this.m.vh / (natural.siteHalf * (1.12 * tiltCos + .57) + height * tiltSin * .814));
                } else if (entering && this.r.wonderInput?.deep && this.r.wonderInput.wonderSite) {
                    const radius = this.r.wonderInput.wonderSite.compoundRadius;
                    this.scale = Math.min(this.m.vw / (radius * 2.41), this.m.vh / (radius * 2.22));
                } else if (entering && natural && this.r.sk) {
                    const span = natural.proto === 'nat-waterfall' || natural.proto === 'magic-fall' ? 0.73
                        : ['magic-spring', 'magic-hub'].includes(natural.proto) ? 0.94
                        : ['nat-reef', 'nat-oasis', 'magic-crystal', 'magic-rift', 'magic-grove'].includes(natural.proto) ? 1.58
                        : ['nat-canyon', 'nat-rift'].includes(natural.proto) ? 1.44
                        : natural.proto === 'nat-summit' ? 2.3 : natural.proto === 'nat-volcano' ? 1.94 : 2.05;
                    this.scale = Math.min(fit, Math.min(this.m.vw, this.m.vh) / (this.half * span));
                } else {
                    this.scale =
                        entering && this.r.sk
                            ? Math.min(3.4, Math.max(1.06 * fit, Math.min(1.65, fit * 4)))
                            : Math.min(6, 0.79 * fit);
                }
            }
            this.baseH = this.smoothBase(this.cx, this.cy);
            if (this.townSpan && sk) this.frameTown(sk);
            this.pose.cx = this.cx;
            this.pose.cy = this.cy;
            this.pose.scale = this.scale;
            this.dragAnchor = null;
            this.lastDrawKey = '';
            this.m.drawDynamic();
        }
        private updateHeightRange() {
            const h = this.mesh.heights;
            let lo = Infinity,
                hi = -Infinity;
            for (let i = 0; i < h.length; i++) {
                const v = h[i];
                if (v < lo) lo = v;
                if (v > hi) hi = v;
            }
            this.minH = Number.isFinite(lo) ? lo : 0;
            this.maxH = Number.isFinite(hi) ? hi : 0;
        }
        private rawHeight(x: number, y: number) {
            const { heights: h, rim, reach } = this.mesh,
                n = this.n;
            const axis = (v: number) =>
                rim +
                clamp((v / this.half + 1) * 0.5, 0, 1) * (n - 1 - 2 * rim) +
                Math.sign(v) * rim * Math.sqrt(clamp((Math.abs(v) - this.half) / reach, 0, 1));
            const u = axis(x),
                v = axis(y);
            const i = Math.min(n - 2, Math.floor(u)),
                j = Math.min(n - 2, Math.floor(v)),
                k = i + j * n;
            const a = u - i,
                b = v - j,
                t = 1 - a - b;
            return t >= 0
                ? h[k] * t + h[k + 1] * a + h[k + n] * b
                : -h[k + n + 1] * t + h[k + 1] * (1 - b) + h[k + n] * (1 - a);
        }
        private height(x: number, y: number) {
            return this.rawHeight(x, y) * this.pose.lift;
        }
        private baseZ(lift = this.pose.lift) {
            return this.baseH * lift;
        }
        // 使用宽半径低通圆盘核计算镜头的空间平滑参考高度，降低单点中心权重，防止经过峡谷壁、火山口或悬崖时 cityBase 阶跃。
        private smoothBase(x: number, y: number) {
            let r = Math.max(420, this.half * 0.34);
            if (this.sky) r = Math.min(r, Math.max(120, Math.min(this.sky.width, this.sky.height) * 0.25));
            let sum = this.rawHeight(x, y) * 0.06;
            const r1 = r * 0.48;
            for (let i = 0; i < 8; i++) {
                const a = (i * Math.PI) / 4;
                sum += this.rawHeight(x + Math.cos(a) * r1, y + Math.sin(a) * r1) * 0.0525;
            }
            for (let i = 0; i < 12; i++) {
                const a = ((i + 0.5) * Math.PI) / 6;
                sum += this.rawHeight(x + Math.cos(a) * r, y + Math.sin(a) * r) * (0.52 / 12);
            }
            return clamp(sum, this.minH, this.maxH);
        }
        // 沿相机视线自高（近）向低（远）单调步进并二分求精，保证大落差奇观陡壁下永不震荡发散且优先命中迎面山体。
        private point(x: number, y: number): XY {
            const c = this.pose;
            const base = this.baseZ(c.lift);
            const p0 = this.plane(c, x, y, 0);
            if (!Number.isFinite(p0[0]) || !Number.isFinite(p0[1])) return [c.cx, c.cy];
            if (c.lift <= 0 || this.maxH <= this.minH + 1e-3) return p0;
            const unit = 10;
            const p1 = this.plane(c, x, y, unit * c.scale);
            if (!Number.isFinite(p1[0]) || !Number.isFinite(p1[1])) return p0;
            const dx = (p1[0] - p0[0]) / unit,
                dy = (p1[1] - p0[1]) / unit;
            const slope = Math.hypot(dx, dy);
            if (slope < 1e-5) return p0;
            const high = this.maxH * c.lift + 2;
            const low = this.minH * c.lift - 2;
            const span = Math.max(1, high - low);
            const cell = (this.half * 2) / Math.max(1, this.n - 1 - 2 * this.mesh.rim);
            const steps = clamp(Math.ceil((slope * span) / Math.max(8, cell * 0.65)), 28, 128);
            const at = (z: number): XY => [p0[0] + dx * (z - base), p0[1] + dy * (z - base)];
            let prevZ = high;
            for (let i = 0; i <= steps; i++) {
                const z = i === steps ? low : high - (span * i) / steps;
                const pt = at(z);
                if (this.height(pt[0], pt[1]) >= z) {
                    if (i === 0) return pt;
                    let lo = z,
                        hi = prevZ;
                    for (let k = 0; k < 10; k++) {
                        const mid = (lo + hi) * 0.5;
                        const mpt = at(mid);
                        if (this.height(mpt[0], mpt[1]) >= mid) lo = mid;
                        else hi = mid;
                    }
                    return at(lo);
                }
                prevZ = z;
            }
            return p0;
        }
        private maxSafeScale(ah = this.baseH): number {
            const c = this.pose;
            const headroom = Math.max(0, this.maxH - this.baseH, ah - this.baseH);
            const denom = headroom * Math.max(0, c.lift) * Math.max(0.25, c.tiltCos);
            if (!(denom > 1e-6) || !(c.focal > 0)) return 10;
            return clamp((0.58 * c.focal) / denom, 0.25, 10);
        }
        // 将锁定的世界三维锚点 (ax, ay, ah) 精确投影到目标屏幕坐标 (x, y)，同时按斜率安全上限平滑跟随 baseH。
        private placeAnchor(ax: number, ay: number, ah: number, x: number, y: number, factor: number): boolean {
            this.townSpan = 0;
            const c = this.pose;
            const minScale = Math.min(0.8, Math.max(0.07, this.fit(this.area) * 0.46));
            const maxScale = Math.max(minScale, this.maxSafeScale(ah));
            c.scale = this.scale = clamp(this.scale * factor, minScale, maxScale);
            const solve = (bh: number): [number, number, boolean] => {
                const [px, py] = this.plane(c, x, y, (ah - bh) * c.lift * c.scale);
                if (!Number.isFinite(px) || !Number.isFinite(py)) return [this.cx, this.cy, false];
                const rawX = c.cx + ax - px,
                    rawY = c.cy + ay - py;
                const nx = clamp(rawX, -this.half, this.half),
                    ny = clamp(rawY, -this.half, this.half);
                return [nx, ny, nx !== rawX || ny !== rawY];
            };
            let [nx, ny, clamped] = solve(this.baseH);
            const dist = Math.hypot(nx - this.cx, ny - this.cy);
            let nextBaseH = this.baseH;
            if (dist > 1e-3) {
                const targetH = this.smoothBase(nx, ny);
                const tanTilt = c.tiltSin / Math.max(0.25, c.tiltCos);
                const maxDeltaH = (0.16 * dist) / Math.max(0.25, c.lift * Math.max(0.4, tanTilt));
                nextBaseH = this.baseH + clamp(targetH - this.baseH, -maxDeltaH, maxDeltaH);
                [nx, ny, clamped] = solve(nextBaseH);
            }
            this.baseH = nextBaseH;
            c.cx = this.cx = nx;
            c.cy = this.cy = ny;
            this.motion();
            this.m.drawDynamic();
            return clamped;
        }
        private move(sx: number, sy: number, x: number, y: number, factor: number) {
            const [ax, ay] = this.point(sx, sy);
            this.placeAnchor(ax, ay, this.rawHeight(ax, ay), x, y, factor);
        }
        pan(key: string, distance: number) {
            this.dragAnchor = null;
            const x = this.m.vw / 2,
                y = this.m.vh / 2;
            const dx = key === 'ArrowLeft' ? distance : key === 'ArrowRight' ? -distance : 0;
            const dy = key === 'ArrowUp' ? distance : key === 'ArrowDown' ? -distance : 0;
            this.placeAnchor(this.cx, this.cy, this.baseH, x + dx, y + dy, 1);
        }
        zoomAt(x: number, y: number, factor: number) {
            this.dragAnchor = null;
            const [ax, ay] = this.point(x, y);
            this.placeAnchor(ax, ay, this.rawHeight(ax, ay), x, y, factor);
        }
        pointer(e: PointerEvent) {
            const id = e.pointerId,
                x = e.offsetX,
                y = e.offsetY;
            if (e.type === 'pointerdown') {
                try {
                    this.m.cv.setPointerCapture(id);
                } catch {
                    // 忽略合成或失焦指针事件的捕获失败
                }
                this.pointers.set(id, [x, y]);
                this.down = this.pointers.size === 1 ? [x, y] : null;
                if (this.pointers.size === 1) {
                    const [ax, ay] = this.point(x, y);
                    this.dragAnchor = { x: ax, y: ay, h: this.rawHeight(ax, ay) };
                } else {
                    this.dragAnchor = null;
                }
                return;
            }
            const last = this.pointers.get(id);
            if (!last) return;
            if (this.down && Math.hypot(x - this.down[0], y - this.down[1]) > 4) this.down = null;
            if (e.type === 'pointermove') {
                this.pointers.set(id, [x, y]);
                if (this.down) return;
                const other = Array.from(this.pointers.entries()).find(([key]) => key !== id)?.[1];
                if (!other) {
                    if (!this.dragAnchor) {
                        const [ax, ay] = this.point(last[0], last[1]);
                        this.dragAnchor = { x: ax, y: ay, h: this.rawHeight(ax, ay) };
                    }
                    const clamped = this.placeAnchor(this.dragAnchor.x, this.dragAnchor.y, this.dragAnchor.h, x, y, 1);
                    if (clamped) {
                        const c = this.pose;
                        const [ax, ay] = this.plane(c, x, y, (this.dragAnchor.h - this.baseH) * c.lift * c.scale);
                        if (Number.isFinite(ax) && Number.isFinite(ay)) {
                            this.dragAnchor.x = ax;
                            this.dragAnchor.y = ay;
                        }
                    }
                } else {
                    this.dragAnchor = null;
                    const [a, b] = other;
                    const prevDist = Math.hypot(last[0] - a, last[1] - b);
                    const nextDist = Math.hypot(x - a, y - b);
                    const factor = prevDist >= 10 && nextDist >= 10 ? clamp(nextDist / prevDist, 0.5, 2) : 1;
                    this.move((last[0] + a) / 2, (last[1] + b) / 2, (x + a) / 2, (y + b) / 2, factor);
                }
            } else {
                this.pointers.delete(id);
                this.dragAnchor = null;
                if (this.down && e.type === 'pointerup') {
                    const [gx, gy] = this.point(x, y);
                    this.m.detail.selectAt(
                        this.m.vw / 2 + (gx - this.cx) * this.scale,
                        this.m.vh / 2 + (gy - this.cy) * this.scale
                    );
                }
                this.down = null;
            }
        }
        private motion() {
            clearTimeout(this.timer);
            this.timer = window.setTimeout(() => {
                this.timer = 0;
                this.m.drawDynamic();
            }, 140);
        }
        setRegion(heights: Float32Array) {
            const { gl } = this;
            const town = this.r.sk;
            if (town?.params.wonderCityForm === 'city-under')
                heights = CityDistricts.excavate({ ...this.mesh, heights }, CityDistricts.extent(town));
            // Reapply the same local earthworks when the outer survey arrives.
            if (town)
                heights = CityWonders.siteTerrain(this.r, CityWonders.plans(this.r), { ...this.mesh, heights }).heights;
            this.mesh.heights = heights;
            if (this.r.wonderInput?.workSite) CityWorks.grade(this.r, this.mesh);
            this.updateHeightRange();
            this.baseH = clamp(this.baseH, this.minH, this.maxH);
            if (this.dragAnchor) this.dragAnchor.h = this.rawHeight(this.dragAnchor.x, this.dragAnchor.y);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.textures[0]);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.n, this.n, gl.RED, gl.FLOAT, heights);
            this.overview = this.detail = null;
            this.floorVersion++;
            this.lastDrawKey = '';
            this.m.drawDynamic();
        }

        // One wide map covers movement. Repaint the high resolution inset only after the camera rests.
        private paint(unit: number, rect: TerrainRect, size: number) {
            const { gl, r } = this;
            const width = Math.max(1e-3, rect.right - rect.left),
                height = Math.max(1e-3, rect.bottom - rect.top);
            const s = size / Math.max(width, height);
            const w = Math.max(1, Math.round(s * width)),
                h = Math.max(1, Math.round(s * height));
            if (r.canvas.width !== w) r.canvas.width = w;
            if (r.canvas.height !== h) r.canvas.height = h;
            const cam = {
                cx: (rect.left + rect.right) / 2,
                cy: (rect.top + rect.bottom) / 2,
                s,
                w,
                h,
                dpr: 1,
                city3d: true
            };
            r.draw(cam);
            const colorTex = unit === 1 ? this.textures[1] : this.textures[2];
            const waterTex = unit === 1 ? this.textures[3] : this.textures[4];
            const prev = this.texSize.get(unit);
            const sameSize = !!prev && prev[0] === w && prev[1] === h;
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, colorTex);
            if (sameSize) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, r.canvas);
            else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, r.canvas);
            gl.generateMipmap(gl.TEXTURE_2D);
            r.drawWaterMask(cam);
            gl.activeTexture(gl.TEXTURE0 + unit + 4);
            gl.bindTexture(gl.TEXTURE_2D, waterTex);
            if (sameSize) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RED, gl.UNSIGNED_BYTE, r.canvas);
            else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, r.canvas);
            gl.generateMipmap(gl.TEXTURE_2D);
            if (!sameSize) this.texSize.set(unit, [w, h]);
            this.floorVersion++;
            return rect;
        }
        private updateFloor(b: TerrainRect) {
            const { r, half, compact } = this,
                limit = compact ? 1280 : 2304;
            const farExtent = Math.max(Math.abs(b.left), Math.abs(b.right), Math.abs(b.top), Math.abs(b.bottom));
            const needsWide =
                !this.overview ||
                (Boolean(r.region) &&
                    farExtent > this.overview.right &&
                    this.overview.right < 52000 &&
                    (!this.timer || farExtent > this.overview.right * 1.04));
            if (needsWide) {
                const h = r.region
                    ? Math.min(
                          52000,
                          Math.max(half * 3.8, 3.2 * Math.max(this.area.width, this.area.height), farExtent * 1.45, 12000)
                      )
                    : half;
                this.overview = this.paint(1, { left: -h, top: -h, right: h, bottom: h }, compact ? 1024 : 1536);
            }
            const d = this.detail;
            const w = b.right - b.left,
                h = b.bottom - b.top;
            if (
                d &&
                (this.timer ||
                    (b.left >= d.left &&
                        b.right <= d.right &&
                        b.top >= d.top &&
                        b.bottom <= d.bottom &&
                        d.right - d.left <= w * 2.2))
            )
                return;
            this.detail = this.paint(
                2,
                {
                    left: b.left - w * 0.13,
                    right: b.right + w * 0.13,
                    top: b.top - h * 0.13,
                    bottom: b.bottom + h * 0.13
                },
                limit
            );
        }
        draw(world: TerrainPose, month: number, lift: number) {
            const { gl, m } = this;
            if (typeof gl.isContextLost === 'function' && gl.isContextLost()) return;
            const p = this.pose,
                w = m.vw,
                h = m.vh;
            const resized = p.width !== w || p.height !== h;
            if (p.cos !== world.cos || p.sin !== world.sin || p.tiltSin !== world.tiltSin || p.lift !== lift) {
                this.townSpan = 0;
                this.motion();
            }
            Object.assign(p, world, {
                lift,
                focal: Math.max(1, w * 1.9, h * 2.8)
            });
            if (resized && this.townSpan && this.r.sk) this.frameTown(this.r.sk);
            p.cx = this.cx;
            p.cy = this.cy;
            p.scale = this.scale;
            const minScale = Math.min(0.8, Math.max(0.07, this.fit(this.area) * 0.46));
            const safeMaxScale = Math.max(minScale, this.maxSafeScale(this.baseH));
            if (this.scale > safeMaxScale) p.scale = this.scale = safeMaxScale;
            const dpr = Math.min(devicePixelRatio, Math.sqrt((this.compact ? 1250000 : 3500000) / Math.max(1, w * h)), 1.8);
            const cv = m.cv,
                target = gl.canvas,
                width = Math.max(1, Math.round(w * dpr)),
                height = Math.max(1, Math.round(h * dpr));
            if (target.width !== width || target.height !== height) {
                target.width = width;
                target.height = height;
                gl.viewport(0, 0, width, height);
            }
            m.detail.camera = { cx: this.cx, cy: this.cy, w, h, s: this.scale, dpr };
            const ctx = cv.getContext('2d')!;
            ctx.save();
            ctx.resetTransform();
            ctx.clearRect(0, 0, cv.width, cv.height);
            ctx.restore();
            const points = [this.point(0, 0), this.point(w, 0), this.point(0, h), this.point(w, h)];
            const xs = points.map((pt) => clamp(pt[0], -52000, 52000)),
                ys = points.map((pt) => clamp(pt[1], -52000, 52000));
            const bounds = {
                left: Math.min(...xs),
                right: Math.max(...xs),
                top: Math.min(...ys),
                bottom: Math.max(...ys)
            };
            if (this.r.month !== month) {
                this.r.month = month;
                this.overview = this.detail = null;
            }
            this.updateFloor(bounds);
            const moving = !!this.timer;
            const drawKey = [
                this.cx,
                this.cy,
                p.scale,
                p.cos,
                p.sin,
                p.tiltCos,
                p.tiltSin,
                p.lift,
                this.baseH,
                width,
                height,
                month,
                Number(moving),
                this.floorVersion,
                Number(Boolean(this.r.region))
            ].join('|');
            if (drawKey === this.lastDrawKey) return;
            this.lastDrawKey = drawKey;
            const base = this.baseZ(p.lift);
            const bind = (program: WebGLProgram) => {
                gl.useProgram(program);
                let locations = this.uniforms.get(program);
                if (!locations) {
                    locations = new Map();
                    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
                    for (let k = 0; k < count; k++) {
                        const info = gl.getActiveUniform(program, k);
                        if (!info) continue;
                        locations.set(info.name, gl.getUniformLocation(program, info.name));
                    }
                    this.uniforms.set(program, locations);
                }
                const u = (name: string) => locations.get(name) ?? null;
                gl.uniform2f(u('cityCenter'), this.cx, this.cy);
                if (this.sky)
                    gl.uniform4f(u('skyIsland'), this.sky.cx, this.sky.cy, this.sky.width * 0.5, this.sky.height * 0.5);
                gl.uniform4f(u('citySpin'), p.cos, p.sin, p.tiltCos, p.tiltSin);
                gl.uniform3f(u('cityLens'), w, h, p.focal);
                gl.uniform1f(u('cityScale'), p.scale);
                gl.uniform1f(u('cityHalf'), this.half);
                gl.uniform1f(u('cityBase'), base);
                gl.uniform1f(u('cityLift'), p.lift);
                gl.uniform2f(u('cityRim'), this.mesh.rim, this.mesh.reach);
                gl.uniform1i(u('cityDem'), 0);
                const setRect = (texture: string, key: string, unit: number, b: TerrainRect) => {
                    gl.uniform1i(u(texture), unit);
                    gl.uniform4f(u(key), b.left, b.top, Math.max(1e-3, b.right - b.left), Math.max(1e-3, b.bottom - b.top));
                };
                setRect('townFloor', 'floorRect', 1, this.overview!);
                setRect('townDetail', 'detailRect', 2, this.detail!);
                gl.uniform1i(u('wideWater'), 5);
                gl.uniform1i(u('nearWater'), 6);
            };
            gl.bindVertexArray(null);
            gl.disable(gl.BLEND);
            gl.enable(gl.DEPTH_TEST);
            gl.depthMask(true);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            if (this.hydroTex) {
                gl.activeTexture(gl.TEXTURE0 + hydroUnit);
                gl.bindTexture(gl.TEXTURE_2D, this.hydroTex);
            }
            bind(this.ground);
            const groundLocs = this.uniforms.get(this.ground);
            const getGroundLoc = (name: string) => {
                if (groundLocs?.has(name)) return groundLocs.get(name) ?? null;
                const loc = gl.getUniformLocation(this.ground, name);
                groundLocs?.set(name, loc);
                return loc;
            };
            gl.uniform1i(
                getGroundLoc('rootCoast'),
                Number(this.r.wonderInput?.ancientPort === 'root' && !this.r.region)
            );
            gl.uniform1i(
                getGroundLoc('previewEdge'),
                Number(!this.r.region && !this.r.wonderInput?.deep)
            );
            const waterLayerLoc = getGroundLoc('waterLayer');
            for (const water of [false, true]) {
                gl.uniform1i(waterLayerLoc, Number(water));
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, (this.n + 3) * 2 * (this.n + 1));
            }
            const margin = 110;
            const frame: CitySceneFrame = {
                gl,
                pose: p,
                bind,
                moving,
                terrainVertices: (this.n + 3) * 2 * (this.n + 1),
                bounds: {
                    left: bounds.left - margin,
                    right: bounds.right + margin,
                    top: bounds.top - margin,
                    bottom: bounds.bottom + margin
                }
            };
            for (const layer of this.layers) layer.draw(frame);
        }
        private readonly onVisibility = () => {
            if (typeof document !== 'undefined' && !document.hidden) {
                this.lastDrawKey = '';
                this.m.drawDynamic();
            }
        };
        dispose() {
            clearTimeout(this.timer);
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function')
                window.removeEventListener('blur', this.onBlur);
            if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function')
                document.removeEventListener('visibilitychange', this.onVisibility);
            this.pointers.clear();
            this.down = null;
            this.dragAnchor = null;
            for (const layer of this.layers) layer.dispose();
            for (const texture of this.textures) this.gl.deleteTexture(texture);
            this.hydroTex = null;
            this.gl.deleteProgram(this.ground);
        }
    };
})();
