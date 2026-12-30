// Operations retain the dimensions of the plan. All points are in its local
// frame (including the original entrance bearing for harbours and bridges).

function hasCliffFort(plan: WonderPlan): boolean {
    return plan.proto === 'fort-cliff' && !['ruin', 'lost', 'unfinished', 'hurt', 'breach'].includes(plan.state);
}

// Site-specific structures use the surveyed frame, span and subsidiary
// buildings from the common plan. Return true when replacing a generic mass.
function cityWonderCentre(m: WonderMesh, plan: WonderPlan, op: WonderOp, p: WonderPalette,
    tree: (x:number,y:number,z:number,r:number,paint?:number)=>void): boolean {
    const id = plan.proto;
    const {stone,wall,wood,shade,gold} = p;
    const [x,y,w,d] = op.args.map(Number);
    const cx=x+w/2, cy=y+d/2, {min,max,sin,cos,PI} = Math;
    const red=0xa13829, slate=0x374d57, dark=0x403635, bronze=0xb99053;
    const column=(u:number,v:number,z:number,h:number,r:number,c=wood)=>m.ring(c,u,v,z,r,h,r*.86,8);
    const hall=(u:number,v:number,z:number,b:number,t:number,h:number,color=slate)=>{
        m.box(wood,u,v,z,b,t,.5);
        m.box(0xe8ceb1,u,v,z+.5,b*.78,t*.68,h*.62);
        for(const s of [-1,1])for(let i=-2;i<=2;i++) {
            const a=u+b*i*.219;
            column(a,v+s*t*.41,z+.48,h*.64,min(.43,b*.024),red);
            if (i<2)m.box(0x564137,a+b*.11,v+s*t*.346,z+h*.25,b*.13,.13,h*.3);
        }
        m.box(red,u,v,z+.64*h,b*.96,t*.96,h*.075);
        m.box(color,u,v,z+.715*h,b*1.12,t*1.12,h*.33,0,b*.72,t*.1);
        m.box(bronze,u,v,z+h*1.045,b*.86,.52,.38);
        for(const s of [-1,1])for(const k of [-1,1])
            m.beam(color,[u+s*b*.36,v,z+h*1.04],[u+s*b*.58,v+k*t*.55,z+h*.82],.24);
    };
    const pier=(u:number,v:number,b:number,t:number,z:number,paint=wood)=>{
        m.box(paint,u,v,z-.46,b,t,.46);
        const posts=max(2,Math.ceil(b/5));
        for(const s of [-1,1])for(let i=0;i<=posts;i++){
            const a=u+.93*b*(i/posts-.5);
            column(a,v+s*t*.402,-1.6,z+1.3,.29);
        }
    };
    const blooms=(u:number,v:number,h:number,r:number,c:number)=>{
        m.ring(0x477354,u,v,h,r,.73*r,.75*r,7);
        m.ring(c,u,v,h+.73*r,r*.76,.46*r,r*.19,7);
    };
    if ((id==='palace-water'||id==='sanc-sea') && op.type==='hall'){
        pier(cx,cy,w*1.11,d*1.31,2);
        m.z+=2;
        return false;
    }
    if (op.type==='gardenPool' && (id==='palace-water'||id==='sanc-sea')){
        const z=2, shrine=id==='sanc-sea';
        pier(cx,cy,w*.58,d*.69,z);
        hall(cx,cy,z,w*.50,d*.53,shrine?10.8:9,shrine?slate:0x376962);
        if(!shrine)hall(cx,cy,z+9,w*.31,d*.33,6,0xb88632);
        for(const s of [-1,1]){
            pier(cx+s*w*.35,cy,w*.18,3.8,z);
            pier(cx+s*w*.427,cy+d*.57,3.2,d*1.23,z);
            for(const k of [-1,1])m.box(red,cx+s*w*.427+k*1.37,cy+d*.57,z+.72,.19,d*1.23,.32);
            for(let i=0;i<7;i++)for(const k of [-1,1])column(cx+s*w*.427+k*1.37,cy+d*i*.19,z,1.18,.19,red);
        }
        pier(cx,cy+d*1.265,w*.76,3.8,z);
        pier(cx,cy+d*.74,4,d*.84,z);
        if(shrine){
            const v=cy-d*.65;
            for(const s of [-1,1]){
                column(cx+s*5.2,v,-1.8,14.7,.79,red);
                for(const k of [-1,1]){
                    column(cx+s*5.2,v+k*2.2,-1.8,6,.38,red);
                    m.beam(red,[cx+s*5.2,v+k*2.2,3.6],[cx+s*5.2,v,6.2],.37);
                }
            }
            m.box(red,cx,v,10,15,1,.91);
            m.box(red,cx,v,12.36,17.6,1.4,1.09);
            m.box(slate,cx,v,13.45,18,1.65,.53);
            for(const s of [-1,1])m.beam(slate,[cx+s*7.2,v,13.63],[cx+s*10,v,14.18],.42);
            m.box(gold,cx,v,10.9,1.6,.95,1.62);
        }
        return true;
    }
    if (op.type==='gardenPool' && (id==='garden-myriad'||id==='garden-floating')){
        const floating=id==='garden-floating';
        const colors=[0xd17664,0xcac65a,0xeeb999,0x759541,0xc86352];
        const n=floating?4:5, b=w/(n+1);
        for(let i=0;i<n;i++) for(const side of [-1,1]) {
            const u=cx+(i-(n-1)/2)*b, v=cy+side*d*(.22+.03*sin(i*2+side)), t=d*.23;
            const top=floating?.84:1.04;
            if(floating){
                for(let j=-2;j<=2;j++)
                    m.beam(wood,[u+b*j*.136,v-t*.55,-.1],[u+b*j*.136,v+t*.55,-.1],.48);
                m.box(0x987348,u,v,.24,b*.78,t,.39);
                m.box(0x819558,u,v,.63,b*.7,t*.88,.21);
                for(const k of [-1,1])m.box(0xe3ba7c,u+k*b*.36,v,.61,.31,t,.4);
                m.box(wood,u,cy+side*d*.111,.27,1.25,d*.233,.31);
            }else{
                m.ring(0x897757,u,v,-1,b*.41,1.46,b*.34,10,t*.51);
                m.ring(0x90a95a,u,v,.46,b*.34,.58,b*.3,10,t*.41);
                if(i%2===0)hall(u,v,top,b*.51,t*.5,5.4,side>0?0x3e6e62:0x344b5b);
            }
            if(floating||i%2!==0) tree(u,v,top,2.1+(i%3)*.46,i%2?0x457447:0x93ac50);
            for(let j=0;j<8;j++) {
                const a=PI*j/4;
                blooms(u+b*(floating?.27:.28)*cos(a),v+t*.32*sin(a),top,1.1+.35*cos(i+side+j),colors[(i+j+1)%5]);
            }
        }
        pier(cx,cy,w,3.0,1.08);
        if(!floating){
            for(const k of [-1,1]){
                for(let i=0;i<15;i++){
                    const u=x+w*(i+.5)/15,v=cy+k*d*.68;
                    tree(u,v,.11,2.4+sin(i*k),i%3?0x4c7746:0xbf6c58);
                    blooms(u,v+k*3.7,.12,1.67,colors[(i+1)%5]);
                }
                pier(cx+k*w*.333,cy,2.45,d,1.2);
            }
            for(const s of [-1,1]) {
                for(const j of [-1,1]){
                    const a=cx+s*w*.63, b=cy+d*j*.328;
                    m.box(0x839a59,a,b,.06,w*.185,d*.539,.41);
                    m.box(0xc8b181,a,b,.48,w*.152,1.3,.15);
                    for(let q=0;q<5;q++)for(const side of [-1,1]){
                        const u=a+w*(q-2)*.031;
                        tree(u,b+d*.185*side,.47,1.8+cos(q*2),q%2?0xcb835f:0x68864e);
                        blooms(u,b+d*.086*side,.47,1.32,colors[q]);
                    }
                }
                hall(cx+s*w*.629,cy,1,w*.13,d*.129,6.23,0x3f7057);
            }
            hall(cx,cy,1.08,13,8,6.7);
        }
        return true;
    }
    if(id==='tomb-island' && op.type==='gardenPool'){
        for(let i=0;i<6;i++)tree(cx+w*.24*sin(i*1.65),cy+d*(i-2.5)/7,.25,3.7+i%3,0x42594a);
        if(x<0){
            const cap=d*.625;
            m.box(stone,0,-13,.01,5.3,110,.36);
            for(const s of [-1,1]){
                for(let i=0;i<7;i++){
                    const u=28*s+sin(i)*4, v=-54+i*12;
                    m.box(0x8c7967,u,v,0,7.1,5.7,.77);
                    m.box(0xb99d79,u,v,.77,5.64,4.33,2.09,0,4.61,3.72);
                    m.box(0xd1b98c,u,v,2.86,6.24,4.71,2.31,0,.72,.58);
                }
                for(let i=0;i<11;i++)tree(s*6.32,i*9.45-61,.09,2.82,0x31583a);
            }
            for(let i=0;i<18;i++)m.box(stone,0,24+i,.03,8.9,1.11,.1+i*.075);
            for(let i=0;i<13;i++)m.box(stone,0,110+i,.03,8.9,1.11,1.25-i*.095);
            for(let i=-2;i<=2;i++){
                const v=cap+i*d*.124;
                pier(0,v,9,d*.127,1.55-.16*Math.abs(i),stone);
                for(const s of [-1,1]){
                    column(s*4,v,.4,2.48,.43,wall);
                    m.box(wall,s*4,v,2.23,.53,d*.127,.51);
                }
            }
            for(let i=0;i<15;i++){
                const a=PI*(i/7.5),u=-w*.19+w*1.22*cos(a),v=-.21*d+.726*d*sin(a);
                if(Math.abs(u)>6) m.box(0x958672,u,v,-.24,3.1,3.5,3.8+sin(i*2),a,2.9,2.91);
            }
        }
        return true;
    }

    if (hasCliffFort(plan) && op.type === 'courtyardEnclosure') {
        const rx = w / 2, ry = d / 2;
        const outline = [
            [-.97,-.43],[-.89,-.83],[-.56,-.97],[.18,-.98],[.74,-.93],[.94,-.68],
            [.98,-.12],[.95,.48],[.74,.81],[.41,.91],[.18,1],[-.18,1],[-.49,.95],[-.8,.82],[-.97,.42]
        ];
        const rand = (i:number) => {
            const v = Math.sin(i*17.326 + plan.seed*.005) * 1642.572;
            return v - Math.floor(v);
        };
        const pine = (u:number,v:number,z:number,h:number) => {
            column(u,v,z-.35,h*.8,h*.043,0x694628);
            for(let n=0;n<3;n++) {
                m.ring([0x274a36,0x3e6444,0x658355][n],u,v,z+h*(.2+n*.212),
                    h*(.286-n*.047),h*.404,h*.013,7,h*(.249-n*.043),n);
            }
        };
        const rock = (u:number,v:number,z:number,r:number,h:number,key:number) => {
            const loop = (k:number) : WonderPoint[] => Array.from({length:7},(_,j)=>{
                const ang=j*PI*2/7+key;
                const radius=r*(1-.24*k)*(.77+.35*rand(key*23+j));
                return [u+radius*cos(ang)+r*k*.103,v+radius*sin(ang)*.87,
                    z + h*([-1,.35,.82][k]+.18*rand(j+key))];
            });
            const mid=loop(1);
            m.shell(0x7d766a,loop(0),mid,false);
            m.shell(key%2 ? 0xa19782 : 0x978973,mid,loop(2));
        };
        // One continuous cliff rim. The lower beds spread out into an uneven
        // apron, leaving the riverside houses clear of the southern escarpment.
        const rim:WonderPoint[][]=[];
        let k=0;
        for(let i=0;i<outline.length;i++){
            const a=outline[i],b=outline[(i+1)%outline.length];
            const pieces=Math.ceil(Math.hypot((a[0]-b[0])*rx,(a[1]-b[1])*ry)/6);
            for(let j=0;j<pieces;j++,k++){
                const u=(a[0]+(b[0]-a[0])*j/pieces)*rx;
                const v=(a[1]+(b[1]-a[1])*j/pieces)*ry;
                const irregular=sin(k*.31)*.044+sin(k*.76)*.04+rand(k)*.047;
                const southern=v>ry*.62;
                const nearGate = southern && Math.abs(u)<34;
                const overhang=(southern?.19:.35)+irregular;
                const levels=[0,.082,.118,.282,.37,.506,.538,.734,.807,.95,1.16];
                const section: WonderPoint[]=levels.map((t,l)=>{
                    const fault=(.56*sin(.32*k)+.28*cos(k*.58)+.18*sin(.94*k+l*.17));
                    const radius=nearGate?1.002+.205*t+.014*t*fault:1.016+t*overhang+(l%2===0?.028:0)+.032*fault
                        + (.024+.047*t)*rand(k*97+l) + (.026+t*.025)*cos(k*.72);
                    return [cx+u*radius,cy+v*radius,l===0?.16:-61*t+fault*4.1+rand(k)*1.43];
                });
                rim.push(section);
            }
        }
        const strata=[0x82765e,0xa6987c,0x756957,0x99896d,0x776c5e,0xaea088,0x837668,0x98896d,0x70695e,0x70695a];
        for(let i=0;i<rim.length;i++){
            const a=rim[i],b=rim[(i+1)%rim.length];
            const ledge=rand(i+500);
            m.tri(ledge>.68?0x898c59:0x8f915f,[cx,cy,.16],a[0],b[0]);
            for(let j=0;j<strata.length;j++){
                const c=strata[j];
                m.tri(c,a[j],b[j],b[j+1]);
                m.tri(ledge<.42?c:((c&0xfefefe)-0x050504),a[j],b[j+1],a[j+1]);
            }
            if(a[0][1]>cy+ry*.61 && Math.abs(a[0][0]-cx)<36)continue;
            if (ledge>.54) {
                const [u,v,z]=a[8], size=4+rand(103+i)*5;
                rock(u,v,z,size,6+rand(i)*14,i);
                if(ledge>.9) pine(u+1,v,z+5+rand(i)*11,5+rand(i)*4);
            }
            if(i%2===1){
                const [u,v,z]=a[9];
                rock(u,v,z,4.3+rand(i)*5,4+rand(811+i)*5,i+3);
                if(ledge>.62)pine(u+1,v-1,z+3,6.8+rand(2*i)*4.2);
            }
            if(ledge>.64){
                const [u,v,z]=a[5];
                rock(u,v,z,3+4*rand(i),7.2,i+8);
                if(ledge>.84)pine(u,v,z+5.4,4+rand(i)*4.7);
            }
            if(ledge>.42) {
                const [u,v]=a[0];
                pine(u,v,.13,4.8+rand(i)*4.1);
            }
        }
        // Stone curtains, raised walks and tiled corner keeps follow the rim.
        const turret = (u:number,v:number,z:number,ra:number) => {
            m.ring(0xa79980,u,v,z-.45,ra,10.45,ra*.86,8);
            m.ring(0x665643,u,v,z+10,ra*.96,.83,ra*.96,8);
            for(let tier=0;tier<2;tier++){
                const h=z+10.83+tier*5, r=ra*(1-tier*.23);
                m.ring(red,u,v,h,r*.67,3.44,r*.67,8);
                for(let j=0;j<8;j++){
                    const a=j*PI/4+PI/8;
                    m.box(0x352e2a,u+r*.63*cos(a),v+r*.63*sin(a),h+.76,.25,r*.265,1.67,a);
                }
                m.ring(tier ? 0x314553:0x49616d,u,v,h+3.44,r*1.08,tier?4.4:1.56,r*(tier?.062:.53),8);
            }
            column(u,v,z+23.32,1.82,.34,gold);
        };
        for(let i=0;i<outline.length;i++){
            const a=outline[i],b=outline[(i+1)%outline.length];
            const u=cx+a[0]*rx,v=cy+a[1]*ry;
            if(i===10) continue;
            const dx=(b[0]-a[0])*rx,dy=(b[1]-a[1])*ry,angle=Math.atan2(dy,dx);
            const length=Math.hypot(dx,dy);
            for(const [z,height,depth,color] of [[-.6,7.5,4.28,0xa99a7f],[6.9,.8,4.67,0x776a56],[7.7,.36,3.7,0xc8b891]]){
                m.box(color,u+dx*.5,v+dy*.5,z,length+1.17,depth,height,angle);
            }
            const merlons=Math.ceil(length/3.24);
            for(let j=0;j<merlons;j++){
                const q=(j+.5)/merlons;
                m.box(0xb9ab91,u+dx*q+1.26*sin(angle),v+dy*q-1.26*cos(angle),8.05,1.86,1.6,1.36,angle);
            }
            if([1,4,7,9,12,14].includes(i))turret(u,v,0,7.86);
        }
        // Flagstones and planted courtyards flank the gate road.
        m.box(0xc6b89a,cx,cy+ry*.44,.17,13,ry*1.1,.28);
        for(let i=0;i<15;i++)m.box(0xa79777,cx,cy+i*4.84,.45,12.8,.185,.035);
        for(const s of [-1,1]){
            m.box(0xbaae8a,cx+s*w*.159,cy+ry*.47,.22,w*.292,6,.19);
            for(let j=0;j<2;j++){
                const u=cx+s*w*.123,v=cy+ry*(.265+j*.424);
                m.box(0xb6a887,u,v,.24,27.9,18.4,.41);
                m.box(0x7a934d,u,v,.65,26.1,16.4,.08);
                for(let l=-1;l<=1;l++){
                    pine(u+9*l,v-2,.65,7.8+1.6*cos(j+l));
                    blooms(u+7*l,v+4,.64,1.35,l?0xb87850:0xdeaf64);
                }
            }
            for(let l=0;l<5;l++){
                const pp=cy+15+l*12;
                column(cx+s*8.8,pp,.4,4.72,.36,red);
                m.ring(0xffc35c,cx+s*8.8,pp,5.11,.81,1.16,.79,6);
                m.ring(slate,cx+s*8.8,pp,6.27,1.15,.7,.21,6);
            }
        }
        // Smaller guard pavilions and pines on either end of the upper court.
        for(const side of [-1,1]){
            for(let j=0;j<5;j++){
                const u=cx+side*rx*(.56+.058*j);
                pine(u,cy-ry*.078,4,6+rand(j)*5);
                pine(u,cy-ry*.735,4,5+rand(j+8)*4);
            }
            const u=cx+side*rx*.66, v=cy-ry*.238;
            m.box(red,u,v,4,21,8,5.3);
            for(let j=-3;j<=3;j++){
                m.box(shade,u+2.8*j,v+4,4.42,2.1,.33,3.9);
                column(u+2.8*j,v+4.66,4,5.29,.28,gold);
            }
            m.box(slate,u,v,9.26,24,11,3.6,0,16,.25);
        }
        // Stone stairs on timber braces. Each landing links both traverses.
        const route=[
            [0,-5,0],[0,9,-3],[17,13,-10],[26,17,-14],[24,20,-15],
            [-17,23,-29],[-25,26,-33],[-24,29,-34],[15,32,-48],
            [21,36,-50],[18,38,-51],[0,43,-59],[0,56,-62]
        ];
        let lastRail:WonderPoint|null=null;
        for(let i=1;i<route.length;i++){
            const [u0,v0,z0]=route[i-1], [u1,v1,z1]=route[i];
            const dx=u1-u0,dy=v1-v0;
            const len=Math.hypot(dx,dy),angle=Math.atan2(dy,dx),steps=Math.ceil(len/1.21);
            for(let j=0;j<steps;j++){
                const q=j/steps,u=cx+u0+dx*q,v=cy+ry+v0+dy*q,z=.58+z0+(z1-z0)*q;
                m.box(j%2?0xd6c5a1:0xc4b28f,u,v,z-1.46,len/steps+.22,5.43,1.46,angle);
                if(j===0)m.ring(0xb29d7e,u,v,z-1.6,3.24,1.63,3.02,8);
                if(j%3===0){
                    const xx=u-(dx<0?-1:1)*sin(angle)*2.41;
                    column(xx,v+Math.abs(cos(angle))*2.4,z,1.72,.23,red);
                    const next:WonderPoint=[xx,v+Math.abs(cos(angle))*2.4,z+1.51];
                    if(lastRail)m.beam(red,lastRail,next,.185);
                    lastRail=next;
                    const seat=cy+ry-3;
                    m.beam(0x625340,[u,v+1.8,z-1.49],[u,seat,z-1.49],.53);
                    if(z>-49) m.beam(0x625340,[u,v+1.31,z-1.69],[u,seat,z-18.7],.44);
                    if(v0>21 && j%6===0)m.box(0x8a7962,u,v-1.8,-66,2.48,4.56,max(.5,z+64.61),angle,1.73,3.67);
                }
            }
        }
        return true;
    }
    if (id==='palace-peak' && op.type==='terraceStack'){
        const a=x, b=y+12;
        const rx=w*.5+29,ry=d*.5+25;
        // Climb in short traverses, keeping the lower approach outside the talus.
        const drop=86;
        const runs=6, steps=27;
        let last: WonderPoint | null=null;
        for(let flight=0;flight<runs;flight++){
            const left=flight===0?0:flight%2?26:-26;
            const right=flight===runs-1?0:flight%2?-26:26;
            for(let j=0;j<steps;j++){
                const t=j/steps;
                const delta=(flight+t)/runs;
                const xx=a+left+(right-left)*t,yy=b+ry*(.979+.285*delta)+3*sin(PI*delta),zz=.6-drop*delta;
                m.box(0xc5b09a,xx,yy,zz-1.36,2.41,5.2,1.36);
                if(j%3===0){
                    column(xx,yy+2.06,zz,1.63,.24,red);
                    const next: WonderPoint=[xx,yy+2.06,zz+1.41];
                    if(last)m.beam(red,last,next,.18);
                    last=next;
                    m.box(0x76604d,xx,yy-6,zz-1.6,1.13,16,.58);
                }
            }
        }
        const rim=(i:number,layer:number):WonderPoint=>{
            const t=PI*i/32;
            const squircle=(v:number)=>Math.sign(v)*Math.pow(Math.abs(v),.31);
            const jag=.036*sin(19*t)+.022*cos(t*7)+.04*sin(13*t);
            const rad=.99+layer*.022+jag*(.28+layer*.12);
            return [a+rx*rad*squircle(cos(t)),b+ry*rad*squircle(sin(t)),-layer*16-2+3*sin(t*18+layer*.5)+cos(t*12)];
        };
        for(let i=0;i<64;i++){
            for(let j=0;j<6;j++){
                const l=rim(i,j),r=rim(i+1,j),q=rim(i+1,j+1),v=rim(i,j+1);
                const color=[0x8f826a,0x94816b,0x857961,0x9e8b75,0x776652][(j+(i%7===0?1:0))%5];
                m.tri(color,l,q,r);m.tri(color,l,v,q);
            }
            if(i%3===0) {
                const [u,v,h]=rim(i,1);
                tree(u,v,h-1,2.5+sin(i),0x47613d);
            }
        }
    }
    if (id==='palace-peak' && op.type==='gardenPool'){
        m.box(0xa9947a,cx,cy,-17.8,w*1.014,d*1.037,17.94,0,w,d);
        m.box(0xd2b994,cx,cy,.14,w,d,.34);
        for(const s of [-1,1]){
            m.box(0x628e9d,cx+w*.26*s,cy,.48,w*.358,d*.59,.16);
            for(let i=0;i<7;i++)tree(cx+s*w*(.105+.052*i),cy-d*.393,.48,1.21+(i%2)*.5,0x455c3e);
            hall(cx+s*w*.383,cy+d*.06,.65,9.8,7.6,6.2);
        }
        m.box(0xc0a883,cx,cy,.48,5.8,d,.21);
        return true;
    }
    if(id==='garden-floating' && op.type==='terrace'){
        pier(cx,cy,w,d,1.36,stone);
        hall(cx,cy,1.36,w*.68,d*.68,8,0x476858);
        for(const side of [-1,1]){
            tree(cx+side*w*.392,cy,1.36,2.52);
            blooms(cx+side*w*.4,cy+d*.31,1.36,1.85,0xc07062);
        }
        return true;
    }
    if ((id==='magic-garden'||id==='palace-hanging'||id==='palace-peak') && op.type==='terraceStack'){
        const count=Number(op.args[4]), sky=id==='magic-garden', summit=id==='palace-peak';
        const level=min(w,d)*.095, lift=sky?min(w,d)*.53:0;
        if(sky){
            const rock=[0x8d7b69,0x9c8a79,0x756960];
            for(let i=0;i<14;i++){
                const a=i*PI/7;
                const u=x+cos(a)*w*.32,v=y+sin(a)*d*.35;
                const depth=lift*(.24+.18*cos(i*1.81));
                m.ring(rock[i%3],u,v,lift-depth,w*.021,depth,w*.142,6,d*.025,a);
            }
            m.box(0x7b6c63,x,y,lift*.39,w*.26,d*.29,lift*.61,0,w*.99,d*.99);
            for(const s of [-1,1]){
                m.ring(0xb6dbd4,x+s*w*.43,y+d*.42,1,.28,lift,.72,6);
                m.ring(0x80b8be,x+s*w*.43,y+d*.42,.1,4.9,.28,4.2,14);
            }
        }
        for(let i=0;i<count;i++){
            const b=w*(1-.70*i/count),t=d*(1-.70*i/count),z=lift+i*level;
            m.box(summit?0xa3937d:stone,x,y,z-.32,b,t,level+.32,0,b*.97,t*.97);
            m.box(wall,x,y,z+level-.61,b*1.015,t*1.015,.68);
            m.box(summit?0xd5be91:0x8ba350,x,y,z+level+.07,b*.97,t*.97,.28);
            for(let j=0;j<4;j++) {
                const a=j*PI*.5, l=j%2?t:b;
                const nx=-sin(a),ny=cos(a),q=j%2?b:t;
                const n=max(3,Math.floor(l/5.8));
                for(let k=0;k<n;k++){
                    const along=l*((k+.5)/n-.5);
                    const u=x+along*cos(a),v=y+along*sin(a);
                    const h=z+level+.34;
                    if(summit){
                        if(k%3===0)column(u+nx*q*.45,v+ny*q*.45,h,1.46,.39,red);
                        if(k%4===2)tree(u+nx*q*.408,v+ny*q*.408,h,1.45,0x3e6545);
                    } else {
                        const shadeLeaf=[0x466f42,0x64934d,0x759a40,0x375e44][(k+j+i)%4];
                        const len=level*(.39+.19*sin(k*5+i*3)+.29*cos(j+k*.6));
                        const tip=h-max(1.3,len);
                        const a0=u+nx*q*.501,b0=v+ny*q*.501;
                        m.ring(shadeLeaf,a0,b0,tip,.25,h+.39-tip,1.43,7);
                        blooms(a0,b0,h,.98+(k%3)*.35,k%4?shadeLeaf:0xeb9a76);
                        if(k%2===0)tree(u+nx*q*.407,v+ny*q*.407,h,min(3.6,q*.048),shadeLeaf);
                    }
                }
                if(summit)m.box(red,x+nx*q*.45,y+ny*q*.45,z+level+1.52,l*.93,.23,.24,a);
            }
        }
        const z=lift+level*count+.35;
        hall(x,y,z,w*.32,d*.26,summit?12:8,summit?0xa75b33:sky?0x35685f:0x3c7166);
        if(summit)hall(x,y,z+12,w*.22,d*.185,8.5,0xbe873e);
        return true;
    }
    if (id === 'sanc-cliff' && op.type === 'archGate') {
        // A light three-bay gate leaves the approach to the stair visible.
        for (const side of [-1, 1]) {
            for (const inner of [true, false]) {
                const u = x + side * w * (inner ? 0.178 : 0.443);
                const h = inner ? 8.7 : 6.4;
                for (const v of [y - 1.46, y + 1.46]) {
                    m.box(0x998775, u, v, -0.84, 1.94, 1.94, 1.42, 0, 1.57, 1.57);
                    column(u, v, 0.58, h - 0.58, 0.46, red);
                    m.ring(bronze, u, v, 0.54, 0.56, 0.36, 0.52, 8);
                    m.box(0x387067, u, v, h - 1.48, 1.54, 1.22, 0.43);
                    m.box(bronze, u, v, h - 1.05, 2.19, 1.57, 0.35);
                }
                m.box(0x793c2d, u, y, h - 0.68, 1, 5.05, 0.67);
            }
            const a = x + side * w * 0.311;
            m.box(red, a, y, 5.08, w * 0.27, 2.1, 0.71);
            m.box(slate, a, y, 5.79, w * 0.343, 4.95, 1.55, 0, w * 0.26, 0.32);
            m.box(bronze, a, y, 7.34, w * 0.29, 0.33, 0.23);
            for (const s of [-1, 1]) {
                const u = x + side * w * 0.43,
                    v = y + s * 9.4;
                m.box(0xa49a88, u, v, -0.42, 2.48, 2.48, 1.34, 0, 1.9, 1.9);
                column(u, v, 0.92, 1.77, 0.41, 0x7b7063);
                m.box(0xe9c382, u, v, 2.69, 1.28, 1.28, 1.2);
                m.box(slate, u, v, 3.89, 2.23, 2.23, 0.84, 0, 0.26, 0.26);
                column(u, v, 4.73, 0.54, 0.22, bronze);
            }
        }
        m.box(red, x, y, 6.5, w * 0.43, 3.18, 1.63);
        m.box(0x326156, x, y, 8.13, w * 0.48, 4.43, 0.51);
        m.box(slate, x, y, 8.64, w * 0.538, 6.31, 2.03, 0, w * 0.35, 0.42);
        m.box(bronze, x, y, 10.67, w * 0.391, 0.46, 0.29);
        m.box(bronze, x, y + 1.66, 6.34, 4.63, 0.26, 1.8);
        m.box(0x354654, x, y + 1.82, 6.51, 4.28, 0.12, 1.46);
        for (const side of [-1, 1]) {
            m.beam(slate, [x + side * w * 0.21, y + 3.06, 8.66], [x + side * w * 0.293, y + 3.24, 9.44], 0.23);
            m.beam(bronze, [x + side * w * 0.166, y, 10.82], [x + side * w * 0.223, y, 11.46], 0.15);
            const u = x + side * w * 0.147;
            column(u, y + 1.94, 5.74, 0.82, 0.079, gold);
            m.ring(0xd34a26, u, y + 1.94, 4.71, 0.52, 1.07, 0.58, 8);
            m.ring(bronze, u, y + 1.94, 4.51, 0.29, 0.22, 0.42, 8);
        }
        return true;
    }
    if (id === 'sanc-cliff' && op.type === 'stair') {
        // A shallow stone approach from the gate up to the timber stair.
        for (let k = 0; k < 9; k++) {
            const height = 0.12 + (9 - k) * 0.076;
            const v = y + (d * (k + 0.5)) / 9;
            m.box(k % 2 ? 0xb7aa91 : 0xc4b499, cx, v, -1.15, w + 0.52, d / 9 + 0.012, height + 1.15);
            for (const s of [-1, 1]) {
                const u = cx + s * w * 0.5;
                m.box(0xa49178, u, v, height, 0.79, d / 9 + 0.02, 0.36);
                if (k % 2 === 0) column(u, v, height + 0.35, 1.1, 0.27, 0x857764);
                m.box(0xb3a383, u, v, height + 1.21, 0.36, d / 9 + 0.08, 0.31);
            }
        }
        return true;
    }
    if (id === 'sanc-cliff' && op.type === 'cliffFacade') {
        // One continuous rock skin turns over the crest and down the far side.
        // Bedding dips across the face, while fissures run along the grain.
        const high = d * 2.37,
            count = 64;
        const pigment = [0x8a7763, 0x9b8870, 0x817365, 0x968470, 0x716457, 0xa3917c, 0x786c62];
        const face = (i: number, j: number): WonderPoint => {
            const u = (2 * i) / count - 1;
            const mass = Math.max(0, 1 - u ** 4);
            const crest =
                high * mass ** 0.54 * (0.93 + 0.098 * sin(u * 6) + 0.069 * cos(11 * u + 0.6) + 0.028 * cos(29 * u));
            const back = j > 18;
            const t = back ? 1 - (j - 18) / 11 : j / 18;
            const fold =
                0.085 * sin(u * 12 + t) +
                0.063 * cos(u * 24 - 1.7 * t) +
                0.042 * sin(u * 45 + 3 * t) +
                0.032 * cos(u * 73 + t * 5);
            const step = j % 3 === 2 ? 0.087 : j % 3 === 1 ? 0.038 : 0;
            const xx = x + w * (0.776 - 0.086 * t) * u + 0.48 * sin(i * 5 + j * 0.137) + 1.67 * sin(7 * t + u * 2);
            const yy =
                y +
                d *
                    (0.14 -
                        0.35 * t +
                        fold +
                        step +
                        0.245 * u * u +
                        0.031 * sin(i * 15 + j * 4) -
                        (back ? (1 - t) * 2.61 + 0.34 : 0));
            const zz =
                crest * t -
                3 +
                sin(PI * t) * (1.26 * cos(u * 10 + t * 4) + 1.13 * sin(u * 5 + t * 14)) +
                (j % 3 === 2 ? 0.69 : 0);
            return [xx, yy, zz];
        };
        const pine = (u: number, v: number, z: number, r: number) => {
            column(u, v, z - r * 0.61, r * 1.82, 0.1 * r, 0x5b4231);
            for (let k = 0; k < 3; k++) {
                const a = k * 2.4 + u;
                const s = r * (0.71 - k * 0.12);
                m.ring(
                    k === 0 ? 0x284535 : 0x35573c,
                    u + 0.18 * r * cos(a),
                    v + 0.19 * r * sin(a),
                    z + r * (0.27 + 0.42 * k),
                    s,
                    r * 0.42,
                    s * 0.61,
                    7
                );
                m.ring(
                    k === 2 ? 0x718041 : 0x4c7043,
                    u + 0.18 * r * cos(a),
                    v + 0.19 * r * sin(a),
                    z + r * (0.69 + 0.42 * k),
                    s * 0.78,
                    r * 0.42,
                    0.03,
                    6
                );
            }
        };
        for (let i = 0; i < count; i++) {
            for (let j = 0; j < 29; j++) {
                const p = face(i, j),
                    q = face(i + 1, j),
                    r = face(i, j + 1),
                    s = face(i + 1, j + 1);
                const c =
                    j >= 20
                        ? 0x78814c
                        : j === 18
                          ? 0x73804a
                          : pigment[(Math.floor(j / 3) + 7 + (j % 3 === 2 ? 3 : 0) + (i % 19 === 2 ? 1 : 0)) % 7];
                m.tri(c, p, q, r);
                m.tri(c, q, s, r);
                if (j > 0 && j < 18 && j % 3 === 2 && sin(i * 7 + j) > 0.38) {
                    const a = 0.49 + 1.35 * (0.5 + 0.5 * cos(i * 27 + j));
                    m.ring(
                        sin(i * 17 + j) > 0.6 ? 0x687441 : 0x756657,
                        p[0],
                        p[1] - 0.28 * a,
                        p[2] - 0.69 * a,
                        a,
                        a * 0.93,
                        a * 0.46,
                        6,
                        a * 0.79,
                        i
                    );
                    if (Math.abs(p[0] - x) > w * 0.455 && sin(i * 3 + j) > 0.52) pine(p[0], p[1], p[2], a);
                }
            }
            if (i > 2 && i < count - 3 && cos(i * 7) > 0.14) {
                const [u, v, z] = face(i, 18);
                pine(u, v - 1.2, z - 1.2, 1.62 + 1.33 * (cos(i * 15) + 1));
                if (i % 2 === 0) pine(u + 1.9, v - 3, z - 2.4, 1.9);
            }
        }
        // Detached scree, eroded spurs and dwarfed pines at both ends.
        for (const side of [-1, 1]) {
            for (let i = 0; i < 46; i++) {
                const a = i * 2.4 + side,
                    r = 1.3 + (1 + cos(i * 15)) * 0.97;
                const u = x + w * side * (0.52 + 0.16 * cos(a) + 0.05 * sin(i * 13));
                const v = y + d * (0.42 + 0.23 * sin(a) + 0.113 * sin(i * 13));
                const h = r * (0.62 + max(0, 0.82 - (v - y) / d) * 3.48);
                m.ring(pigment[i % 7], u, v, -2, r * 1.62, h + 2, r * 0.62, 6, r * 1.04, a);
                m.ring(0x888565, u, v, h - 0.17, r * 0.83, 0.54, r * 0.55, 6, r * 0.73, a);
                if (i % 5 === 1) pine(u, v, h + 0.15, r * 0.91);
            }
        }

        // Posts bear on stone feet. Joists run back into the cliff beyond the deck,
        // with diagonal braces and a second line of ties under each landing.
        const oak = 0x754528,
            cedar = 0xa46f43,
            beam = 0x682a1e;
        const lower = high * 0.247,
            upper = high * 0.491;
        const front = y + d * 0.68;
        const left = x - w * 0.409,
            right = x + w * 0.351;
        for (let i = 0; i < 2; i++) {
            const z = i ? upper : lower,
                u = x + w * (i ? 0.105 : -0.104),
                span = w * (i ? 0.686 : 0.728);
            const edge = front - i * 3.4;
            const depth = d * 0.58;
            m.box(oak, u, edge - depth / 2, z - 0.67, span, depth, 0.51);
            const planks = Math.ceil(span / 0.87);
            for (let j = 0; j < planks; j++)
                m.box(
                    j % 3 ? 0xc8864b : 0xb87945,
                    u + span * ((j + 0.5) / planks - 0.5),
                    edge - depth / 2,
                    z - 0.17,
                    span / planks - 0.026,
                    depth,
                    0.18
                );
            for (let j = 0; j <= 14; j++) {
                const a = u + span * (j / 14 - 0.5);
                if (j % 2 === 0) {
                    m.beam(oak, [a, edge - 0.23, z - 1], [a, y - d * 0.39, z - 1], 0.45);
                    m.beam(0x874a29, [a, edge - 0.91, z - 1.07], [a, y - d * 0.08, z - 10.96], 0.37);
                    m.beam(0x77452d, [a, edge - 6, z - 1.26], [a, y - d * 0.087, z - 6.3], 0.28);
                    if (!i) {
                        column(a, edge - 1.08, -0.6, 1.6, 0.73, 0x8b8172);
                        column(a, edge - 1.08, 1, z - 1.85, 0.48, oak);
                        for (const s of [-1, 1])
                            if (j + s >= 0 && j + s <= 14)
                                m.beam(
                                    beam,
                                    [a, edge - 1.08, z - 5.6],
                                    [a + (s * span) / 14, edge - 1.08, z - 1.05],
                                    0.26
                                );
                    }
                }
                if (Math.abs(a - (i ? right : left)) < 1.78) continue;
                column(a, edge - 0.28, z, 1.34, 0.17, red);
                m.ring(0xe2b358, a, edge - 0.28, z + 1.32, 0.23, 0.24, 0.1, 6);
            }
            m.box(beam, u, edge - 0.35, z - 0.84, span + 0.41, 0.62, 0.78);
            const gate = i ? right : left;
            for (const dir of [-1, 1]) {
                const start = gate + dir * 1.73,
                    end = u + span * dir * 0.5;
                for (const level of [0.44, 1.11])
                    m.box(red, (start + end) * 0.5, edge - 0.28, z + level, Math.abs(end - start), 0.18, 0.18);
                column(start, edge - 0.28, z, 1.36, 0.19, red);
            }
            for (let j = 0; j < 56; j++) {
                const a = u + span * ((j + 0.5) / 56 - 0.5);
                if (Math.abs(a - gate) > 1.74) column(a, edge - 0.28, z, 0.98, 0.067, red);
            }
            for (const sign of [-1, 1]) {
                const px = u + sign * span * 0.261,
                    py = edge - depth * 0.553;
                const b = span * (sign === 1 ? 0.382 : 0.418),
                    t = depth * 0.56,
                    h = i ? 7.8 : 6.81;
                hall(px, py, z, b, t, h, i ? 0x324d53 : 0x3c515a);
                // A shallow tiled apron around the halls, with upturned hips and painted brackets.
                for (const k of [-1, 1]) {
                    const v = py + k * t * 0.57;
                    m.box(0x296051, px, v, z + h * 0.724, b * 1.15, 0.31, 0.34);
                    m.box(bronze, px, v, z + h * 0.724 + 0.32, b * 1.16, 0.28, 0.11);
                    for (const s of [-1, 1]) {
                        m.beam(
                            slate,
                            [px + s * b * 0.43, v, z + h * 0.745],
                            [px + s * b * 0.607, v, z + h * 0.84],
                            0.23
                        );
                        m.beam(
                            bronze,
                            [px + s * b * 0.59, v, z + h * 0.839],
                            [px + s * b * 0.63, v, z + h * 0.933],
                            0.13
                        );
                        m.beam(
                            bronze,
                            [px + s * b * 0.4, py, z + h * 1.05],
                            [px + s * b * 0.47, py, z + h * 1.16],
                            0.17
                        );
                    }
                }
                for (let j = -2; j <= 2; j++) {
                    const a = px + b * j * 0.219;
                    m.box(0x416c58, a, py + t * 0.44, z + h * 0.55, 1.06, 0.81, 0.32);
                    m.box(0xd69b4e, a, py + t * 0.44, z + h * 0.55 + 0.32, 1.53, 1.07, 0.25);
                    if (Math.abs(j) !== 1) continue;
                    const v = py + t * 0.56;
                    column(a, v, z + 3.67, h * 0.705 - 3.67, 0.052, bronze);
                    m.ring(0xc5371e, a, v, z + 3.16, 0.39, 0.68, 0.45, 8);
                    column(a, v, z + 3.04, 0.14, 0.28, gold);
                }
                for (let bay = 0; bay < 4; bay++) {
                    const a = px + b * (bay - 1.5) * 0.219;
                    const v = py + t * 0.346 + 0.12;
                    m.box(0x995336, a, v, z + h * 0.23, b * 0.148, 0.15, h * 0.34);
                    for (let k = -1; k <= 1; k++) {
                        const u = a + k * b * 0.043;
                        m.box(0xe4c8a2, u, v + 0.086, z + h * 0.28, b * 0.033, 0.084, h * 0.238);
                        m.box(0x7e3b25, u, v + 0.14, z + h * 0.388, b * 0.044, 0.04, 0.106);
                    }
                }
                if (i && sign === 1) {
                    hall(px, py, z + h * 1.031, b * 0.62, t * 0.68, 4.35, 0x3d6866);
                    for (let bay = 0; bay < 4; bay++) {
                        const u = px + b * 0.62 * (bay - 1.5) * 0.219,
                            v = py + t * 0.68 * 0.346 + 0.11;
                        m.box(0xc4a380, u, v, z + h * 1.031 + 1.08, b * 0.079, 0.17, 1.32);
                        m.box(0x753926, u, v + 0.12, z + h * 1.031 + 1.08, 0.14, 0.14, 1.32);
                    }
                }
            }
        }
        // Two flights meet at a real landing. Straight stringers under the steps
        // avoid the strip of detached, hovering treads in oblique views.
        const stairs = (u: number, end: number, v: number, from: number, to: number) => {
            const count = Math.ceil((to - from) / 0.34),
                run = (end - u) / count,
                dh = (to - from) / count;
            for (let i = 0; i < count; i++) {
                const a = u + (i + 0.5) * run,
                    z = from + (i + 1) * dh;
                m.box(i % 3 === 1 ? 0x956440 : 0xb77b4b, a, v, z - dh - 0.08, Math.abs(run) + 0.01, 3.24, dh + 0.08);
                if (i % 4 === 0) {
                    for (const s of [-1, 1]) column(a, v + s * 1.54, z - 0.07, 1.32, 0.122, red);
                    if (i % 12 === 0 && z > 2) {
                        column(a, v, -0.41, z + 0.11, 0.29, oak);
                        m.beam(oak, [a, v, z - 0.64], [a, v - 5.8, max(0, z - 5.4)], 0.22);
                    }
                }
            }
            for (const s of [-1, 1]) {
                const b = v + s * 1.54;
                m.beam(oak, [u, b, from - 0.44], [end, b, to - 0.44], 0.25);
                m.beam(red, [u, b, from + 1.24], [end, b, to + 1.24], 0.13);
            }
        };
        stairs(x + 2, left, front + 2.4, 0.81, lower);
        m.box(cedar, left, front + 4.06, lower - 0.46, 3.91, 8.83, 0.46);
        stairs(left, right, front + 6.7, lower, upper);
        m.box(cedar, right, front + 2.41, upper - 0.62, 3.89, 12.21, 0.62);
        for (const a of [left, right]) {
            const z = a === left ? lower : upper;
            for (const s of [-1, 1]) {
                const q = a + s * 1.44;
                column(q, front + 4.62, -0.85, z + 0.41, 0.42, oak);
                column(q, front + 4.62, -0.95, 2.32, 0.81, 0x847768);
                m.beam(oak, [q, front + 4.62, z - 5.8], [q, front, z - 0.5], 0.27);
                m.beam(oak, [q, front + 4.62, z - 5.8], [q, front + 7.95, z - 0.5], 0.27);
                if ((a === left && s === -1) || a === right) {
                    const v = front + (a === left ? 0 : -3.4),
                        end = front + (a === left || s === 1 ? 8.2 : 5.11);
                    for (let j = 0; j < 6; j++) column(q, v + (j * (end - v)) / 5, z, 1.21, 0.13, red);
                    for (const k of [0.52, 1.13]) m.beam(red, [q, v, z + k], [q, end, z + k], 0.122);
                }
            }
            m.box(red, a, front + 8.24, z + 1.12, 3.65, 0.21, 0.21);
            for (const s of [-1, 0, 1]) column(a + s * 1.69, front + 8.24, z, 1.38, 0.15, red);
        }
        return true;
    }
    if (id==='tomb-terracotta' && op.type==='hall'){
        // The floor follows the excavated DEM. Keep the trench open above
        // the marching files so shields and individual heads can be inspected.
        const b=w*.83,t=d*.82;
        m.box(0x96734f,cx,cy,-.55,b,t,.69);
        for(const s of [-1,1]){
            m.box(0x9e7150,cx+s*b*.5,cy,-.44,1.8,t+1.8,5.85);
            m.box(0xc79f71,cx+s*b*.5,cy,5.41,2,t+2,.42);
            m.box(0xab835b,cx,cy+s*t*.50,-.44,b,1.8,5.85);
            m.box(0xd4a977,cx,cy+s*t*.50,5.41,b,2,.42);
        }
        for(let col=0;col<8;col++){
            const u=cx+(col-3.5)*b*.108;
            if(col%2===0)m.box(0xb69366,u-b*.051,cy,.14,.8,t*.96,1.77);
            for(let row=0;row<8;row++){
                const v=cy+(row-3.5)*t*.104;
                const c=[0x9b4d30,0xb56640,0x82412b][(row+col)%3];
                for(const s of [-1,1])column(u+s*.27,v,.12,1.1,.185,c);
                m.box(c,u,v,.96,1.13,.73,1.37,0,1.29,.81);
                m.box(0x59392d,u,v,1.42,1.22,.81,.135);
                column(u,v,2.33,.65,.45,c);
                column(u,v,2.98,.24,.36,0x654034);
                column(u,v,3.22,.25,.16,c);
                m.beam(c,[u-.48,v,2.08],[u-.75,v+.62,1.82],.17);
                m.beam(0x553d31,[u-.75,v+.62,.19],[u-.75,v+.62,3.68],.068);
                m.ring(0xc4a275,u-.75,v+.62,3.68,.133,.48,0,5);
                m.box(0x8b5337,u+.43,v+.41,1.1,.72,.24,1.08);
            }
        }
        return true;
    }

    if (id==='magic-rainbow' && op.type==='bridgeSpan'){
        const colors=[0x844bb1,0x4453ac,0x3288ca,0x52aa87,0xedce48,0xed8936,0xd44748];
        const side=d*.61, steps=42;
        const point=(i:number,v:number,h:number): WonderPoint => [x+w*(i/steps-.5),v,h];
        const deck=(i:number)=>.55+sin(PI*i/steps)*w*.076;
        for(let i=0;i<steps;i++){
            const z=deck(i),q=deck(i+1);
            const l=point(i,y-side,z),r=point(i,y+side,z),u=point(i+1,y-side,q),v=point(i+1,y+side,q);
            m.tri(0xe8d3ad,l,u,r); m.tri(0xe8d3ad,r,u,v);
            for(const s of [-1,1]){
                const line=y+s*side;
                m.beam(bronze,point(i,line,z),point(i+1,line,q),.36);
                const rise=(k:number)=>deck(k)+Math.pow(max(0,sin(PI*k/steps)),.79)*w*.193;
                for(let j=0;j<7;j++){
                    const off=j*.52+.31,coat=colors[j];
                    m.beam(coat,point(i,line,rise(i)+off),point(i+1,line,rise(i+1)+off),.344);
                }
                if(i%3===0) m.beam(gold,point(i,line,z),point(i,line,rise(i)+.42),.137);
            }
        }
        for(const sign of [-1,1]){
            m.box(stone,x+sign*w*.49,y,-3,w*.069,d*1.56,3.68);
            for(const s of [-1,1]){
                const t=x+sign*w*.485,a=y+s*d*.748;
                column(t,a,-1,8,.72,wall);
                m.ring(gold,t,a,7,.91,2.81,0,6);
            }
        }
        return true;
    }
    if(id==='magic-forge' && op.type==='bazaarGrid'){
        const r=min(w,d)*.127, h=r*2.93;
        m.ring(0x4b403d,cx,cy,-.3,r*1.58,2.1,r*1.52,16);
        const glow=0xf26721;
        for(let i=0;i<8;i++){
            const a=i*PI/4, u=cx+cos(a)*r*1.24,v=cy+sin(a)*r*1.24;
            m.box(0x39383a,u,v,1.8,r*.44,r*.665,h*.41,a,r*.37,r*.48);
            m.box(glow,cx+cos(a)*r*1.474,cy+sin(a)*r*1.474,2.1,.29,r*.29,r*.64,a);
            m.ring(0x675348,u,v,1.9+h*.41,r*.247,r*.184,r*.13,6);
        }
        m.ring(0x77483a,cx,cy,1.8,r*1.2,h*.59,r*.935,16);
        m.ring(0x4e4040,cx,cy,1.8+h*.59,r*.935,h*.41,r*.665,16);
        for(let i=0;i<=5;i++){
            const q=r*(1.22-i*.106);
            m.ring(i%2?bronze:dark,cx,cy,1.8+h*i/5,q,1.44,q,16);
        }
        m.ring(0xca4318,cx,cy,h+3.25,r*.605,.25,r*.591,16);
        m.ring(0xffae36,cx,cy,h+3.5,r*.49,.18,r*.48,16);
        for(let i=0;i<11;i++){
            const u=cx+r*cos(i*2.4)*.32,v=cy+r*sin(i*2.4)*.32;
            m.ring(i%2?0xffd657:glow,u,v,h+3.65,r*.135,r*(.48+.29*sin(i*2.8)),0,5);
        }
        for(const side of [-1,1])for(const k of [-1,1]){
            const a=cx+side*w*.31,b=cy+k*d*.31;
            hall(a,b,0,w*.24,d*.18,10,0x604847);
            column(a+side*5,b-4,0,24,3.2,0x6d493b);
            column(a+side*5,b-4,24,2,3.7,dark);
            m.box(shade,a,cy,.19,w*.16,d*.40,.47);
            m.box(glow,a,cy,.67,w*.076,d*.40,.16);
        }
        for(const s of [-1,1])m.box(0xff9b2e,cx+s*w*.236,cy,.34,w*.235,d*.052,.37);
        return true;
    }
    if(id==='fort-cliff' && op.type==='bastion'){
        m.ring(0x9f8869,x,y,-1,w*.524,14.3,w*.47,8,d*.54);
        m.ring(stone,x,y,13.3,w*.48,.74,w*.48,8,d*.49);
        hall(x,y,14.04,w*.607,d*.593,8.5);
        for(let i=0;i<16;i++){
            const a=i*PI/8;
            m.box(wall,x+cos(a)*w*.43,y+sin(a)*d*.44,14,2.17,1.86,1.82,a);
        }
        return true;
    }
    if(id==='magic-guard' && op.type==='bastion'){
        const r=w*.37;
        m.ring(0x837264,x,y,-.55,r*1.21,13,r,8);
        m.ring(0xc7ad85,x,y,12.45,r*1.1,1.71,r*1.09,8);
        m.ring(0x776c60,x,y,14.16,r*.78,7.73,r*.73,8);
        m.ring(slate,x,y,21.89,r*.93,7,0,8);
        for(let i=0;i<8;i++){
            const a=i*PI/4;
            m.box(0xd8b380,x+r*.947*cos(a),y+r*.947*sin(a),14.16,1.7,3.58,1.58,a);
        }
        const u=x-Math.sign(x)*w*.50;
        m.box(0x8f8170,u,y,0,w*.853,d*.334,12.4);
        m.box(0xc6a678,u,y,12.4,w*.879,d*.363,1.29);
        return true;
    }
    if(id==='magic-guard' && op.type==='hall' && op.role==='principal'){
        // The shield-bearing colossi flank the passage in the retaining wall.
        const size=w/10, v=y+d*.5;
        for(const side of [-1,1]){
            m.box(0x85776b,cx+side*w*.271,v,-.6,w*.415,d*.36,size*2.08);
            m.box(0xb89c78,cx+side*w*.271,v,size*2.08-.6,w*.438,d*.386,1.2);
            for(let i=0;i<4;i++){
                const u=cx+side*w*(.103+i*.114),a=v+d*.171, z=size*2.06;
                const body=0x938677, granite=0xc0ad90;
                m.box(0x71645a,u,a,-.5,size*.99,size*.96,z+.5);
                for(const s of [-1,1])m.box(granite,u+s*size*.182,a,z,size*.31,size*.4,size*1.11);
                m.box(body,u,a,z+size*.84,size*.87,size*.64,size*.51,0,size*.58,size*.46);
                m.box(granite,u,a,z+size*1.35,size*.64,size*.47,size*.78,0,size*.93,size*.68);
                m.box(body,u,a,z+size*2.12,size*.48,size*.48,size*.56);
                m.box(dark,u,a+size*.244,z+size*2.42,size*.43,.26,size*.077);
                m.box(granite,u,a+size*.294,z+size*2.26,size*.104,size*.18,size*.245);
                m.ring(0x6f6a64,u,a,z+size*2.51,size*.397,size*.327,size*.245,8);
                m.box(bronze,u,a,z+size*2.78,size*.075,size*.56,size*.211);
                m.beam(body,[u-size*.44,a,z+2*size],[u-size*.47,a+size*.35,z+size*1.24],size*.152);
                m.beam(body,[u+size*.4,a,z+2*size],[u+size*.56,a+size*.31,z+size*1.38],size*.152);
                m.box(0x79746a,u-size*.236,a+size*.418,z+size*.54,size*.642,size*.14,size*1.19,0,size*.72,size*.227);
                m.box(bronze,u-size*.236,a+size*.553,z+size*.68,size*.092,.24,size*.92);
                column(u+size*.482,a+size*.344,z,size*2.76,size*.046,dark);
                m.ring(gold,u+size*.482,a+size*.344,z+size*2.76,size*.133,size*.49,0,4);
            }
        }
        m.box(stone,cx,v,size*1.71,w*.176,d*.363,size*.44);
        m.box(gold,cx,v,size*2.15,w*.21,d*.417,.53);
        return true;
    }
    if(id==='harbor-cothon' && op.type==='roundHarbor'){
        const angle=(op.args[3] as {entranceAngle:number}).entranceAngle;
        for(const s of [-1,1]){
            const a=angle+s*.255;
            const u=x+cos(a)*w*1.16,v=y+sin(a)*w*1.16;
            m.box(stone,u,v,-.9,w*.49,w*.075,3.1,angle);
            m.ring(0x97735a,u,v,2,w*.045,7,w*.028,9);
            m.ring(gold,u,v,9,w*.03,2,0,8);
        }
        for(const f of [.53,1.22,1.67]){
            const u=x+cos(angle)*w*f,v=y+sin(angle)*w*f;
            m.box(wood,u,v,-.5,10,3.72,1.38,angle,14,4.15);
            column(u,v,.83,8,.17);
            const end:WonderPoint=[u+5*cos(angle),v+5*sin(angle),2.2];
            m.tri(0xf0dbab,[u,v,1.3],end,[u,v,8.7]);
        }
    }
    if(op.type==='geoglyph'){
        const {TownWonderGrounds} = globalThis as typeof globalThis & {
            TownWonderGrounds:{geoglyphLines(variant:number):{points:number[][];width:number}[]}
        };
        // The drawings and their low earth banks share exactly the same paths.
        // Anchor each cross-section to the DEM so the banks follow slopes.
        const scale=x/100;
        for(const {points,width} of TownWonderGrounds.geoglyphLines(y)){
            for(let j=1;j<points.length;j++){
                const [a,b]=points[j-1], [u,v]=points[j];
                const len=Math.hypot(a-u,b-v);
                if(len<.001)continue;
                const h=min(1.1,width*scale*.23), n=Math.ceil(len*scale/3.4);
                for(let k=0;k<n;k++){
                    const t=(k+.5)/n;
                    const px=(a+t*(u-a))*scale,py=(b+t*(v-b))*scale;
                    m.aim(plan.frame,op.turn,px,py,0);
                    const angle=Math.atan2(v-b,u-a), l=len*scale/n;
                    m.box(k%2?0x845f3c:0x8b6442,px,py,-.33,l+.11,width*scale,h+.33,angle,l,width*scale*.71);
                    m.box(0xf5d090,px,py,h,l,width*scale*.338,.085,angle);
                }
            }
        }
        return true;
    }
    return false;
}

