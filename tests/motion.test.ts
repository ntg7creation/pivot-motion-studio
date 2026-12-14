import {strict as assert} from 'node:assert'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {deg,dist,dotQ,mul,qAngle,rotate,ry,sub,X,Y,Z,type V} from '../src/core/math'
import type {Sample} from '../src/core/rig'
import {library,generate} from '../src/motion/library'
import {decodeFile,encodeFile} from '../src/io/motion'
import {parseGLB} from '../src/io/glb'
import {evaluate,tolerances} from '../src/validation/evaluate'
import {segmentDistance,soleSampler} from '../src/validation/geometry'
import {Player} from '../src/playback/player'
import {mesh,rig} from '../tools/assets'
import {reach} from '../src/solver/limbs'
import {Profile} from '../src/solver/banded'
import {closestPoint,instant,residual} from '../src/solver/pressure'
import {particles} from '../src/solver/mass'
import {trajectory} from '../src/motion/trajectory'
import {direct} from '../src/motion/director'
import {contactsOf,solve} from '../src/motion/pose'
import {crosses,surfaces} from '../src/validation/surface'
import {followThrough} from '../src/motion/follow'

const clips=library.map(r=>generate(rig,r))
const clip=(id:string)=>clips.find(c=>c.id===id)!
const read=(id:string,ext='json')=>decodeFile(readFileSync('public/motions/'+id+'.'+ext),id+'.'+ext,rig.skeleton)
function compare(a:Sample,b:Sample,tol=1e-6){
  assert.ok(dist(a.root,b.root)<tol)
  a.positions.forEach((v,i)=>{
    assert.ok(dist(v,b.positions[i])<tol,'position of '+rig.joints[i].name)
    assert.ok(qAngle(a.rotations[i],b.rotations[i])<tol,'rotation of '+rig.joints[i].name)
  })
}
const sampleSole=soleSampler(mesh,rig)
test('rig has an animation-free skinned bind asset and an exact FK reference',()=>{
  const {data,array}=parseGLB(mesh)
  assert.equal(data.animations,undefined)
  assert.equal(data.skins.length,1)
  assert.equal(data.skins[0].joints.length,rig.joints.length)
  const bind=rig.fk(rig.bindPose())
  rig.joints.forEach((j,i)=>{
    assert.equal(data.nodes[data.skins[0].joints[i]].name,j.name)
    assert.ok(dist(bind.p[i],j.restPosition)<2e-8)
  })
  for(const mesh of data.meshes){
    const a=mesh.primitives[0].attributes
    const w=array(a.WEIGHTS_0)
    for(let i=0;i<w.length;i+=4)assert.ok(Math.abs(w[i]+w[i+1]+w[i+2]+w[i+3]-1)<1e-5)
  }
})

test('analytic hinge reaches its target and remains finite outside its workspace',()=>{
  const upper:V=[.11,-.25,0],lower:V=[.14,-.14,.21]
  const start:V=[.25,1.4,.06],goal:V=[.14,1.36,.43]
  const {mid,lower:q}=reach(start,goal,[0,-1,0],upper,lower,true)
  assert.ok(dist(sub(goal,mid),rotate(q,lower))<1e-7)
  const far=reach(start,[0,1,50],X,upper,lower,true)
  assert.ok(Number.isFinite(far.bend)&&far.bend>8*deg)
  assert.equal(segmentDistance(X,mul(X,-1),Z,mul(Z,-1)),0)
  assert.equal(segmentDistance([0,0,0],X,Y,[1,1,0]),1)
})

