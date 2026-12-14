import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {mesh,rig,save} from './assets'
import {soleSampler} from '../src/validation/geometry'
import {evaluate} from '../src/validation/evaluate'
import {decodeFile} from '../src/io/motion'
import type {ClipInfo} from '../src/core/rig'

const sole=soleSampler(mesh,rig)
const clips:ClipInfo[]=JSON.parse(readFileSync('public/motions/index.json','utf8'))
const target='public/reports'
mkdirSync(target,{recursive:true})
const rows=clips.map(({id})=>{
  const path='public/motions/'+id+'.json'
  const result=evaluate(decodeFile(readFileSync(path),path,rig.skeleton),sole)
  save(target+'/'+id+'.json',result)
  const s=result.summary
  const problems=result.limits.filter(l=>l.violations).map(l=>[l.joint,l.metric,+l.min.toFixed(1),+l.max.toFixed(1)])
  console.log(id.padEnd(26),'slide mm',s.maxSlideMM.toFixed(4),'peak °/f',s.maxAngularStepDeg.toFixed(2),
    'change',s.maxStepChangeDeg.toFixed(2),'discontinuities',s.discontinuityFrames,'intersections',s.collisionFrames,'limits',problems)
  return s
})
save(target+'/index.json',rows)
writeFileSync(target+'/summary.csv',[Object.keys(rows[0]).join(','),
  ...rows.map(row=>Object.values(row).map(x=>typeof x==='number'?+x.toFixed(9):typeof x==='string'?JSON.stringify(x):'').join(','))].join('\n')+'\n')
