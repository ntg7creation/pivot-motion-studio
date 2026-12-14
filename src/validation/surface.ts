import {cross,dot,rotate,sub,X,Y,Z,type V} from '../core/math'
import {Rig,type World} from '../core/rig'
import {parseGLB} from '../io/glb'

/** Test for proper segment / triangle crossings. Grazing, coplanar and
 * shared-edge contacts are deliberately excluded from penetration. */
export function crosses(a:V,b:V,c:V,d:V,e:V) {
  const u=sub(d,c),v=sub(e,c),line=sub(b,a)
  const h=cross(line,v),det=dot(u,h)
  if(Math.abs(det)<1e-13)return false
  const s=sub(a,c),x=dot(s,h)/det
  if(x<=0||x>=1)return false
  const q=cross(s,u),y=dot(line,q)/det
  if(y<=0||x+y>=1)return false
  const t=dot(v,q)/det
  return t>1e-5&&t<1-1e-5
}
type Tri=[V,V,V]
function cuts([a,b,c]:Tri,[d,e,f]:Tri){
  return crosses(a,b,d,e,f)||crosses(b,c,d,e,f)||crosses(c,a,d,e,f)
}
type Influence={v:V;weight:number;index:number}
interface Vertex {p:V;weights:Influence[]}
type Axis=0|1|2
const axes=[0,1,2] as const
function center(t:Tri,k:Axis) {return (t[0][k]+t[1][k]+t[2][k])/3}
const collides=(a:Tree,b:Tree)=>a.x0<=b.x1&&b.x0<=a.x1&&a.y0<=b.y1&&b.y0<=a.y1&&a.z0<=b.z1&&b.z0<=a.z1

/** Bind-space partitions, refitted in world coordinates every frame.
 * Triangle references point directly to the updated skinned coordinates. */
class Tree{
  x0=0;y0=0;z0=0;x1=0;y1=0;z1=0
  private left?:Tree
  private right?:Tree
  private vertices:V[]=[]
  constructor(private faces:Tri[]){
    if(faces.length<=5){
      this.vertices=[...new Set(faces.flat())]
      return
    }
    const lengths=axes.map(k=>{
      const v=faces.map(t=>center(t,k))
      return Math.max(...v)-Math.min(...v)
    })
    const axis=lengths.indexOf(Math.max(...lengths)) as Axis
    faces.sort((a,b)=>center(a,axis)-center(b,axis))
    const mid=Math.floor(faces.length/2)
    this.left=new Tree(faces.slice(0,mid));this.right=new Tree(faces.slice(mid))
    this.faces=[]
  }
  refit(){
    if(this.left&&this.right){
      const a=this.left,b=this.right
      a.refit();b.refit()
      this.x0=Math.min(a.x0,b.x0);this.y0=Math.min(a.y0,b.y0);this.z0=Math.min(a.z0,b.z0)
      this.x1=Math.max(a.x1,b.x1);this.y1=Math.max(a.y1,b.y1);this.z1=Math.max(a.z1,b.z1)
      return
    }
    let xo=Infinity,yo=Infinity,zo=Infinity,x=-Infinity,y=-Infinity,z=-Infinity
    for(const v of this.vertices){
      xo=Math.min(xo,v[0]);yo=Math.min(yo,v[1]);zo=Math.min(zo,v[2])
      x=Math.max(x,v[0]);y=Math.max(y,v[1]);z=Math.max(z,v[2])
    }
    this.x0=xo;this.y0=yo;this.z0=zo
    this.x1=x;this.y1=y;this.z1=z
  }
  count(other:Tree):number{
    if(!collides(this,other))return 0
    if(this.left&&this.right)return other.count(this.left)+other.count(this.right)
    if(other.left&&other.right)return this.count(other.left)+this.count(other.right)
    let hits=0
    for(const a of this.faces)for(const b of other.faces)if(cuts(a,b)||cuts(b,a))hits++
    return hits
  }
}

function region(mesh:string,tri:Tri){
  const x=center(tri,0),y=center(tri,1),side=x>0?'left':'right'
  if(mesh==='Trunks')return 'shorts'
  if(mesh==='Jersey')return Math.abs(x)<.205?'torso':''
  if(mesh==='Crop')return 'head'
  if(mesh==='Tape')return side+'Arm'
  if(mesh!=='Skin')return ''
  if(y>1.551)return 'head'
  if(Math.abs(x)>.301&&y<1.348)return side+'Arm'
  if(y<.803&&Math.abs(x)<.28)return side+'Leg'
  return ''
}

const digitNames=['Thumb','Index','Middle','Ring','Pinky']

/** Skin triangles in the hand are assigned to the joint with the largest
 * total weight across their corners. This also defines a set of distal
 * surfaces far enough from the palm and wrap seams to test for crossings. */