test('banded smoothing, mass quadrature and support projection have analytic references',()=>{
  const fit=new Profile(13)
  fit.pin(0,2);fit.pin(12,8)
  for(let i=1;i<12;i++)fit.row(i,1,-2,1,0,4)
  fit.solve().forEach((x,i)=>assert.ok(Math.abs(x-(2+i*.5))<1e-10))
  // An exactly quadratic sequence has zero third difference.
  const smooth=new Profile(21)
  const quadratic=(i:number)=>2-.2*i+.016*i*i
  for(const i of [0,10,20])smooth.pin(i,quadratic(i))
  for(let i=1;i<=18;i++)smooth.jerk(i,0,7)
  smooth.solve().forEach((x,i)=>assert.ok(Math.abs(x-quadratic(i))<1e-9))
  const parts=particles(rig,rig.fk(rig.bindPose()).p)
  assert.equal(parts.length,27)
  assert.ok(Math.abs(parts.reduce((w,p)=>w+p.mass,0)-1)<1e-13)
  const square:V[]=[[0,0,0],X,[1,0,1],Z]
  assert.deepEqual(closestPoint([2,0,.4],square),[1,0,.4])
  assert.deepEqual(closestPoint([.4,0,.2],square),[.4,0,.2])
  const still=instant(rig,rig.fk(clip('idle').frames[0]),['flat','flat'])
  const m=residual([still,still,still],1,60)
  assert.ok(dist(m.error,[0,0,0])<1e-10)
  assert.equal(m.weight,1)
})
test('trajectory optimisation reduces unsupported moments on a common score',()=>{
  const measure=(refine:boolean)=>{
    const rt=library.find(r=>r.id==='rising-turn')!
    const scores=Array.from({length:rt.intervals+1},(_,i)=>rt.score(i/rt.intervals))
    const states=scores.map(s=>direct(rig,s))
    followThrough(states)
    const track=trajectory(rig,states,scores,refine).map((b,i)=>instant(rig,{q:b.world,p:b.positions},contactsOf(states[i])))
    return track.slice(1,-1).reduce((sum,_,i)=>sum+dist(residual(track,i+1,60).error,[0,0,0])**2,0)
  }
  assert.ok(measure(true)<.1*measure(false))
})

test('all standalone files decode to the same 60 fps samples',()=>{
  assert.equal(new Set(clips.map(c=>c.id)).size,clips.length)
  for(const reference of clips){
    for(const type of ['json','glb','bvh'] as const){
      const c=read(reference.id,type)
      assert.equal(c.fps,60)
      assert.equal(c.frameCount,reference.frameCount)
      assert.equal(c.duration,(c.frameCount-1)/60)
      c.frames.forEach((f,i)=>{
        compare(reference.frames[i],f)
        if(i)f.rotations.forEach((q,k)=>assert.ok(dotQ(q,c.frames[i-1].rotations[k])>0))
      })
    }
  }
})
test('triangle audit detects penetration and excludes tangencies on the edge',()=>{
  assert.ok(crosses([.1,.2,-1],[.1,.2,1],[0,0,0],X,Y))
  assert.ok(!crosses([.1,.2,1],[.1,.2,2],[0,0,0],X,Y))
  assert.ok(!crosses([.5,.5,-1],[.5,.5,1],[0,0,0],X,Y))
  const probe=surfaces(mesh,rig)
  assert.equal(probe.pairs.length,40)
  const fk=rig.fk(clip('ready').frames[0])
  assert.deepEqual(probe.test(fk),{})
  // Move one hand inside the head to prove this is a live mesh test.
  fk.p[rig.id('LeftHand')]=fk.p[rig.id('Head')]
  assert.ok(probe.test(fk)['leftArm / head']>0)
  // Force the thumb end through the middle of the index finger.
  const hand=rig.fk(clip('ready').frames[0])
  hand.p[rig.id('RightHandThumb3')]=hand.p[rig.id('RightHandIndex2')]
  assert.ok(probe.test(hand)['rightThumb / rightIndex']>0)
  // Sweep the full closing range on both sides. The exhaustive 240 Hz
  // audit also tests the rotations between the saved motion samples.
  for(let i=0;i<=55;i++){
    const state=direct(rig,{guard:1})
    for(const arm of Object.values(state.arms))arm.fingerTension=i/50-.952
    const body=solve(rig,state)
    const hits=probe.test({q:body.world,p:body.positions})
    for(const pair of Object.keys(hits)){
      assert.doesNotMatch(pair,/Thumb|Index|Middle|Ring|Pinky|Distal/,'finger closure '+i/50)
    }
  }
})

