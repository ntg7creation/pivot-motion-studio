import {along,clamp,dist,dot,lerp,rotate,sub,type V,Y,Z} from '../core/math'
import {Rig,sides,type Side,type World} from '../core/rig'
import {parseGLB} from '../io/glb'

/** Apply all four skin influences to the actual foot surface. This catches
 * heel/toe penetration that testing the ankle centre alone would miss. */
export function soleSampler(mesh:Uint8Array,r:Rig) {
  const {data,array}=parseGLB(mesh)
  const attrs=data.meshes.find(m=>m.name==='Skin')!.primitives[0].attributes
  const v=array(attrs.POSITION),j=array(attrs.JOINTS_0),w=array(attrs.WEIGHTS_0)
  const samples:{side:Side; binds:{k:number;v:V;weight:number}[]}[]=[]
  for(let i=0;i<v.length/3;i++){
    const pt=Array.from(v.subarray(i*3,i*3+3)) as V
    if(pt[1]>.13)continue
    const binds=[]
    for(let n=i*4;n<i*4+4;n++){
      if(!w[n])continue
      const k=data.skins[0].joints[j[n]],b=r.id(data.nodes[k].name)
      binds.push({k:b,v:sub(pt,r.joints[b].restPosition),weight:w[n]})
    }
    samples.push({side:pt[0]>0?'Left':'Right',binds})
  }
  if(!samples.length)throw Error('Missing skin samples')
  return (fk:World)=>{
    const min={Left:Infinity,Right:Infinity}
    for(const {side,binds} of samples){
      let y=0
      for(const {k,v,weight} of binds)y+=weight*(fk.p[k][1]+rotate(fk.q[k],v)[1])
      if(y<min[side])min[side]=y
    }
    return min
  }
}

export {centerOfMass,planar} from '../solver/mass'

/** Closest points on finite segments, including parallel and degenerate cases. */
export function segmentDistance(a:V,b:V,c:V,d:V) {
  const u=sub(b,a),v=sub(d,c),w=sub(a,c)
  const A=dot(u,u),B=dot(u,v),C=dot(v,v),D=dot(u,w),E=dot(v,w),den=A*C-B*B
  let s=den>1e-12?clamp((B*E-C*D)/den):0
  const t=C>1e-12?clamp((B*s+E)/C):0
  s=A>1e-12?clamp((B*t-D)/A):0
  return dist(along(a,u,s),along(c,v,t))
}
type Capsule=[string,V,V,number]
export function intersections(r:Rig,fk:World) {
  const p=(name:string)=>fk.p[r.id(name)]
  const head=along(p('Head'),rotate(fk.q[r.id('Head')],Z),.038)
  const trunk:Capsule[]=[
    ['Head',head,along(head,Y,.052),.093],
    ['Torso',lerp(p('Hips'),p('Neck'),.24),lerp(p('Hips'),p('Neck'),.8),.123]
  ]
  const arms:Capsule[][]=[],legs:Capsule[][]=[]
  const hits:{pair:string;depth:number}[]=[]
  function between(A:Capsule[],B:Capsule[]){
    for(const [a,x,y,u] of A)for(const [b,z,w,v] of B){
      const depth=u+v-segmentDistance(x,y,z,w)
      if(depth>.0001)hits.push({pair:a+' / '+b,depth})
    }
  }
  for(const side of sides){
    const j=(name:string)=>p(side+name)
    const arm:Capsule[]=[
      [side+'Hand',lerp(j('Hand'),j('HandMiddle1'),.35),j('HandMiddle1'),.046],
      [side+'ForeArm',j('ForeArm'),j('Hand'),.039],
      [side+'Arm',j('Arm'),j('ForeArm'),.048]
    ]
    const leg:Capsule[]=[
      [side+'Thigh',lerp(j('UpLeg'),j('Leg'),.24),j('Leg'),.072],
      [side+'Shin',j('Leg'),j('Foot'),.048],
      [side+'Foot',j('Foot'),j('ToeBase'),.045]
    ]
    between(arm.slice(0,2),trunk)
    between(leg.slice(1),trunk)
    arms.push(arm);legs.push(leg)
  }
  between(arms[0],arms[1]);between(legs[0],legs[1]);between(arms.flat(),legs.flat())
  return hits
}