function handGroups(bone:string,side:string){
  const match=/Hand(Thumb|Index|Middle|Ring|Pinky)([123])$/.exec(bone)
  if(!match)return [side+'Palm']
  const [,digit,index]=match
  const groups=[side+digit]
  // The thumb opening surrounds the metacarpal and proximal phalanx.
  // Skin adjacent to the flexion crease shares the palm boundary.
  if(index==='3'||(digit!=='Thumb'&&index==='2'))groups.push(side+'Distal')
  return groups
}

/** Additional audit of non-neighbouring regions. This refits triangle
 * trees for the actual skin, wraps and sportswear, not proxy geometry. */
export function surfaces(mesh:Uint8Array,r:Rig) {
  const {data,array}=parseGLB(mesh)
  const groups:Record<string,Tri[]>={}
  const bindings=new Map<V,Vertex>()
  for(const m of data.meshes){
    const primitive=m.primitives[0],a=primitive.attributes
    const indices=array(primitive.indices),v=array(a.POSITION),w=array(a.WEIGHTS_0),j=array(a.JOINTS_0)
    const points:V[]=Array.from({length:v.length/3},(_,i)=>[v[3*i],v[3*i+1],v[3*i+2]])
    const used=new Set<number>()
    for(let i=0;i<indices.length;i+=3){
      const ix=[indices[i],indices[i+1],indices[i+2]]
      const tri=ix.map(k=>points[k]) as Tri
      const name=region(m.name,tri)
      if(!name)continue
      ;(groups[name]??=[]).push(tri)
      if(name.endsWith('Arm')&&Math.abs(center(tri,0))>.4){
        const side=name.slice(0,-3)
        const influence:Record<string,number>={}
        for(const k of ix)for(let t=k*4;t<k*4+4;t++){
          if(!w[t])continue
          const bone=data.nodes[data.skins[0].joints[j[t]]].name
          influence[bone]=(influence[bone]??0)+w[t]
        }
        const primary=Object.keys(influence).sort((a,b)=>influence[b]-influence[a])[0]
        const extra=m.name==='Tape'?[side+'Wrap']:handGroups(primary,side)
        for(const part of extra)(groups[part]??=[]).push(tri)
      }
      for(const k of ix)used.add(k)
    }
    for(const i of used){
      const p=points[i],weights:Influence[]=[]
      for(let k=i*4;k<i*4+4;k++){
        if(!w[k])continue
        const index=r.id(data.nodes[data.skins[0].joints[j[k]]].name)
        weights.push({index,v:sub(p,r.joints[index].restPosition),weight:w[k]})
      }
      bindings.set(p,{p,weights})
    }
  }
  const vertices=Array.from(bindings.values())
  const parts=Object.keys(groups)
  const trees=Object.fromEntries(parts.map(name=>[name,new Tree(groups[name])]))
  const pairs:[string,string][]=[]
  for(const side of ['left','right']){
    for(const part of ['head','torso','shorts','leftLeg','rightLeg'])pairs.push([side+'Arm',part])
    for(const part of ['head','torso'])pairs.push([side+'Leg',part])
  }
  pairs.push(['leftArm','rightArm'],['leftLeg','rightLeg'])
  const bodyPairs=pairs.length
  for(const side of ['left','right']){
    for(const [i,a] of digitNames.entries()){
      for(const b of digitNames.slice(i+1))pairs.push([side+a,side+b])
    }
    pairs.push([side+'Distal',side+'Palm'],[side+'Distal',side+'Wrap'])
  }
  const test=({p,q}:World)=>{
    const axes=q.map((rot,k)=>[rotate(rot,X),rotate(rot,Y),rotate(rot,Z),p[k]])
    for(const vertex of vertices){
      let x=0,y=0,z=0
      for(const {index,v,weight} of vertex.weights){
        const m=axes[index]
        x+=weight*(v[0]*m[0][0]+v[1]*m[1][0]+v[2]*m[2][0]+m[3][0])
        y+=weight*(v[0]*m[0][1]+v[1]*m[1][1]+v[2]*m[2][1]+m[3][1])
        z+=weight*(v[0]*m[0][2]+v[1]*m[1][2]+v[2]*m[2][2]+m[3][2])
      }
      vertex.p[0]=x;vertex.p[1]=y;vertex.p[2]=z
    }
    for(const k of parts)trees[k].refit()
    const hits:Record<string,number>={}
    for(const [a,b] of pairs){
      const count=trees[a].count(trees[b])
      if(count)hits[a+' / '+b]=count
    }
    return hits
  }
  const counts=(names:string[])=>Object.fromEntries(names.map(k=>[k,groups[k].length]))
  const regions=new Set(pairs.slice(0,bodyPairs).flat())
  return {pairs,vertices:vertices.length,triangles:counts(parts.filter(k=>regions.has(k))),
    handSubsets:counts(parts.filter(k=>!regions.has(k))),test}
}