test('turning steps actually change heading, lift each foot and return with both contacts',()=>{
  for(const c of clips.filter(c=>c.category==='Footwork')){
    const face=rig.id('Head')
    const front=rotate(rig.fk(c.frames[c.highlight]).q[face],Z)
    assert.ok(front[0]*(c.id.includes('left')?1:-1)>.4)
    for(const k of [0,1])assert.ok(c.frames.some(f=>f.contacts[k]==='air'))
    compare(c.frames[0],clip('ready').frames[0])
    compare(c.frames.at(-1)!,c.frames[0])
  }
})
test('straight strokes have a smooth knuckle path through the main extension',()=>{
  for(const side of ['Left','Right']){
    const c=clip('straight-'+side.toLowerCase())
    const k=rig.id(side+'HandMiddle1')
    const points=c.frames.slice(c.highlight-11,c.highlight+1).map(f=>f.positions[k])
    for(let i=1;i<points.length;i++){
      // Allow a millimetre of rounding near the extremum.
      assert.ok((points[i][0]-points[i-1][0])*(side==='Left'?1:-1)<.001)
      assert.ok(points[i][2]-points[i-1][2]>-.001)
    }
    assert.ok(points.at(-1)![2]-points[0][2]>.38)
  }
})
test('directions are world yaw transforms of the complete pose including root translation',()=>{
  for(const c of clips.filter(c=>c.heading)){
    const base=clip(c.id.replace(/-[pm]\d+$/,''))
    const yaw=ry(c.heading)
    c.frames.forEach((f,i)=>f.positions.forEach((p,k)=>assert.ok(dist(p,rotate(yaw,base.frames[i].positions[k]))<1e-7)))
  }
})
test('loop seams, transitions and standalone recoveries join on the same samples',()=>{
  const idle=clip('idle').frames[0],ready=clip('ready').frames[0]
  for(const c of clips){
    if(c.loop)compare(c.frames[0],c.frames.at(-1)!)
    if(!c.heading&&c.category!=='Stances') {
      if(c.category!=='Recoveries')compare(c.id==='enter'||c.id==='shadow-flow'?idle:ready,c.frames[0])
      compare(c.id==='exit'||c.id==='shadow-flow'?idle:ready,c.frames.at(-1)!)
    }
    if(c.category==='Recoveries'){
      const base=clip(c.id.slice('recover-'.length))
      c.frames.forEach((f,i)=>compare(f,base.frames[base.highlight+i]))
    }
  }
})

test('contact, limits and continuity thresholds on serialized samples',()=>{
  for(const c of clips){
    const doc=read(c.id)
    const {summary:s,joints}=evaluate(doc,sampleSole)
    assert.equal(s.limitViolations,0,c.id)
    assert.ok(s.minForceBW>.5&&s.maxForceBW<1.6&&s.rmsResidualMM<2&&s.maxResidualMM<5,'mass balance '+c.id)
    assert.ok(joints[0].jerk.value<190,'pelvis continuity '+c.id)
    assert.ok(s.maxAngularStepDeg<15&&s.maxStepChangeDeg<5,c.id+' continuity')
    assert.equal(s.collisionFrames,0,c.id)
    assert.equal(s.discontinuityFrames,0,c.id)
    assert.ok(s.maxPenetrationMM<tolerances.groundMM,c.id)
    assert.ok(s.maxBetweenFrameDriftMM<tolerances.contactSlipMM&&s.maxBetweenFramePenetrationMM<tolerances.groundMM,c.id)
    assert.ok(s.maxSoleLiftMM<tolerances.soleLiftMM,c.id)
    assert.ok(s.maxDriftMM<tolerances.contactSlipMM&&s.maxSlideMM<tolerances.contactSlipMM,c.id)
    assert.ok(s.maxPositionErrorMM<.0001&&s.maxBoneErrorMM<1e-6,c.id)
    assert.deepEqual(s,JSON.parse(readFileSync('public/reports/'+c.id+'.json','utf8')).summary)
  }
})
test('evaluator catches injected motion errors and decoder rejects corruption',()=>{
  const c=read('ready')
  c.frames[2].root[1]-=.14
  c.frames[3].root[0]+=.4
  c.frames[4].rotations[rig.id('LeftLeg')]=ry(167)
  const {summary,limits}=evaluate(c,sampleSole)
  assert.ok(limits.some(l=>l.metric==='kneeAxisError'&&l.violations>0))
  assert.ok(summary.maxPenetrationMM>90&&summary.maxSlideMM>150)
  assert.ok(summary.discontinuityFrames>0&&summary.limitViolations>0)
  assert.throws(()=>decodeFile(encodeFile(c,'json',mesh),'bad.json',rig.skeleton))
  assert.throws(()=>decodeFile(new Uint8Array([1,2,3]),'bad.glb',rig.skeleton))
  assert.throws(()=>decodeFile(new TextEncoder().encode('HIERARCHY\nROOT Mystery'),'bad.bvh',rig.skeleton))
})
test('fractional playback, endpoint clamp, seek, single stepping and repeat',()=>{
  const p=new Player(read('straight-right'))
  p.play();p.speed=.25;p.advance(.1)
  assert.equal(p.cursor,1.5)
  p.pose().rotations.forEach(q=>assert.ok(Math.abs(dotQ(q,q)-1)<1e-8))
  p.step(1);assert.equal(p.frame,3);assert.ok(!p.playing)
  p.seek(-3);assert.equal(p.frame,0)
  p.speed=1;p.loop=false;p.play();p.advance(3)
  assert.equal(p.cursor,p.last);assert.ok(!p.playing)
  p.loop=true;p.play();p.advance(p.clip.duration+.05)
  assert.equal(p.frame,3)
})
