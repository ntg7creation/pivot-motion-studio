/** Build the offline review page and numerical index from the same artifacts
 * that are delivered to consumers. Fail if any report or recording is stale. */
import {strict as assert} from 'node:assert'
import {readFileSync,writeFileSync,statSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {rig,save} from './assets'
import {decodeFile} from '../src/io/motion'
import type {ClipInfo} from '../src/core/rig'
import type {evaluate} from '../src/validation/evaluate'
import {dist} from '../src/core/math'

type Evaluation=ReturnType<typeof evaluate>
type Check={maxM:number;maxDegrees:number;checks:number}
type Interop={id:string;glb:Check;bvh:Check;numErrors:number;numWarnings:number}
type Audit={id:string;frames:number;sampleCount:number;crossingSamples:number}
type Capture={id:string;inspectedFrames:number[];decodedSamples:number[];cameraAngles:number[][];movieFrames:number;recordingSize:number}
const read=<T>(p:string):T=>JSON.parse(readFileSync(p,'utf8'))
const validation='docs/validation/'
const meta=read<ClipInfo[]>('public/motions/index.json')
const rows=read<Evaluation['summary'][]>('public/reports/index.json')
const surfaces=read<{results:Audit[];sampleRate:number}>(validation+'surfaces.json')
const interop=read<Interop[]>(validation+'interop.json')
const captures=read<Capture[]>(validation+'capture.json')
const viewer=read<{checks:string[];failures:string[]}>(validation+'viewer.json')
assert.deepEqual(viewer.failures,[])
const ids=meta.map(m=>m.id)
for(const collection of [rows,surfaces.results,interop,captures]) assert.deepEqual(collection.map(r=>r.id),ids)
const hashes:Record<string,string>={}
function register(path:string){
  assert.ok(statSync(path).size>0,path)
  hashes[path]=createHash('sha256').update(readFileSync(path)).digest('hex')
}
const joints=['LeftHand','RightHand','LeftFoot','RightFoot','Hips'] as const
const aggregate={
  clips:meta.length,frames:0,jointCount:rig.joints.length,looping:0,durationSeconds:0,motionBytes:0,
  glbErrors:0,glbWarnings:0,globalChecksPerFormat:0,maxGlbMicrometers:0,maxBvhMicrometers:0,maxRotationDegrees:0,
  crossingSamples:0,testedSurfacePoses:0,sampledImages:0,decodedImages:0,recordedFrames:0,viewerChecks:viewer.checks.length,
  maxRootJerk:0,maxRootAcceleration:0
}

const pageData=meta.map((m,index)=>{
  const id=m.id
  const report=read<Evaluation>('public/reports/'+id+'.json')
  const s=report.summary
  const clip=decodeFile(readFileSync('public/motions/'+id+'.json'),id+'.json',rig.skeleton)
  assert.deepEqual(s,rows[index])
  assert.equal(clip.id,id)
  assert.equal(s.frameCount,clip.frames.length)
  assert.equal(m.frameCount,s.frameCount)
  const a=surfaces.results[index],check=interop[index],video=captures[index]
  const n=m.frameCount
  assert.equal(a.frames,n)
  assert.equal(a.sampleCount,1+(n-1)*surfaces.sampleRate/m.fps)
  assert.equal(check.glb.checks,n*rig.joints.length)
  assert.equal(check.bvh.checks,check.glb.checks)
  assert.equal(video.movieFrames,n)
  assert.ok(video.cameraAngles.length>=3&&video.inspectedFrames.length>=7&&video.decodedSamples.length>=12)
  assert.ok(video.inspectedFrames.concat(video.decodedSamples).every(i=>Number.isInteger(i)&&i>=0&&i<n))
  aggregate.frames+=n
  aggregate.durationSeconds+=m.duration
  aggregate.looping+=Number(m.loop)
  aggregate.glbErrors+=check.numErrors
  aggregate.glbWarnings+=check.numWarnings
  aggregate.globalChecksPerFormat+=check.glb.checks
  aggregate.maxGlbMicrometers=Math.max(aggregate.maxGlbMicrometers,check.glb.maxM*1e6)
  aggregate.maxBvhMicrometers=Math.max(aggregate.maxBvhMicrometers,check.bvh.maxM*1e6)
  aggregate.maxRotationDegrees=Math.max(aggregate.maxRotationDegrees,check.bvh.maxDegrees,check.glb.maxDegrees)
  aggregate.crossingSamples+=a.crossingSamples
  aggregate.testedSurfacePoses+=a.sampleCount
  aggregate.sampledImages+=video.cameraAngles.length*video.inspectedFrames.length
  aggregate.decodedImages+=video.decodedSamples.length
  aggregate.recordedFrames+=video.movieFrames
  aggregate.maxRootJerk=Math.max(aggregate.maxRootJerk,report.joints[0].jerk.value)
  aggregate.maxRootAcceleration=Math.max(aggregate.maxRootAcceleration,report.joints[0].acceleration.value)
  for(const ext of ['json','glb','bvh']){
    const path='public/motions/'+id+'.'+ext
    aggregate.motionBytes+=statSync(path).size
    register(path)
  }
  register('public/reports/'+id+'.json')
  register('public/thumbnails/'+id+'.webp')
  for(const ext of ['.jpg','.mp4','-sequence.jpg']) register(validation+id+ext)

  // Compact embedded traces keep the review page usable via file://.
  const speed=joints.map(name=>{
    const k=rig.id(name)
    return clip.frames.map((f,i)=>i?+(dist(f.positions[k],clip.frames[i-1].positions[k])*60).toFixed(4):null)
  })
  const weight=report.balance.trace.map(t=>'verticalForceBW' in t?+t.verticalForceBW.toFixed(4):null)
  const com=report.balance.trace.map(t=>+t.centerM[1].toFixed(4))
  const contact=clip.frames.map(f=>f.contacts.map(c=>c[0]).join(''))
  return {m,s,check,a,video,speed,weight,com,contact,peaks:[report.maxima.speed,report.maxima.acceleration,report.maxima.jerk]}
})

for(const file of ['public/character/athlete.glb','public/character/skeleton.json','public/motions/index.json',
  'public/reports/index.json','public/reports/summary.csv',...['capture','surfaces','interop','viewer'].map(n=>validation+n+'.json')])register(file)
save(validation+'summary.json',aggregate)
save(validation+'sha256.json',hashes)
const template=readFileSync('tools/review.html','utf8')
const data=JSON.stringify({aggregate,joints,clips:pageData}).replaceAll('<','\\u003c')
assert.ok(template.includes('__PIVOT_DATA__'))
writeFileSync('docs/review.html',template.replace('__PIVOT_DATA__',()=>data))
const fmt=(x:number,n=2)=>x.toFixed(n)
const fileLinks=(id:string)=>['glb','bvh','json'].map(ext=>'['+ext.toUpperCase()+'](../public/motions/'+id+'.'+ext+')').join(' · ')
const md=[
  '# Motion index','',
  'All '+meta.length+' clips use 60 Hz and the same 61 joints. Each name opens the numerical report. The [review page](review.html) combines video, synchronized joint plots, phase markers and frame sheets. The [CSV](../public/reports/summary.csv) and [JSON](../public/reports/index.json) provide unrounded or higher-precision values.','',
  '## Files and peak motion','',
  'Speed, acceleration and jerk are peak magnitudes over world-space joint centers. Step is the largest local rotation between consecutive frames.','',
  '| Motion | Frames | Seconds | m/s | m/s² | m/s³ | Step ° | Motion files | Renders |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |',
  ...rows.map(s=>'| ['+s.name+'](../public/reports/'+s.id+'.json) | '+s.frameCount+' | '+fmt(s.duration,3)+' | '+fmt(s.maxSpeedMps)+' | '+fmt(s.maxAccelerationMps2)+' | '+fmt(s.maxJerkMps3,1)+' | '+fmt(s.maxAngularStepDeg)+' | '+fileLinks(s.id)+' | [MP4](validation/'+s.id+'.mp4) · [Views](validation/'+s.id+'.jpg) · [Sequence](validation/'+s.id+'-sequence.jpg) |'),
  '','## Contact and balance','',
  'Slide measures a one-frame planted displacement. Drift spans a contact run at the ball of the foot. The two in-between columns use quarter-frame playback samples. RMS refers to the remaining ground moment divided by body weight. Crossing counts cover both saved and intermediate samples. See [methods and limits](REPORT.md).','',
  '| Motion | Slide mm | Drift mm | Floor mm | In-between floor mm | In-between drift mm | Force range BW | RMS mm | Limit violations | Discontinuous frames | Capsule frames | Surface crossings¹ |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...pageData.map(({s,a})=>'| '+[s.name,fmt(s.maxSlideMM,4),fmt(s.maxDriftMM,5),fmt(s.maxPenetrationMM,5),fmt(s.maxBetweenFramePenetrationMM,4),fmt(s.maxBetweenFrameDriftMM,4),fmt(s.minForceBW)+'–'+fmt(s.maxForceBW),fmt(s.rmsResidualMM,3),s.limitViolations,s.discontinuityFrames,s.collisionFrames,a.crossingSamples+' / '+a.sampleCount].join(' | ')+' |'),
  '','¹ Number of sampled poses with a proper triangle crossing in the [tested regions](validation/surfaces.json).','',
  '## Independent import tests','',
  'For each format, every joint position and local orientation was checked in Three.js against the saved JSON. See the [native loader results](validation/interop.json), [recording manifest](validation/capture.json), [browser checks](validation/viewer.json) and [SHA-256 inventory](validation/sha256.json).',''
]
writeFileSync('docs/NUMBERS.md',md.join('\n'))
console.log(aggregate)
