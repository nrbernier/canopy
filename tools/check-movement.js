async()=>{const g=game,P=g.P,f=g.field,out=[];const run=(sec,inp,cb)=>{let maxStep=0,maxTurn=0,maxSd=0,prev=P.eye.slice(),pn=P.n.slice();for(let i=0;i<sec*60;i++){P.update(1/60,{x:0,y:0,yaw:0,pitch:0,...(typeof inp=='function'?inp(i/60):inp)},g.wind);const d=Math.hypot(...P.eye.map((v,k)=>v-prev[k]));maxStep=Math.max(maxStep,d);const c=P.n[0]*pn[0]+P.n[1]*pn[1]+P.n[2]*pn[2];maxTurn=Math.max(maxTurn,Math.acos(Math.min(1,c))*57.3);if(!P.air)maxSd=Math.max(maxSd,Math.abs(f.sd(...P.p)));prev=P.eye.slice();pn=P.n.slice();cb&&cb(i)}return{p:P.p.map(x=>+x.toFixed(2)),n:P.n.map(x=>+x.toFixed(2)),air:P.air,maxStep:+maxStep.toFixed(3),maxTurn:+maxTurn.toFixed(1),maxSd:+maxSd.toFixed(4),br:P.branch>=0?g.F.trees[g.F.branches[P.branch].tree].name+' L'+g.F.branches[P.branch].level:'ground'}};
g.home();out.push(['home',run(.5,{})]);
// walk to the oak and climb
P.fwd=P.tangent([0-P.p[0],0,0-P.p[2]]);let t0;for(let s=0;s<9;s++)out.push(['climb '+(s*2+2)+'s',run(2,{y:1,run:true})]);
// pine to the very top
await g.view('@pine 1 0.5 0 -.1',1);for(let s=0;s<6;s++)out.push(['pine '+(s*2+2)+'s',run(2,{y:1,run:true})]);
// around a trunk sideways, full circle
await g.view('@beech 6 0 0 0',1);out.push(['circle',run(5,{x:1})]);
// leaps from a set of random perches
let ok=0,n=0,air=[];const S=[...Array(60).keys()];for(const i of S){const b=g.F.branches.filter(b=>b.level==1&&b.solid&&b.pts[0][3]>.03&&b.far!==false&&b.pts[0][1]>4)[(i*977)%1500];if(!b)continue;const q=b.pts[b.pts.length*.5|0];P.place([q[0],q[1]+q[3]+.05,q[2]],[Math.sin(i),0,Math.cos(i)],0);P.eye=P.p.map((v,k)=>v+P.n[k]*.09);let got=null;for(let a=0;a<24&&!got;a++){P.fwd=P.tangent([Math.sin(a*.7+i),0,Math.cos(a*.7+i)]);P.pitch=-.5+(a%6)*.17;got=P.target()}if(!got)continue;n++;P.leap();let t=0;while(P.air&&t<4){P.update(1/60,{x:0,y:0,yaw:0,pitch:0},g.wind);t+=1/60}const d=Math.hypot(...P.p.map((v,k)=>v-got.p[k]));air.push(+d.toFixed(2));if(d<.35)ok++}
out.push(['leaps',n,'on target',ok,air.join(' ')]);return out}
