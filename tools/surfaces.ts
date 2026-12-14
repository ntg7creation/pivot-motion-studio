import {mkdirSync,readFileSync} from 'node:fs'
import {mesh,rig,save} from './assets'
import {surfaces} from '../src/validation/surface'
import {decodeFile} from '../src/io/motion'
import type {ClipInfo} from '../src/core/rig'
import {Player} from '../src/playback/player'

const all:ClipInfo[]=JSON.parse(readFileSync('public/motions/index.json','utf8'))
const {pairs,vertices,triangles,handSubsets,test}=surfaces(mesh,rig)
const results=[]
const subdivisions=4
for(const meta of all.filter(c=>!process.env.CLIP||c.id.match(process.env.CLIP))){
  const path='public/motions/'+meta.id+'.json'
  const c=decodeFile(readFileSync(path),path,rig.skeleton)
  const crossings=[]
  const unique=new Set<string>()
  const player=new Player(c)
  const sampleCount=player.last*subdivisions+1
  for(let i=0;i<sampleCount;i++){
    const frame=i/subdivisions
    player.seek(frame)
    const hits=test(rig.fk(player.pose()))
    if(Object.keys(hits).length){
      crossings.push({frame,hits})
      Object.keys(hits).forEach(k=>unique.add(k))
    }
  }
  console.log(c.id.padEnd(27),crossings.length+'/'+sampleCount,'intersecting samples',...unique)
  results.push({id:c.id,frames:c.frameCount,sampleCount,crossingSamples:crossings.length,
    crossingFrames:crossings.filter(m=>Number.isInteger(m.frame)).length,crossings})
}
const output=process.env.REVIEW_DIR??'docs/validation'
mkdirSync(output,{recursive:true})
save(output+'/surfaces.json',{pairs,vertices,triangles,handSubsets,sampleRate:60*subdivisions,results})
if(results.some(r=>r.crossingSamples))process.exitCode=1