const cityWonderStructure = (function () {
    'use strict';
    return function (m: WonderMesh, plan: WonderPlan, op: WonderOp, palette: WonderPalette): void {
        const { stone, wall, roof, gold, wood, shade, leaf, aqua } = palette;
        const { PI, min, max, cos, sin } = Math;
        const tau = 2 * PI;
        const [x, y, w, d] = op.args.map(Number);
        const broken = plan.state === 'ruin' || plan.state === 'lost';
        const east = plan.culture === 'east';
        const quad = (c: number, a: WonderPoint, b: WonderPoint, u: WonderPoint, v: WonderPoint) => {
            m.tri(c, a, b, u);
            m.tri(c, a, u, v);
        };
        const radial = (r: number, a: number, z: number): WonderPoint => [x + r * cos(a), y + r * sin(a), z];
        // A tapered band, with the open centre preserved. Adjacent sectors
        // share endpoints, avoiding the sawtooth joins of rotated boxes.
        const band = (
            a: number,
            b: number,
            inner: number,
            outer: number,
            base: number,
            h: number,
            paint: number,
            perimeter = true
        ) => {
            const l = radial(inner, a, h),
                r = radial(inner, b, h),
                u = radial(outer, a, h),
                v = radial(outer, b, h);
            quad(paint, l, u, v, r);
            if (perimeter) quad(wall, radial(outer, a, 0), radial(outer, b, 0), v, u);
            quad(stone, radial(inner, b, base), radial(inner, a, base), l, r);
        };
        const roofCap = (cx: number, cy: number, z: number, b: number, t: number, h: number, angle = 0) => {
            m.box(roof, cx, cy, z, b, t, h, angle, b * 0.58, t * 0.075);
            m.box(east ? gold : wood, cx, cy, z + h, b * 0.62, t * 0.088, h * 0.09, angle);
        };
        // Shallow eaves kick up at the corners. The lower roof of a gate
        // pavilion ends at the upper storey's sill, with no buried ridge.
        const pavilionRoof = (cx: number, cy: number, z: number, b: number, t: number, h: number, lower = false) => {
            if (!east) {
                roofCap(cx, cy, z, b, t, h);
                return;
            }
            const corner = (i: number, u: number): WonderPoint => {
                const along = 2 * u - 1;
                const dx = [along, 1, -along, -1][i],
                    dy = [-1, along, 1, -along][i];
                const k = (u * 2 - 1) ** 4;
                return [dx, dy, k];
            };
            const edge = (i: number, u: number, f: number): WonderPoint => {
                const [a, q, k] = corner(i, u);
                const wide = lower ? 0.746 : 0.628,
                    deep = lower ? 0.55 : 0.022;
                const v = f < 0 ? 0 : f;
                return [
                    cx + a * b * 0.5 * (1 - (1 - wide) * v),
                    cy + q * t * 0.5 * (1 - (1 - deep) * v),
                    z + h * ((f < 0 ? -0.12 : v * v * 0.58 + v * 0.42) + 0.245 * k * (1 - v) ** 2)
                ];
            };
            for (let i = 0; i < 4; i++) {
                for (let j = 0; j < 4; j++) {
                    const a = j / 4,
                        b = (j + 1) / 4;
                    const l = edge(i, a, 0),
                        r = edge(i, b, 0);
                    quad(wood, edge(i, a, -1), edge(i, b, -1), r, l);
                    quad(roof, l, r, edge(i, b, 0.48), edge(i, a, 0.48));
                    quad(roof, edge(i, a, 0.48), edge(i, b, 0.48), edge(i, b, 1), edge(i, a, 1));
                }
            }
            if (lower) m.box(wood, cx, cy, z + h * 0.94, b * 0.751, t * 0.56, h * 0.06);
            else {
                m.box(gold, cx, cy, z + h * 0.98, b * 0.664, t * 0.046, h * 0.09);
                for (const s of [-1, 1])
                    m.box(
                        gold,
                        cx + b * 0.335 * s,
                        cy,
                        z + h * 0.97,
                        b * 0.021,
                        t * 0.071,
                        h * 0.247,
                        0,
                        b * 0.012,
                        t * 0.042
                    );
            }
        };
        // Jambs carry the arch. Each wedge meets the soffit exactly and
        // has its own keystone edge; no decal over a coplanar wall.
        const vault = (cx: number, cy: number, span: number, depth: number, z: number, rise: number, cap: number) => {
            const front = cy + depth * 0.5,
                back = cy - depth * 0.5;
            const n = span > 6 ? 9 : 5;
            for (let k = 0; k < n; k++) {
                const a = (k * PI) / n,
                    b = ((k + 1) * PI) / n;
                const i = cx - span * 0.5 * cos(a),
                    j = cx - span * 0.5 * cos(b),
                    s = z + rise * sin(a),
                    t = z + rise * sin(b);
                const key = k === (n - 1) / 2;
                for (const v of [front, back]) {
                    const rim = (key ? 0.98 : 0.64) * (cap - z - rise);
                    const p: WonderPoint = [i, v, s + rim],
                        q: WonderPoint = [j, v, t + rim];
                    quad(wall, p, [i, v, cap], [j, v, cap], q);
                    quad(key ? 0xead5ac : k % 2 ? stone : 0xd3bc99, [i, v, s], p, q, [j, v, t]);
                }
                quad(shade, [i, front, s], [j, front, t], [j, back, t], [i, back, s]);
            }
        };
        switch (op.type) {
            case 'roundHarbor': {
                const {
                    slips,
                    entranceAngle: a,
                    centerIsland,
                    lighthouse
                } = op.args[3] as { slips: number; entranceAngle: number; centerIsland: boolean; lighthouse: boolean };
                const h = min(3, w * 0.07);
                if (plan.proto !== 'harbor-cothon') m.ring(aqua, x, y, -0.3, 0.965 * w, 0.45, 0.965 * w, 36);
                for (let i = 0; i < slips; i++) {
                    const pitch = (tau - 0.56) / slips,
                        t = a + 0.28 + i * pitch,
                        u = t + pitch * 0.5;
                    band(t, t + pitch, w * 0.78, w * 0.98, 0, h, stone);
                    if (broken && i % 3 === 0) continue;
                    const [px, py] = radial(w * 0.745, u, 0);
                    m.box(wood, px, py, 0.17, w * 0.26, w * 0.027, 0.32, u);
                    const [cx, cy] = radial(w * 0.89, u, 0);
                    m.box(shade, cx, cy, h, 0.165 * w, 0.7 * w * pitch, h * 0.87, u);
                    m.box(roof, cx, cy, h * 1.87, 0.195 * w, 0.81 * w * pitch, h * 0.84, u, w * 0.17, w * pitch * 0.06);
                }
                for (const end of [a + 0.28, a + tau - 0.28])
                    quad(
                        stone,
                        radial(w * 0.78, end, 0),
                        radial(w * 0.98, end, 0),
                        radial(w * 0.98, end, h),
                        radial(w * 0.78, end, h)
                    );
                if (centerIsland) {
                    m.ring(stone, x, y, 0, w * 0.36, h, w * 0.335, 20);
                    m.ring(wall, x, y, h, w * 0.16, w * 0.12);
                    m.dome(roof, x, y, h + w * 0.12, w * 0.18, w * 0.14);
                }
                if (lighthouse && !broken) {
                    const [cx, cy] = radial(w * 0.88, a + 0.28, 0),
                        r = min(6, w * 0.09);
                    m.ring(stone, cx, cy, 0, r, r * 3.8, r * 0.55, 8);
                    m.ring(roof, cx, cy, r * 3.8, r * 0.77, r * 0.25, r * 0.77, 8);
                    m.ring(gold, cx, cy, r * 4.05, r * 0.4, r * 0.81, r * 0.4, 8);
                    m.ring(roof, cx, cy, r * 4.86, r * 0.66, r * 0.64, 0, 8);
                }
                break;
            }
            case 'starBastionRing': {
                const { points, moat, approach, keep } = op.args[3] as {
                    points: number;
                    moat: boolean;
                    approach?: boolean;
                    keep?: string;
                };
                const h = min(9, w * 0.131);
                const tip = [0.7, 0.7245, 0.968, 0.968, 0.7245, 0.7],
                    inset = [0.565, 0.586, 0.705, 0.705, 0.586, 0.565],
                    turn = [0, 0.21, 0.36, 0.64, 0.79, 1];
                for (let k = 0; k < points; k++) {
                    const node = (j: number, r: number, z: number): WonderPoint => {
                        const q = (k + turn[j]) / points;
                        if (q === 0 || q === 1) return [x + (q === 0 ? -1 : 1) * w * 0.078, y + w * r, z];
                        return radial(w * r, PI * 0.5 + tau * q, z);
                    };
                    for (let j = 0; j < 5; j++) {
                        const face = (color: number, r1: number, z1: number, r2: number, z2: number) => {
                            quad(
                                color,
                                node(j, tip[j] * r1, z1),
                                node(j + 1, tip[j + 1] * r1, z1),
                                node(j + 1, tip[j + 1] * r2, z2),
                                node(j, tip[j] * r2, z2)
                            );
                        };
                        if (moat) face(broken ? shade : aqua, 1, 0.15, 1.145, 0.15);
                        face(wall, 1, -0.35, 0.957, h);
                        face(stone, 0.957, h, 0.93, h);
                        face(shade, 0.93, h, 0.93, h * 0.78);
                        quad(
                            stone,
                            node(j, tip[j] * 0.93, h * 0.78),
                            node(j + 1, tip[j + 1] * 0.93, h * 0.78),
                            node(j + 1, inset[j + 1], h * 0.78),
                            node(j, inset[j], h * 0.78)
                        );
                        quad(
                            wall,
                            node(j, inset[j], h * 0.78),
                            node(j + 1, inset[j + 1], h * 0.78),
                            node(j + 1, inset[j + 1], 0),
                            node(j, inset[j], 0)
                        );
                    }
                    const [u, v] = radial(0.816 * w, PI * 0.5 + ((k + 0.5) * tau) / points, 0);
                    m.ring(wall, u, v, 0.77 * h, 0.056 * w, 0.55 * h, 0.056 * w, 6);
                    if (!broken) m.ring(roof, u, v, 1.32 * h, 0.068 * w, h * 0.5, 0, 6);
                }
                for (const sign of [-1, 1]) m.box(stone, x + sign * w * 0.09, y + w * 0.628, 0, w * 0.03, w * 0.128, h);
                if (approach) m.box(wood, x, y + w * 0.716, 0.18, w * 0.149, w * 0.42, 0.4);
                vault(x, y + w * 0.628, w * 0.156, w * 0.121, h * 0.42, h * 0.44, h);
                m.box(stone, x, y + w * 0.628, h, w * 0.182, w * 0.14, 0.35);
                if (keep === 'hall') {
                    m.box(wall, x, y, 0, 0.46 * w, 0.24 * w, h);
                    roofCap(x, y, h, 0.52 * w, 0.29 * w, h * 0.56);
                }
                break;
            }
            case 'bridgeSpan': {
                const {
                    apron = 14,
                    towers,
                    covered
                } = op.args[4] as { apron?: number; towers: boolean; covered: boolean };
                const count = max(2, min(22, Math.round(w / 36))),
                    pitch = w / count,
                    pier = min(pitch * 0.28, d * 0.32);
                const h = min(9, pitch * 0.34, apron * 0.69),
                    start = x - w * 0.5;
                for (let i = 0; i <= count; i++) {
                    const cx = start + i * pitch;
                    m.box(stone, cx, y, -1.6, pier, d, 1.6 + h);
                    m.ring(stone, cx, y, -1.5, pier * 0.56, 1.5 + h * 0.59, pier * 0.45, 4, d * 0.5 + pier * 0.9);
                    if (i > 0 && i < count) {
                        for (const side of [-1, 1]) {
                            const post = y + side * (d * 0.5 - 0.24);
                            m.box(stone, cx, post, h + 0.36, 0.91, 0.91, 1.46);
                            m.ring(0xe1cead, cx, post, h + 1.82, 0.44, 0.53, 0.12, 6);
                        }
                    }
                    if (i < count) vault(cx + pitch * 0.5, y, pitch - pier, d, h * 0.2, h * 0.7, h);
                }
                m.box(stone, x, y, h, w, d, 0.36);
                for (const s of [-1, 1]) {
                    const cx = x + s * w * 0.5,
                        u = cx + s * apron,
                        t = d * 0.5;
                    quad(
                        stone,
                        [cx, y - t, h + 0.36],
                        [cx, y + t, h + 0.36],
                        [u, y + t + apron * 0.5, 0.2],
                        [u, y - t - apron * 0.5, 0.2]
                    );
                    for (const side of [-1, 1]) {
                        const v = y + side * t,
                            b = v + side * apron * 0.5;
                        quad(wall, [cx, v, 0], [cx, v, h + 0.36], [u, b, 0.2], [u, b, 0]);
                        m.beam(stone, [cx, v, h + 1.26], [u, b, 1.1], 0.31);
                        if (towers) {
                            const base = h + d * 0.548;
                            m.box(wall, cx, v, h, d * 0.31, d * 0.31, d * 0.548, 0, d * 0.266, d * 0.266);
                            m.box(stone, cx, v, base, d * 0.318, d * 0.318, d * 0.038);
                            m.box(shade, cx, v, base + d * 0.038, d * 0.246, d * 0.244, d * 0.174);
                            for (const k of [-1, 1])
                                for (const q of [-1, 1])
                                    m.box(
                                        wood,
                                        cx + k * d * 0.122,
                                        v + q * d * 0.122,
                                        base + d * 0.038,
                                        d * 0.029,
                                        d * 0.029,
                                        d * 0.174
                                    );
                            pavilionRoof(cx, v, h + d * 0.76, d * 0.39, d * 0.39, d * 0.195);
                        }
                    }
                    m.box(wall, x, y + s * (t - 0.22), h + 0.36, w, 0.53, 0.73);
                    m.box(0xe1cead, x, y + s * (t - 0.22), h + 1.09, w, 0.67, 0.23);
                    m.box(0xcbb894, x, y + s * t, h - 0.18, w, 0.21, 0.35);
                }
                if (covered && !broken) {
                    const n = min(15, 2 * Math.ceil(max(0, w / (d * 1.72) - 1) / 2) + 1),
                        length = (w * 0.84) / n;
                    for (let i = 0; i < n; i++) {
                        const cx = x + (i - (n - 1) / 2) * length,
                            rise = min(d * 0.42, 7) * (i === (n - 1) / 2 ? 1.3 : 1);
                        for (const a of [-1, 1])
                            for (const b of [-1, 1]) {
                                const u = cx + a * length * 0.38,
                                    v = y + b * d * 0.32;
                                m.box(wood, u, v, h + 0.345, 0.61, 0.61, rise - 0.345);
                                m.box(stone, u, v, h + 0.36, 0.92, 0.92, rise * 0.117);
                                m.box(wood, u, v, h + rise * 0.734, 0.61, 0.61, rise * 0.138, 0, 1.21, 0.91);
                            }
                        for (const s of [-1, 1]) {
                            m.box(wood, cx, y + s * d * 0.32, h + rise * 0.872, length * 0.95, 0.54, rise * 0.128);
                            m.box(gold, cx, y + s * d * 0.32, h + rise * 0.848, length * 0.91, 0.52, rise * 0.024);
                        }
                        if (i === (n - 1) / 2) pavilionRoof(cx, y, h + rise, length * 0.985, d * 0.85, rise * 0.59);
                        else roofCap(cx, y, h + rise, length * 0.985, d * 0.85, rise * 0.45);
                    }
                }
                break;
            }
            case 'grandGate': {
                const width = min(x, 1.4 * y),
                    depth = width / 1.4,
                    z = min(15, width * 0.14),
                    b = width * 0.168;
                const gate = (cx: number, cy: number, r: number, height: number) => {
                    const foot = height * 0.745;
                    m.box(wall, cx, cy, 0, r, r, foot, 0, r * 0.923, r * 0.923);
                    m.box(stone, cx, cy, foot, r * 1.022, r * 1.022, height * 0.066);
                    if (broken) return;
                    m.box(shade, cx, cy, foot + height * 0.066, r * 0.8, r * 0.8, height * 0.189);
                    for (const a of [-1, 1])
                        for (const b of [-1, 1])
                            m.box(
                                wood,
                                cx + r * a * 0.398,
                                cy + r * b * 0.398,
                                foot + height * 0.066,
                                r * 0.082,
                                r * 0.082,
                                height * 0.189
                            );
                    if (east) pavilionRoof(cx, cy, height, r * 1.24, r * 1.24, r * 0.42);
                    else if (d === 1) m.ring(roof, cx, cy, height, r * 0.68, r * 0.85, 0, 6);
                    else m.dome(roof, cx, cy, height, r * 0.56, r * 0.54);
                };
                for (const side of [-1, 1]) {
                    const reach = x / 2 - width * 0.25;
                    m.box(stone, side * (x / 2 - reach * 0.5), 0, 0, reach, b * 0.28, z * 0.62);
                    m.box(stone, side * width * 0.28, depth * 0.119, 0, b * 0.23, depth * 0.238, z * 0.53);
                    m.box(stone, side * width * 0.34, -depth * 0.109, 0, b * 0.23, depth * 0.218, z * 0.53);
                    for (const k of [-1, 1]) {
                        const len = depth * (k > 0 ? 0.179 : 0.17),
                            u = side * width * (k > 0 ? 0.28 : 0.34);
                        m.box(wall, u, k * len * 0.54, z * 0.53, b * 0.255, len, z * 0.05);
                        for (let j = 0; j < 5; j++)
                            m.box(stone, u, k * len * (0.14 + j * 0.185), z * 0.58, b * 0.24, len * 0.107, z * 0.066);
                    }
                    gate(side * width * 0.39, 0, width * 0.135, z * 1.29);
                    gate(side * width * 0.28, depth * 0.238, width * 0.113, z * 0.99);
                    gate(side * width * 0.34, -depth * 0.218, width * 0.087, z * 0.87);
                    for (const [u, r] of [
                        [0.091, 0.098],
                        [0.232, 0.076]
                    ])
                        m.box(stone, side * u * width, 0, 0, width * r, b, z);
                }
                for (const s of [-1, 0, 1])
                    vault(s * width * 0.167, 0, width * (s ? 0.054 : 0.084), b, z * 0.45, z * 0.37, z);
                m.box(stone, 0, 0, z, width * 0.55, b * 1.15, z * 0.096);
                if (!broken) {
                    const gallery = (base: number, l: number, depth: number, height: number, n: number) => {
                        m.box(shade, 0, 0, base, l, depth, height);
                        for (const s of [-1, 1]) {
                            const v = s * depth * 0.5;
                            m.box(wood, 0, v, base, l, 0.49, height * 0.22);
                            m.box(wood, 0, v, base + height * 0.76, l, 0.52, height * 0.24);
                            m.box(gold, 0, v, base + height * 0.71, l, 0.49, height * 0.05);
                            for (let i = 0; i <= n; i++) {
                                const a = l * (i / n - 0.5);
                                m.box(wood, a, v, base, l * 0.018, 0.87, height);
                                m.box(stone, a, v, base, l * 0.025, 0.945, height * 0.081);
                                m.box(wood, a, v + s * 0.279, base + height * 0.85, l * 0.041, 1.15, height * 0.15);
                            }
                        }
                    };
                    gallery(z * 1.096, width * 0.46, b * 0.81, z * 0.45, 10);
                    pavilionRoof(0, 0, z * 1.546, width * 0.545, b * 1.16, z * 0.44, east);
                    if (east) {
                        gallery(z * 1.986, width * 0.315, b * 0.58, z * 0.344, 7);
                        pavilionRoof(0, 0, z * 2.33, width * 0.39, b * 0.89, z * 0.475);
                    }
                }
                break;
            }
            case 'amphitheater': {
                const { arcStart, arcEnd, innerRatio } = op.args[4] as {
                    arcStart: number;
                    arcEnd: number;
                    innerRatio: number;
                };
                const radius = min(w, d),
                    arc = arcEnd - arcStart;
                const full = arc > PI,
                    n = full ? 32 : 16,
                    pitch = arc / n;
                const h = min(radius * 0.336, 31),
                    tiers = radius > 40 ? 10 : 6;
                const sectors = broken && full ? n - 6 : n;
                const bowl = radius * 0.924,
                    track = radius * innerRatio;
                const step = (bowl - track) / tiers;
                for (let i = 0; i < sectors; i++) {
                    const a = arcStart + pitch * i,
                        b = a + pitch;
                    const stair = i % 4 === 0;
                    for (let j = 0; j < tiers; j++) {
                        const r = track + j * step,
                            z = h * (0.109 + (0.783 * (j + 1)) / tiers);
                        const floor = j === 0 ? 0 : z - (0.783 * h) / tiers;
                        band(a, b, r, r + step, floor, z, stair ? 0x997c5e : j % 3 === 0 ? 0xd7c2a3 : wall, false);
                        if (!full || broken) {
                            const close = (az: number) =>
                                quad(
                                    wall,
                                    radial(r, az, 0),
                                    radial(r + step, az, 0),
                                    radial(r + step, az, z),
                                    radial(r, az, z)
                                );
                            if (i === 0) close(a);
                            if (i === sectors - 1) close(b);
                        }
                    }
                    // Two storeys of actual vaulted recesses. The dark inner
                    // gallery sits behind the arches, flush with the seating bowl.
                    const face = (t: number, z: number, depth = 1): WonderPoint => {
                        const p = radial(radius * depth, a, z * h),
                            q = radial(radius * depth, b, z * h);
                        return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), p[2]];
                    };
                    quad(shade, face(0, 0, 0.923), face(1, 0, 0.923), face(1, 0.892, 0.923), face(0, 0.892, 0.923));
                    for (const start of [0, 0.43]) {
                        const top = start + 0.43;
                        const column = (t: number, s: number) => {
                            quad(wall, face(t, start), face(t, top), face(s, top), face(s, start));
                            quad(
                                stone,
                                face(s, start),
                                face(s, start, 0.923),
                                face(s, start + 0.218, 0.923),
                                face(s, start + 0.218)
                            );
                        };
                        column(0, 0.206);
                        column(1, 0.794);
                        const arch = (j: number, depth = 1) =>
                            face(0.5 - 0.294 * cos((j * PI) / 5), start + 0.218 + 0.155 * sin((j * PI) / 5), depth);
                        for (let j = 0; j < 5; j++) {
                            const p = arch(j),
                                q = arch(j + 1);
                            quad(
                                j === 2 ? 0xe3cba6 : wall,
                                p,
                                q,
                                face(0.5 - 0.294 * cos(((j + 1) * PI) / 5), top),
                                face(0.5 - 0.294 * cos((j * PI) / 5), top)
                            );
                            quad(0x88735b, p, q, arch(j + 1, 0.923), arch(j, 0.923));
                        }
                        quad(
                            stone,
                            face(0, top - 0.035, 1.001),
                            face(1, top - 0.035, 1.001),
                            face(1, top, 1.018),
                            face(0, top, 1.018)
                        );
                        quad(wall, face(0, top, 1.018), face(1, top, 1.018), face(1, top, 0.923), face(0, top, 0.923));
                    }
                    const [u, v] = radial(radius, a, 0);
                    m.box(stone, u, v, 0, radius * 0.043, radius * 0.043, h * 0.875, a);
                    band(a, b, bowl, radius, 0.892 * h, h, stone, false);
                    quad(wall, face(0, 0.86), face(1, 0.86), face(1, 1), face(0, 1));
                    quad(
                        shade,
                        face(0.393, 0.885, 1.001),
                        face(0.607, 0.885, 1.001),
                        face(0.607, 0.965, 1.001),
                        face(0.393, 0.965, 1.001)
                    );
                    if (stair && !broken) {
                        const post = radial(radius * 0.954, a, h * 1.291);
                        m.beam(wood, radial(radius * 0.954, a, h), post, radius * 0.0063);
                        m.tri(
                            i % 8 === 0 ? 0xa45842 : 0xb99355,
                            post,
                            [post[0], post[1], h * 1.108],
                            [post[0] + radius * 0.094, post[1] + radius * 0.042, h * 1.215]
                        );
                    }
                }
                if (full) {
                    m.ring(0xb9996d, x, y, -0.1, track, 0.285, track, n);
                    m.ring(0xd7bf94, x, y, 0.185, track * 0.9, 0.046, track * 0.9, n);
                    for (let i = 0; i < n; i += 4) {
                        const a = arcStart + pitch * (i + 0.5),
                            [u, v] = radial(track + step * 1.65, a, h * 0.25);
                        m.box(0x79634c, u, v, 0, step * 3.125, radius * 0.081, h * 0.226, a);
                        m.box(stone, u, v, h * 0.226, step * 3.26, radius * 0.102, h * 0.039, a);
                    }
                }
                break;
            }
            case 'bazaarGrid': {
                const { cols, rows, cellStyle, centerPlaza } = op.args[4] as {
                    cols: number;
                    rows: number;
                    cellStyle: string;
                    centerPlaza: boolean;
                };
                const b = w / cols,
                    t = d / rows,
                    h = min(7, min(b, t) * 0.48);
                const awnings = [0xa96344, 0x678d86, 0xb39554, 0xa77865];
                m.box(stone, x + w / 2, y + d / 2, 0, w, d, 0.34);
                for (let i = 0; i < cols; i++)
                    for (let j = 0; j < rows; j++) {
                        const u = (i + 0.5) / cols,
                            v = (j + 0.5) / rows,
                            key = (i * 7 + j + plan.seed) >>> 0;
                        if (centerPlaza && Math.abs(u - 0.5) < 0.19 && Math.abs(v - 0.5) < 0.19) continue;
                        const cx = x + w * u,
                            cy = y + d * v;
                        if (broken && key % 3 === 0) continue;
                        m.box(wall, cx, cy - t * 0.07, 0.34, b * 0.71, t * 0.58, h);
                        if (cellStyle === 'hall') roofCap(cx, cy - t * 0.07, h + 0.34, b * 0.81, t * 0.71, h * 0.55);
                        else {
                            const r = min(b, t) * 0.34;
                            m.ring(roof, cx, cy - t * 0.07, h + 0.34, r, h * 0.44, r * 0.64, 8);
                            m.ring(aqua, cx, cy - t * 0.07, 1.44 * h + 0.34, r * 0.64, h * 0.27, r * 0.12, 8);
                        }
                        if (!broken && min(t, b) > 6) {
                            const front = cy + t * 0.22,
                                awning = cy + t * 0.406;
                            m.box(shade, cx, front + 0.032, 0.34, b * 0.53, 0.112, h * 0.73);
                            const overhang = (u: number, at: number, z: number): WonderPoint => [
                                cx + u * b,
                                at,
                                0.34 + z * h
                            ];
                            for (let k = 0; k < 5; k++) {
                                const l = (k - 2.5) * 0.128,
                                    r = l + 0.128;
                                const color = k % 2 === 0 ? awnings[key % 4] : 0xedd8b0;
                                quad(
                                    color,
                                    overhang(l, front, 0.81),
                                    overhang(r, front, 0.81),
                                    overhang(r, awning, 0.611),
                                    overhang(l, awning, 0.611)
                                );
                                quad(
                                    color,
                                    overhang(l, awning, 0.611),
                                    overhang(r, awning, 0.611),
                                    overhang(r, awning, 0.532),
                                    overhang(l, awning, 0.532)
                                );
                            }
                            if (key % 3 === 0) {
                                for (const s of [-1, 1])
                                    m.box(wood, cx + s * b * 0.284, awning - 0.11, 0.34, 0.18, 0.18, h * 0.6);
                                m.box(wood, cx, awning - 0.36, 0.34, b * 0.424, 0.85, h * 0.194);
                                for (const sign of [-1, 1])
                                    m.box(
                                        sign < 0 ? 0x993f2c : gold,
                                        cx + sign * b * 0.099,
                                        awning - 0.36,
                                        0.34 + h * 0.194,
                                        b * 0.165,
                                        0.686,
                                        h * 0.078,
                                        0,
                                        b * 0.104,
                                        0.4
                                    );
                            }
                        }
                    }
                if (centerPlaza) {
                    const r = min(w, d) * 0.096,
                        cx = x + w / 2,
                        cy = y + d / 2;
                    m.ring(wall, cx, cy, 0.34, r, 1.04);
                    m.ring(aqua, cx, cy, 1.38, r * 0.84, 0.12);
                    m.ring(stone, cx, cy, 1.5, r * 0.11, r * 0.53, r * 0.06, 8);
                    m.ring(gold, cx, cy, 1.5 + r * 0.53, r * 0.09, r * 0.16, r * 0.34);
                }
                break;
            }
            case 'cliffFacade': {
                const { kind, count } = op.args[4] as { kind: string; count: number };
                const bay = w / count;
                if (kind === 'moai-row') {
                    const r = min(bay * 0.29, d * 0.21, 5);
                    m.box(stone, x, y, 0, w, d * 0.45, r * 0.43);
                    for (let i = 0; i < count; i++) {
                        const u = x + (count > 1 ? (i / (count - 1) - 0.5) * w * 0.78 : 0);
                        if (broken && i === Math.floor(count / 2)) continue;
                        m.box(0x786961, u, y, r * 0.43, r * 2, r * 1.28, r * 2.37, 0, r * 1.12, r * 0.94);
                        m.box(0x8c7967, u, y, 2.8 * r, r * 1.26, r * 1.15, r * 2.06, 0, r * 1.57, r * 1.48);
                        m.box(shade, u, y + r * 0.59, r * 4.09, r * 1.39, r * 0.32, r * 0.24);
                        m.box(stone, u, y + r * 0.71, r * 3.47, r * 0.34, r * 0.48, r * 0.83, 0, r * 0.21, r * 0.22);
                        m.ring(0x924e36, u, y, r * 4.86, r * 0.79, r * 0.56, r * 0.73, 8);
                    }
                    break;
                }
                const idol = kind === 'colossus-niche',
                    grotto = kind === 'grotto-row';
                const h = min(w * (idol ? 0.82 : 0.395), d * 2.45),
                    face = y + d * 0.025;
                const rock = [0x8f745d, 0x9f8569, 0xb19677, 0x95785e];
                for (let i = 0; i < count; i++) {
                    const u = x - w / 2 + bay * (i + 0.5);
                    const height = h * (0.78 + 0.085 * sin(i * 3.7 + 0.37) + 0.085 * cos((PI * (u - x)) / w));
                    const ridge = (j: number): WonderPoint[] => {
                        const a = sin(j * 2.18 + 0.89),
                            b = cos(j * 4.71 + 0.12);
                        const xx = x - w / 2 + bay * j;
                        return [
                            [xx, y - d * 0.459, 0],
                            [xx, y - d * 0.442, h * (0.85 + a * 0.08)],
                            [xx, y - d * (0.26 + b * 0.056), h * (0.935 + 0.078 * a + 0.04 * b)],
                            [xx, y - d * 0.025, h * (0.836 + b * 0.048)],
                            [xx, y + d * 0.021, h * 0.753],
                            [xx, y + d * 0.021, 0]
                        ];
                    };
                    const p = ridge(i),
                        q = ridge(i + 1);
                    for (let j = 0; j < p.length - 1; j++) {
                        quad(rock[(i + j) % 4], p[j], q[j], q[j + 1], p[j + 1]);
                        if (i === 0 && j > 0) m.tri(rock[1], p[0], p[j], p[j + 1]);
                        if (i === count - 1 && j > 0) m.tri(rock[2], q[0], q[j], q[j + 1]);
                    }
                    const rift = u + bay * 0.176 * sin(i * 2.74);
                    m.box(
                        rock[(i + 1) % 4],
                        rift,
                        y - d * 0.196,
                        h * 0.74,
                        bay * 1.04,
                        d * 0.456,
                        max(h * 0.078, height - h * 0.631),
                        0.042 * sin(i),
                        bay * 0.57,
                        d * 0.26
                    );
                    if (idol && Math.abs(u - x) < w * 0.24) continue;
                    for (const base of [0.22, 0.553]) {
                        m.box(
                            rock[(i + 3) % 4],
                            u,
                            y + d * 0.012,
                            base * h,
                            bay * 0.96,
                            d * 0.061,
                            h * 0.038,
                            0,
                            bay * 0.836,
                            d * 0.026
                        );
                    }
                    const levels = grotto ? 2 : 1;
                    for (let row = 0; row < levels; row++) {
                        const v = h * (0.08 + row * 0.365),
                            a = h * (grotto ? 0.285 : 0.56);
                        m.box(shade, u, face, v, bay * 0.67, d * 0.22, a, 0, bay * 0.54, d * 0.22);
                        if (grotto) {
                            m.ring(stone, u, face + d * 0.105, v, bay * 0.17, a * 0.53, bay * 0.119, 7);
                            m.dome(gold, u, face + d * 0.105, v + a * 0.53, bay * 0.132, a * 0.25);
                        } else {
                            const leg = (px: number) => {
                                const at = face + d * 0.19,
                                    r = min(bay * 0.114, d * 0.109);
                                m.ring(stone, px, at, 0, r, h * 0.65, r * 0.812, 8);
                                m.ring(wall, px, at, h * 0.65, r * 0.82, h * 0.04, r * 1.41, 8);
                                m.box(stone, px, at, 0, r * 2.46, r * 2.46, h * 0.046);
                            };
                            leg(u - bay * 0.419);
                            if (i === count - 1 || (idol && Math.abs(u + bay - x) < w * 0.24)) leg(u + bay * 0.419);
                            if (idol) {
                                m.box(stone, u, face + d * 0.138, h * 0.69, bay, d * 0.439, h * 0.048);
                                m.box(wall, u, face + d * 0.138, h * 0.738, bay, d * 0.491, h * 0.022);
                            }
                        }
                    }
                }
                if (idol) {
                    const r = min(w * 0.096, d * 0.208, h * 0.126),
                        v = y + d * 0.211;
                    const robe = plan.proto === 'monu-buddha' ? 0xb67e45 : stone;
                    const marble = 0xd8b98b,
                        hair = 0x494040;
                    const part = (u: number, f: number, z: number): WonderPoint => [x + u * r, v + f * r, z * r];
                    // The arch over the head continues down both jambs.
                    const arch = (j: number, radius: number, front: number): WonderPoint =>
                        part(radius * cos((j * PI) / 16), front, 4.66 + radius * sin((j * PI) / 16));
                    for (const s of [-1, 1]) {
                        quad(
                            stone,
                            part(2.48 * s, -0.42, 0),
                            part(2.48 * s, -0.42, 4.66),
                            part(2.23 * s, -0.42, 4.66),
                            part(2.23 * s, -0.42, 0)
                        );
                        quad(
                            0x80604c,
                            part(2.23 * s, -0.42, 0),
                            part(2.23 * s, -0.42, 4.66),
                            part(2.23 * s, -0.79, 4.66),
                            part(2.23 * s, -0.79, 0)
                        );
                        quad(
                            0x75604b,
                            part(2.48 * s, -0.42, 0),
                            part(2.48 * s, -0.42, 4.66),
                            part(2.48 * s, -0.95, 4.66),
                            part(2.48 * s, -0.95, 0)
                        );
                    }
                    quad(
                        0x463631,
                        part(-2.23, -0.79, 0),
                        part(-2.23, -0.79, 4.66),
                        part(2.23, -0.79, 4.66),
                        part(2.23, -0.79, 0)
                    );
                    for (let i = 0; i < 16; i++) {
                        quad(
                            i % 2 === 0 ? stone : 0xb49879,
                            arch(i, 2.48, -0.42),
                            arch(i, 2.23, -0.42),
                            arch(i + 1, 2.23, -0.42),
                            arch(i + 1, 2.48, -0.42)
                        );
                        quad(
                            0x805f47,
                            arch(i, 2.23, -0.42),
                            arch(i, 2.23, -0.79),
                            arch(i + 1, 2.23, -0.79),
                            arch(i + 1, 2.23, -0.42)
                        );
                        quad(
                            0x906e56,
                            arch(i, 2.48, -0.42),
                            arch(i, 2.48, -0.95),
                            arch(i + 1, 2.48, -0.95),
                            arch(i + 1, 2.48, -0.42)
                        );
                        m.tri(0x463631, part(0, -0.79, 4.66), arch(i, 2.23, -0.79), arch(i + 1, 2.23, -0.79));
                    }
                    if (plan.proto === 'monu-relief') {
                        // Low relief in the cliff face. A crowned ruler and two
                        // kneeling attendants occupy different carving depths.
                        const carve = (color: number, front: number, points: number[][]) => {
                            const ring = (z: number) => points.map(([u, h]) => part(u, z, h));
                            m.shell(color, ring(-0.78), ring(front));
                        };
                        carve(0x82624b, -0.717, [
                            [-2.2, 0.25],
                            [2.2, 0.25],
                            [2.2, 4.64],
                            [1.59, 5.97],
                            [0.69, 6.58],
                            [-0.69, 6.58],
                            [-1.59, 5.97],
                            [-2.2, 4.64]
                        ]);
                        carve(stone, -0.462, [
                            [-0.681, 0.643],
                            [0.785, 0.643],
                            [0.396, 3.045],
                            [-0.426, 3.045]
                        ]);
                        carve(wall, -0.422, [
                            [-0.426, 2.913],
                            [0.429, 2.913],
                            [0.611, 4.34],
                            [0, 4.688],
                            [-0.631, 4.34]
                        ]);
                        carve(stone, -0.36, [
                            [-0.36, 4.483],
                            [0.297, 4.483],
                            [0.582, 4.944],
                            [0.378, 5.455],
                            [-0.368, 5.455]
                        ]);
                        carve(gold, -0.347, [
                            [-0.438, 5.288],
                            [0.451, 5.288],
                            [0.573, 5.832],
                            [0.045, 6.172],
                            [-0.568, 5.8]
                        ]);
                        carve(0x86583b, -0.335, [
                            [-0.301, 4.774],
                            [0.317, 4.699],
                            [0.29, 4.112],
                            [-0.069, 4.362]
                        ]);
                        carve(shade, -0.328, [
                            [0.012, 5.1],
                            [0.333, 5.129],
                            [0.112, 5.004]
                        ]);
                        carve(0xcb9651, -0.392, [
                            [-0.476, 4.103],
                            [-0.539, 4.304],
                            [0.46, 3.41],
                            [0.444, 3.24]
                        ]);
                        for (let i = -1; i <= 1; i++)
                            carve(0x96734c, -0.436, [
                                [i * 0.326 - 0.025, 0.762],
                                [i * 0.326 + 0.039, 0.762],
                                [i * 0.152, 2.83]
                            ]);
                        carve(0xbd955a, -0.347, [
                            [-0.436, 2.91],
                            [0.425, 2.91],
                            [0.444, 3.108],
                            [-0.471, 3.108]
                        ]);
                        m.beam(wall, part(-0.461, -0.402, 4.155), part(-0.917, -0.42, 3.131), r * 0.176);
                        m.beam(wall, part(0.42, -0.402, 4.178), part(1.18, -0.37, 3.913), r * 0.175);
                        m.beam(gold, part(1.21, -0.317, 2.756), part(1.21, -0.317, 5.34), r * 0.061);
                        carve(gold, -0.311, [
                            [1.035, 5.286],
                            [1.392, 5.286],
                            [1.21, 5.731]
                        ]);
                        for (const s of [-1, 1]) {
                            carve(stone, -0.57, [
                                [1.03 * s, 0.631],
                                [1.938 * s, 0.631],
                                [1.827 * s, 1.386],
                                [1.452 * s, 1.473]
                            ]);
                            m.beam(wall, part(s * 1.655, -0.562, 1.379), part(s * 1.377, -0.55, 2.246), r * 0.242);
                            m.beam(wall, part(s * 1.381, -0.535, 2.08), part(s * 0.881, -0.547, 1.846), r * 0.087);
                            m.ring(
                                stone,
                                x + r * s * 1.349,
                                v - 0.554 * r,
                                r * 2.178,
                                r * 0.158,
                                r * 0.422,
                                r * 0.239,
                                8
                            );
                            for (let k = 0; k < 4; k++) {
                                const f = 2.844 + 0.271 * k;
                                carve(0xc09e7a, -0.649, [
                                    [s * 1.642, f],
                                    [s * 1.972, f + 0.073],
                                    [s * 1.642, f + 0.133]
                                ]);
                            }
                        }
                        m.box(stone, x, v - 0.447 * r, 0, r * 4.64, r * 0.897, r * 0.647);
                        break;
                    }
                    const ray = (a: number, b: number): WonderPoint => part(b * cos(a), -0.757, 4.837 + b * sin(a));
                    for (let i = 0; i < 24; i++) {
                        const a = (i * tau) / 24,
                            b = ((i + 1) * tau) / 24;
                        m.tri(i % 2 ? 0xcf944d : 0xdbad60, part(0, -0.757, 4.837), ray(a, 1.38), ray(b, 1.38));
                        quad(gold, ray(a, 1.38), ray(a, 1.5), ray(b, 1.5), ray(b, 1.38));
                        m.tri(0xe8bc69, ray(a, 1.5), ray((a + b) * 0.5, 1.69), ray(b, 1.5));
                    }
                    // A double lotus plinth carries the crossed legs.
                    m.ring(stone, x, v, 0, r * 2.25, r * 0.39, r * 2.2, 18, r * 1.29);
                    m.ring(0x91673d, x, v, r * 0.39, r * 2.06, r * 0.48, r * 1.89, 18, r * 1.23);
                    m.ring(gold, x, v, r * 0.87, r * 2.09, r * 0.16, r * 2.17, 18, r * 1.28);
                    for (let i = 0; i < 14; i++) {
                        const bud = (s: number, z: number, q: number) =>
                            part(q * 2.18 * cos((s * PI) / 14), q * 1.29 * sin((s * PI) / 14), z);
                        const c = bud(i + 0.5, 0.628, 1.04),
                            a = bud(i, 0.72, 0.953),
                            b = bud(i + 1, 0.72, 0.953);
                        const tip = bud(i + 0.5, 0.961, 1),
                            stem = bud(i + 0.5, 0.398, 0.96);
                        quad(0xe9be77, stem, a, tip, c);
                        quad(0xcca068, stem, c, tip, b);
                    }
                    for (const side of [-1, 1]) {
                        m.dome(robe, x + side * r * 0.93, v + r * 0.37, r * 1.03, r * 0.88, r * 0.78);
                        m.beam(robe, part(side * 0.877, 0, 3.57), part(side * 1.24, 0.38, 2.12), r * 0.367);
                        m.dome(robe, x + side * r * 0.849, v, r * 3.5, r * 0.397, r * 0.398);
                        m.beam(robe, part(side * 1.24, 0.376, 2.16), part(side * 0.624, 0.772, 1.952), r * 0.285);
                        m.beam(marble, part(side * 0.68, 0.741, 1.96), part(side * 0.081, 1.026, 1.851), r * 0.169);
                        m.ring(
                            marble,
                            x + r * side * 0.131,
                            v + r * 1.06,
                            r * 1.746,
                            r * 0.293,
                            r * 0.157,
                            r * 0.23,
                            8,
                            r * 0.157
                        );
                    }
                    // Bias the robe across one shoulder. Each fold follows
                    // the same shoulder and waist profile as the body.
                    const cloth = (a: number, z: number, width: number, depth: number): WonderPoint =>
                        part(width * cos(a), depth * sin(a), z);
                    const seams = [
                        [1.031, 1.34, 0.877],
                        [1.944, 1.09, 0.821],
                        [2.31, 0.93, 0.761],
                        [3.37, 1.037, 0.751],
                        [3.68, 0.922, 0.625],
                        [4.01, 0.425, 0.424]
                    ];
                    for (let i = 0; i < 18; i++) {
                        const a = (i * tau) / 18,
                            b = ((i + 1) * tau) / 18;
                        for (let j = 1; j < seams.length; j++) {
                            const [lz, lx, ly] = seams[j - 1],
                                [uz, ux, uy] = seams[j];
                            quad(
                                robe,
                                cloth(a, lz, lx, ly),
                                cloth(b, lz, lx, ly),
                                cloth(b, uz, ux, uy),
                                cloth(a, uz, ux, uy)
                            );
                        }
                    }
                    for (let i = 0; i < 5; i++) {
                        const curve = (j: number, offset: number): WonderPoint => {
                            const a = (j * PI) / 12;
                            return cloth(a, 3.54 - i * 0.195 - 0.493 * sin(a) + 0.175 * cos(a) + offset, 1.056, 0.772);
                        };
                        for (let j = 1; j < 11; j++)
                            quad(
                                i === 0 ? gold : 0xc79459,
                                curve(j, 0),
                                curve(j + 1, 0),
                                curve(j + 1, 0.059),
                                curve(j, 0.059)
                            );
                    }
                    // Chin, cheekbones and forehead have different slopes.
                    for (const [z, base, crown, height] of [
                        [3.92, 0.334, 0.357, 0.242],
                        [4.162, 0.315, 0.589, 0.324],
                        [4.486, 0.589, 0.671, 0.501],
                        [4.987, 0.671, 0.593, 0.199]
                    ]) {
                        m.ring(marble, x, v, z * r, base * r, height * r, crown * r, 16, base * r * 0.952);
                    }
                    for (const s of [-1, 1]) {
                        m.ring(marble, x + s * r * 0.641, v, r * 4.229, 0.088 * r, 0.607 * r, 0.133 * r, 8, 0.113 * r);
                        const eyelid = (u: number, f: number, z: number) => part(s * u, f, z);
                        m.tri(
                            0x6c5143,
                            eyelid(0.092, 0.632, 4.721),
                            eyelid(0.217, 0.605, 4.678),
                            eyelid(0.398, 0.505, 4.728)
                        );
                        m.tri(
                            0x654638,
                            eyelid(0.074, 0.65, 4.838),
                            eyelid(0.276, 0.622, 4.924),
                            eyelid(0.415, 0.531, 4.883)
                        );
                    }
                    m.tri(marble, part(0, 0.616, 4.883), part(-0.102, 0.557, 4.561), part(0, 0.735, 4.543));
                    m.tri(0xc8a573, part(0, 0.616, 4.883), part(0, 0.735, 4.543), part(0.102, 0.557, 4.561));
                    m.tri(0x92594c, part(-0.165, 0.524, 4.43), part(0.165, 0.524, 4.43), part(0, 0.569, 4.378));
                    m.dome(hair, x, v, r * 5.083, r * 0.711, r * 0.634);
                    m.dome(hair, x, v, r * 5.673, r * 0.291, r * 0.322);
                    for (let i = 0; i < 14; i++) {
                        const a = (i * tau) / 14;
                        m.ring(
                            hair,
                            x + r * 0.633 * cos(a),
                            v + r * 0.633 * sin(a),
                            r * 5.064,
                            r * 0.121,
                            r * 0.218,
                            r * 0.088,
                            7
                        );
                    }
                } else if (!grotto) {
                    m.box(stone, x, face + d * 0.18, h * 0.69, w * 0.97, d * 0.43, h * 0.087);
                    m.box(wall, x, face + d * 0.2, h * 0.777, w * 0.87, d * 0.32, h * 0.188, 0, w * 0.09, d * 0.28);
                }
                break;
            }
            case 'dolmenChamber': {
                const h = min(Number(op.args[4]), d * 0.79);
                for (const u of [0.21, 0.77])
                    m.box(0x867665, x + w * u, y + d * 0.51, 0, w * 0.318, d * 0.68, h, u * 0.262, w * 0.239, d * 0.71);
                m.box(shade, x + w * 0.5, y + d * 0.19, 0, w * 0.5, d * 0.219, h);
                const slab = [
                    [0.02, 0.23],
                    [0.18, 0.03],
                    [0.74, 0],
                    [0.98, 0.19],
                    [1, 0.69],
                    [0.78, 0.94],
                    [0.27, 1],
                    [0, 0.75]
                ];
                const point = (i: number, z: number): WonderPoint => {
                    const [u, v] = slab[i % slab.length];
                    return [x + u * w, y + v * d, z + u * h * 0.073];
                };
                for (let i = 0; i < slab.length; i++) {
                    const a = point(i, h * 1.35),
                        b = point(i + 1, h * 1.35);
                    quad(0x92806d, point(i, h * 0.916), point(i + 1, h * 0.916), b, a);
                    m.tri(stone, [x + w * 0.41, y + d * 0.44, h * 1.415], a, b);
                }
                break;
            }
            case 'menagerie': {
                const q = x * 0.01,
                    side = w === 1 ? 1 : -1;
                const post = min(q * 0.51, 0.39),
                    rail = min(2, 1.75 * q);
                for (const s of [-1, 1]) {
                    const cx = s * q * 24;
                    m.box(0xa7ac75, cx, q * 20, 0, 32 * q, 20 * q, 0.12);
                    for (const t of [-1, 1]) {
                        for (const z of [0.51, 0.84]) {
                            m.box(wood, cx + t * q * 16, q * 20, z * rail, post, q * 20, post);
                            m.box(wood, cx + t * q * 9.5, q * 30, z * rail, post + q * 13, post, post);
                        }
                        m.box(wood, cx, q * 10, (0.675 + t * 0.165) * rail, q * 32, post, post);
                        for (let k = -4; k <= 4; k++)
                            if (t < 0 || k !== 0) m.box(wood, cx + k * 4 * q, q * (20 + t * 10), 0, post, post, rail);
                    }
                    if (broken) continue;
                    for (let i = 0; i < 4; i++) {
                        const u = s * q * (14 + 5.6 * i),
                            v = q * (17 + 3 * sin(2.6 * i + s));
                        const a = i * 1.68 + s,
                            t = min(1.5, q),
                            c = s < 0 ? 0x9e6741 : 0xe0c9aa;
                        const part = (
                            dx: number,
                            dy: number,
                            z: number,
                            b: number,
                            g: number,
                            h: number,
                            tint: number
                        ) =>
                            m.box(
                                tint,
                                u + t * (dx * cos(a) - dy * sin(a)),
                                v + t * (dx * sin(a) + dy * cos(a)),
                                0.12 + t * z,
                                b * t,
                                g * t,
                                h * t,
                                a
                            );
                        part(0, 0, 0.85, 2.34, 0.92, 0.88, c);
                        part(1, 0, 1.52, 0.62, 0.61, 1.03, c);
                        part(1.41, 0, 2.27, 0.95, 0.56, 0.49, c);
                        for (const j of [-1, 1])
                            for (const k of [-1, 1]) part(j * 0.85, k * 0.33, 0, 0.22, 0.22, 1, shade);
                    }
                }
                for (const [u, v, r, b] of [
                    [22, -15, 14, 9],
                    [32, -11, 7, 6],
                    [14, -20, 7, 7]
                ])
                    m.ring(aqua, u * q * side, v * q, 0.04, q * r, 0.13 + u * 0.002, q * r, 16, b * q);
                m.ring(leaf, q * 20 * side, -q * 15, 0.2, q * 6, 0.55, q * 5.2, 12, q * 4);
                m.box(wood, q * 8.5 * side, -q * 15, 0.56, q * 17, q * 2.7, 0.35);
                for (let i = 0; i < 17; i++) {
                    const a = i * 2.4,
                        dist = Math.sqrt(i) * 2.8;
                    const u = (-24 + cos(a) * dist) * side * q,
                        v = (-15 + sin(a) * dist) * q,
                        r = (1.93 + 0.49 * sin(i)) * q;
                    m.ring(wood, u, v, 0, 0.39 * q, r * 1.74, 0.26 * q, 5);
                    m.ring(i % 5 ? leaf : 0x968241, u, v, r * 0.91, r, r * 1.75, 0.18 * q, 7);
                }
                break;
            }
            case 'windDial': {
                const inert = broken || plan.state === 'unfinished';
                const tint = inert ? stone : parseInt(String(op.args[3]).slice(1), 16);
                const h = w * 0.14;
                m.ring(stone, x, y, 0, w, h, w, 24);
                m.ring(inert ? wall : 0x243949, x, y, h, w * 0.961, h * 0.22, w * 0.961, 24);
                for (let i = 0; i < 32; i++) {
                    const a = (i * tau) / 32;
                    if (inert && i % 5 < 2) continue;
                    if (i % 4 === 0) {
                        const tip = radial(w * 0.912, a, h * 1.24),
                            p = radial(w * 0.264, a - 0.32, h * 1.24),
                            r = radial(w * 0.264, a + 0.32, h * 1.24);
                        const q = radial(w * 0.375, a, h * 1.88);
                        m.tri(gold, p, tip, q);
                        m.tri(tint, q, tip, r);
                    } else {
                        const [u, v] = radial(w * 0.857, a, 0);
                        m.box(stone, u, v, h * 1.22, w * 0.084, w * 0.018, h * 0.11, a);
                    }
                }
                if (!inert) {
                    m.ring(gold, x, y, 1.22 * h, w * 0.214, h, w * 0.123, 8);
                    m.ring(tint, x, y, 2.22 * h, w * 0.137, w * 0.43, 0, 8);
                }
                break;
            }
        }
    };
})();
