import {add,align,angle,axis,clamp,compose,cross,deg,dist,dot,dotQ,inv,len,mul,product,qAngle,reject,rotate,rx,rz,sub,unit,type Q,type V,X,Z} from '../core/math'
import {instant,residual} from '../solver/pressure'
import {Player} from '../playback/player'
import {Rig,sides,type Clip,type World} from '../core/rig'
import {centerOfMass,intersections,planar,soleSampler} from './geometry'

type Peak={value:number;frame:number;joint:string}
const peak=():Peak=>({value:0,frame:0,joint:''})
function record(p:Peak,v:number,frame:number,joint:string) {
  if(v>p.value)Object.assign(p,{value:v,frame,joint})
}
const ranges={
  elbow:[6,146],knee:[5,150],kneeAxisError:[0,2],elbowPlaneError:[0,2],hipSwing:[0,125],shoulderElevation:[0,164],
  hipFlexion:[-25,122],hipAbduction:[-26,68],hipRotation:[-55,52],
  shoulderTwist:[-80,95],forearmRoll:[-92,102],
  fingerMCP:[-20,92],fingerPIP:[0,110],fingerDIP:[-10,85],thumbMCP:[0,65],thumbIP:[0,85],toeBend:[-57,18],
  anklePitch:[-30,54],ankleTilt:[-25,25],ankleYaw:[-20,20],wrist:[0,32],spine:[0,53],neck:[0,73]
} as const
type Limit=keyof typeof ranges
interface Limits {joint:string;metric:Limit;min:number;max:number;violations:number;firstFrame?:number}
export const tolerances={jumpDeg:20,linearStepM:.2,secondDifferenceDeg:10,contactSlipMM:1,groundMM:1,soleLiftMM:2}
const minusY:V=[0,-1,0]
function twistAngle(q:Q,axis:V){
  const d=dot([q[0],q[1],q[2]],unit(axis))
  return (2*Math.atan2(d,q[3])/deg+540)%360-180
}
/** Vector changes in the Euclidean tangent space of a joint's unit quaternion.
 * Use the short hemisphere even for input from third-party file readers. */
