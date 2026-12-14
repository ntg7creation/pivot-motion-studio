import {strict as assert} from 'node:assert'
import {pathToFileURL} from 'node:url'
import {readFileSync,mkdirSync} from 'node:fs'
import {browser} from './browser'
import {save} from './assets'
import type {ClipInfo} from '../src/core/rig'

mkdirSync('.work',{recursive:true})
const b=await browser()
const issues:string[]=[]
try{
 const p=await b.newPage({viewport:{width:1440,height:1000},acceptDownloads:true})
 const index:ClipInfo[]=JSON.parse(readFileSync('public/motions/index.json','utf8'))
 p.setDefaultTimeout(12000)
 p.on('pageerror',err=>issues.push(err.message))
 p.on('request',r=>{if(/^https?:/.test(r.url()))issues.push('Page tried to load '+r.url())})
 p.on('console',m=>{if(m.type()==='error')issues.push(m.text())})
 await p.goto(pathToFileURL('docs/review.html').href)
 const $=(id:string)=>p.locator('#'+id)
 const click=(id:string)=>$(id).click()
 const ready=async(clip:ClipInfo)=>{
   await p.waitForFunction(({name,frame})=>{
     const video=document.querySelector('video')!
     return document.querySelector('#name')?.textContent===name&&video.readyState>=2&&!video.seeking&&
       Math.abs(video.currentTime*60-frame)<.3
   },{name:clip.name,frame:clip.highlight})
   const info=await p.evaluate(async()=>{
     await Promise.all([...document.images].map(img=>img.decode()))
     const video=document.querySelector('video')!
     return {width:video.videoWidth,height:video.videoHeight,duration:video.duration}
   })
   assert.equal(info.width,info.height)
   assert.ok(info.width>=360)
   assert.ok(Math.abs(info.duration*60-clip.frameCount)<.1,clip.id+' recording length')
 }
 const flow=index.find(c=>c.id==='shadow-flow')!
 await ready(flow)
 assert.equal(await p.locator('#clip option').count(),index.length)
 await p.screenshot({path:'docs/review.png',fullPage:true})
 await click('back')
 assert.equal(await $('scrub').inputValue(),String(flow.highlight-1))
 await click('forward')
 assert.equal(await $('scrub').inputValue(),String(flow.highlight))
 await $('joint').selectOption('4')
 await $('rate').selectOption('.5')
 await click('play')
 await p.waitForFunction(()=>document.querySelector('video')!.currentTime*60>397)
 await click('play')
 assert.equal(await p.locator('video').evaluate(v=>(v as HTMLVideoElement).playbackRate),.5)
 await p.locator('#phases button').first().click()
 assert.equal(await $('scrub').inputValue(),String(flow.markers[0].frame))
 const data=JSON.parse(readFileSync('public/reports/shadow-flow.json','utf8'))
 for(const [i,k] of ['speed','acceleration','jerk'].entries()){
   await p.locator('#peaks button').nth(i).click()
   const f=data.maxima[k].frame
   assert.equal(await $('scrub').inputValue(),String(f))
   await p.waitForFunction(f=>Math.abs(document.querySelector('video')!.currentTime*60-f)<.3,f)
 }
 const box=(await $('plot').boundingBox())!
 await p.mouse.click(box.x+25+(box.width-31)*.5,box.y+20)
 assert.ok(Math.abs(+await $('scrub').inputValue()-flow.frameCount/2)<2)
 await p.locator('summary').click()
 await click('prev');await click('next')
 for(const clip of index){
   await $('clip').selectOption(clip.id)
   await ready(clip)
   assert.equal(await $('checks').getAttribute('data-issues'),'false')
   const links=await p.locator('#files a').evaluateAll(el=>el.map(a=>a.getAttribute('href')))
   assert.ok(links.length===5&&links.every(url=>url?.includes('/'+clip.id+'.')))
 }
 await p.setViewportSize({width:375,height:800})
 await $('clip').selectOption(flow.id)
 await ready(flow)
 for(const w of [320,375,540,810,970,1170]){
   await p.setViewportSize({width:w,height:854})
   const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
   assert.ok(overflow<=1,'horizontal scroll at '+w+'px '+overflow)
   if(w===375)await p.screenshot({path:'.work/review-mobile.png',fullPage:true})
 }
 assert.deepEqual(issues,[])
 save('docs/validation/review.json',{recordings:index.length,checks:['offline media loading','all frame counts and dimensions','film strips','phase and derivative markers','frame navigation','speed control','interactive graph','five links per motion','responsive width'],issues})
 console.log('Offline review passed for '+index.length+' recordings')
}finally{await b.close()}