function angularDelta(a:Q,b:Q):V {
  let [x,y,z,w]=b
  const [i,j,k,r]=a
  const sign=dotQ(a,b)<0?-1:1
  const u:V=[r*x-i*w-j*z+k*y,r*y-j*w-k*x+i*z,r*z-k*w-i*y+j*x]
  return mul(u,sign*2*Math.atan2(len(u),Math.abs(dotQ(a,b)))/(deg*(len(u)||1)))
}
export function evaluate(c:Clip,sole:ReturnType<typeof soleSampler>){
  const r=new Rig(c.skeleton),hz=c.fps
  const lengthError=peak(),positionError=peak(),floor=peak(),slide=peak(),drift=peak(),lift=peak()
  const speed=peak(),acceleration=peak(),jerk=peak(),angular=peak(),angularChange=peak(),collision=peak()
  const segments=r.joints.map(j=>len(j.offset))
  const metrics=r.joints.map(j=>({joint:j.name,velocity:peak(),acceleration:peak(),jerk:peak(),angularSpeed:peak(),squares:[0,0,0]}))
  const limits:Record<string,Limits>={}
  let violationCount=0,collisionFrames=0,penetrationFrames=0,jumpFrames=0
  const contacts={flat:0,ball:0,air:0}
  const pins:(V|null)[]=[null,null]
  let minClearance=Infinity
  const examples:{frame:number;issue:string;detail:string}[]=[]
  let prev:World|undefined
  const velocities:V[]=[],accelerations:V[]=[],rotations:V[]=[]
  let offsetSum=0,offsetCount=0,offsetPeak=0
  const dynamics:ReturnType<typeof instant>[]=[]
  for(let i=0;i<c.frames.length;i++){
    const f=c.frames[i],fk=r.fk(f),p=fk.p,q=fk.q
    dynamics.push(instant(r,fk,f.contacts))
    let jump=false
    for(const [k,j] of r.joints.entries()){
      if(k>0)record(lengthError,Math.abs(dist(p[k],p[j.parent])-segments[k])*1000,i,j.name)
      record(positionError,dist(p[k],f.positions[k])*1000,i,j.name)
      if(!prev)continue
      const m=metrics[k],v=mul(sub(p[k],prev.p[k]),hz)
      record(speed,len(v),i,j.name);record(m.velocity,len(v),i,j.name)
      const omega=angularDelta(c.frames[i-1].rotations[k],f.rotations[k])
      record(angular,len(omega),i,j.name)
      record(m.angularSpeed,len(omega)*hz,i,j.name)
      if(len(omega)>tolerances.jumpDeg||len(v)/hz>tolerances.linearStepM)jump=true
      m.squares[0]+=len(v)**2
      if(i>=2){
        const change=dist(rotations[k],omega)
        if(change>tolerances.secondDifferenceDeg)jump=true
        record(angularChange,change,i,j.name)
        const a=mul(sub(v,velocities[k]),hz)
        record(acceleration,len(a),i,j.name);record(m.acceleration,len(a),i,j.name)
        m.squares[1]+=len(a)**2
        if(i>=3){
          const jrk=dist(a,accelerations[k])*hz
          record(jerk,jrk,i,j.name);record(m.jerk,jrk,i,j.name)
          m.squares[2]+=jrk*jrk
        }
        accelerations[k]=a
      }
      velocities[k]=v;rotations[k]=omega
    }
    if(jump){jumpFrames++;examples.push({frame:i,issue:'discontinuity',detail:'step or angular second difference exceeded threshold'})}
    const surface=sole(fk),com=centerOfMass(r,p)
    const test=(metric:Limit,joint:string,v:number)=>{
      const key=joint+'.'+metric
      const h=limits[key]??={joint,metric,min:Infinity,max:-Infinity,violations:0}
      h.min=Math.min(h.min,v);h.max=Math.max(h.max,v)
      const [a,b]=ranges[metric]
      if(v<a-1e-4||v>b+1e-4){
        if(!h.violations){h.firstFrame=i;examples.push({frame:i,issue:'limit',detail:key})}
        h.violations++;violationCount++
      }
    }
    test('spine','Chest',qAngle(q[0],q[r.id('Chest')])/deg)
    test('neck','Head',qAngle(q[r.id('Chest')],q[r.id('Head')])/deg)
    let underground=false
    for(const [k,s] of sides.entries()){
      const j=(n:string)=>p[r.id(s+n)],rot=(n:string)=>q[r.id(s+n)]
      const u=sub(j('ForeArm'),j('Arm')),l=sub(j('Hand'),j('ForeArm'))
      const thigh=sub(j('Leg'),j('UpLeg')),shin=sub(j('Foot'),j('Leg'))
      // Signed hinge angles catch hyperextension. A knee twist about the
      // long axis can leave the bend unchanged, so test the plane too.
      const kneeQ=f.rotations[r.id(s+'Leg')],elbowQ=f.rotations[r.id(s+'ForeArm')]
      const femur=r.offset(s+'Leg'),tibia=r.offset(s+'Foot')
      const humerus=r.offset(s+'ForeArm')
      const radius=add(r.offset(s+'ForeArmTwist'),r.offset(s+'Hand'))
      const hinge=(a:V,b:V,q:Q)=>{
        const n=unit(cross(a,b)),v=rotate(q,b)
        return Math.atan2(dot(n,cross(a,v)),dot(a,v))/deg
      }
      const kn=cross(femur,tibia),en=unit(cross(humerus,radius))
      test('knee',s+'Leg',hinge(femur,tibia,kneeQ))
      test('kneeAxisError',s+'Leg',angle(kn,rotate(kneeQ,kn))/deg)
      test('elbow',s+'ForeArm',hinge(humerus,radius,elbowQ))
      test('elbowPlaneError',s+'ForeArm',Math.asin(Math.abs(clamp(dot(en,rotate(elbowQ,unit(radius))),-1,1)))/deg)
      test('hipSwing',s+'UpLeg',angle(rotate(q[0],minusY),thigh)/deg)
      // Anatomical leg frame. Remove the A-pose splay, then decompose
      // sagittal flexion, coronal abduction and residual axial rotation.
      const a=r.offset(s+'Leg'),b=r.offset(s+'Foot'),normal=cross(a,b),sign=k===0?1:-1
      const hip=product(f.rotations[r.id(s+'UpLeg')],inv(align(a,normal,minusY,X)))
      const [hx,hy,hz]=rotate(hip,minusY)
      const abd=Math.asin(clamp(hx,-1,1))/deg,flex=Math.atan2(hz,-hy)/deg
      const legAxis=rotate(compose(rz(-abd),rx(flex),hip),Z)
      test('hipFlexion',s+'UpLeg',flex)
      test('hipAbduction',s+'UpLeg',abd*sign)
      test('hipRotation',s+'UpLeg',-Math.atan2(legAxis[0],legAxis[2])/deg*sign)
      const ankle=product(align(b,normal,minusY,X),f.rotations[r.id(s+'Foot')])
      const sideAxis=rotate(ankle,X)
      test('anklePitch',s+'Foot',90-angle(rotate(rot('Foot'),Z),shin)/deg)
      test('ankleTilt',s+'Foot',Math.asin(clamp(sideAxis[1],-1,1))/deg*sign)
      test('ankleYaw',s+'Foot',Math.atan2(-sideAxis[2],sideAxis[0])/deg*sign)
      test('shoulderElevation',s+'Arm',angle(rotate(q[r.id('Chest')],minusY),u)/deg)
      // Project the twist after factoring out the humeral A-pose and
      // the elbow hinge. Forearm roll includes both twist links and wrist.
      const neutral=align(humerus,en,minusY,[-1,0,0])
      const armInChest=compose(inv(q[r.id('Chest')]),rot('Arm'),inv(neutral))
      test('shoulderTwist',s+'Arm',-sign*twistAngle(armInChest,minusY))
      const bent=axis(en,hinge(humerus,radius,elbowQ)*deg-angle(humerus,radius))
      const palm=r.offset(s+'HandMiddle1')
      const radial=reject(sub(r.offset(s+'HandIndex1'),r.offset(s+'HandPinky1')),unit(palm))
      const hand=compose(inv(bent),inv(rot('Arm')),rot('Hand'),inv(align(palm,radial,radius,radial)))
      test('forearmRoll',s+'ForeArmTwist',sign*twistAngle(hand,radius))
      test('wrist',s+'Hand',angle(l,sub(j('HandMiddle1'),j('Hand')))/deg)
      // Project each finger into the actual palm frame. The rig has no
      // fingertip end sites, so carry the last bind axis through the distal
      // rotation to estimate its direction. Thumb opposition is out of plane.
      const forward=unit(palm),transverse=unit(radial)
      const pad=mul(cross(forward,transverse),sign)
      const toPalm=inv(rot('Hand'))
      for(const name of ['Thumb','Index','Middle','Ring','Pinky']){
        const base='Hand'+name
        const direction=(k:number)=>rotate(toPalm,rotate(rot(base+k),unit(r.offset(s+base+Math.min(3,k+1)))))
        const a=direction(1),b=direction(2),d=direction(3)
        if(name==='Thumb'){
          test('thumbMCP',s+base+'2',angle(a,b)/deg)
          test('thumbIP',s+base+'3',angle(b,d)/deg)
        }else{
          const phi=(v:V)=>Math.atan2(dot(v,pad),dot(v,forward))/deg
          const bend=(v:V,w:V)=>(phi(w)-phi(v)+540)%360-180
          test('fingerMCP',s+base+'1',phi(a))
          test('fingerPIP',s+base+'2',bend(a,b))
          test('fingerDIP',s+base+'3',bend(b,d))
        }
      }
      test('toeBend',s+'ToeBase',twistAngle(f.rotations[r.id(s+'ToeBase')],X))
      const contact=f.contacts[k]
      contacts[contact]++
      const clearance=surface[s]*1000
      if(clearance < -tolerances.groundMM)underground=true
      record(floor,-clearance,i,s+'Foot')
      minClearance=Math.min(clearance,minClearance)
      if(contact==='air'){pins[k]=null;continue}
      record(lift,clearance,i,s+'Foot')
      const pivot=planar(j('ToeBase'))
      if(pins[k]&&prev){
        record(drift,dist(pins[k]!,pivot)*1000,i,s+'ToeBase')
        record(slide,dist(pivot,planar(prev.p[r.id(s+'ToeBase')]))*1000,i,s+'ToeBase')
        if(contact==='flat'&&c.frames[i-1].contacts[k]==='flat'){
          record(slide,dist(planar(j('Foot')),planar(prev.p[r.id(s+'Foot')]))*1000,i,s+'Foot')
        }
      }else pins[k]=pivot
      if(f.contacts[1-k]==='air'&&surface[sides[1-k]]>.1){
        const offset=dist(planar(com),pivot)*1000
        offsetCount++;offsetSum+=offset;offsetPeak=Math.max(offsetPeak,offset)
      }
    }
    if(underground)penetrationFrames++
    const hits=intersections(r,fk)
    if(hits.length){
      collisionFrames++
      for(const hit of hits)record(collision,hit.depth*1000,i,hit.pair)
      examples.push({frame:i,issue:'capsules',detail:hits[0].pair})
    }
    prev=fk
  }

  // Audit the continuous player at 240 Hz as well. Local quaternion
  // interpolation can perturb a contact even with perfect saved samples.
  const subfloor=peak(),subdrift=peak()
  const play=new Player(c)
  for(let i=0;i<play.last;i++)for(const alpha of [.25,.5,.75]){
    play.seek(i+alpha)
    const world=r.fk(play.pose()),height=sole(world)
    for(const [k,side] of sides.entries()){
      record(subfloor,-height[side]*1000,i+alpha,side+'Foot')
      if(c.frames[i].contacts[k]==='air'||c.frames[i+1].contacts[k]==='air')continue
      const j=r.id(side+'ToeBase')
      record(subdrift,1000*dist(world.p[j],c.frames[i].positions[j]),i+alpha,side+'ToeBase')
    }
  }
  const loopPosition=peak(),loopRotation=peak()
  if(c.loop)r.joints.forEach((j,k)=>{
    const a=c.frames[0],b=c.frames.at(-1)!
    record(loopPosition,dist(a.positions[k],b.positions[k])*1000,0,j.name)
    record(loopRotation,qAngle(a.rotations[k],b.rotations[k])/deg,0,j.name)
  })
  let minForceBW=Infinity,maxForceBW=-Infinity,maxHorizontalMps2=0,momentSq=0
  const maxResidual=peak()
  const balanceTrace=dynamics.map(({center,single},i)=>{
    const point={frame:i,centerM:center,single}
    if(i<1||i>=dynamics.length-1)return point
    const {error,weight,horizontal,target}=residual(dynamics,i,hz)
    const momentMM=len(error)*1000
    minForceBW=Math.min(minForceBW,weight)
    maxForceBW=Math.max(maxForceBW,weight)
    maxHorizontalMps2=Math.max(maxHorizontalMps2,horizontal)
    momentSq+=momentMM**2
    record(maxResidual,momentMM,i,'COM')
    return {...point,verticalForceBW:weight,horizontalAccelerationMps2:horizontal,momentMM,
      supportPointM:target,horizontalForceBW:horizontal/9.81}
  })
  const summary={
    id:c.id,name:c.name,frameCount:c.frameCount,fps:c.fps,duration:c.duration,
    maxBoneErrorMM:lengthError.value,maxPositionErrorMM:positionError.value,
    limitViolations:violationCount,maxPenetrationMM:floor.value,maxSoleLiftMM:lift.value,
    maxSlideMM:slide.value,maxDriftMM:drift.value,maxSpeedMps:speed.value,
    maxBetweenFramePenetrationMM:subfloor.value,maxBetweenFrameDriftMM:subdrift.value,
    maxAccelerationMps2:acceleration.value,maxJerkMps3:jerk.value,
    maxAngularStepDeg:angular.value,maxStepChangeDeg:angularChange.value,
    discontinuityFrames:jumpFrames,collisionFrames,maxCollisionMM:collision.value,
    maxLoopGapMM:loopPosition.value,maxLoopGapDeg:loopRotation.value,
    minForceBW,maxForceBW,maxHorizontalMps2,rmsResidualMM:Math.sqrt(momentSq/(dynamics.length-2)),maxResidualMM:maxResidual.value,
    meanRaisedFootComOffsetMM:offsetCount?offsetSum/offsetCount:null
  }
  return {
    summary,
    units:{position:'mm',velocity:'m/s',acceleration:'m/s²',jerk:'m/s³',angle:'deg',angularSpeed:'deg/s',frame:'zero based, derivative stamped at last sample'},
    ranges,tolerances,limits:Object.values(limits),contacts,penetrationFrames,minClearanceMM:minClearance,
    balance:{samples:offsetCount,peakOffsetMM:offsetCount?offsetPeak:null,reference:'Projected COM to support MTP with other sole higher than 100 mm',
      method:'27 weighted particles. BW = body weight. Moment divided by body weight about nearest point on approximate contact hull. No reaction measurements.',
      maxResidual,trace:balanceTrace},
    maxima:{lengthError,positionError,floor,lift,slide,drift,subfloor,subdrift,speed,acceleration,jerk,angular,angularChange,collision,loopPosition,loopRotation},
    joints:metrics.map(({squares,...m})=>({...m,rms:{velocity:Math.sqrt(squares[0]/(c.frameCount-1)),
      acceleration:Math.sqrt(squares[1]/(c.frameCount-2)),jerk:Math.sqrt(squares[2]/(c.frameCount-3))}})),
    examples
  }
}
