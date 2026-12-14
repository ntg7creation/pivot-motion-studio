import { Stage } from '../src/view/stage'
import { Rig } from '../src/core/rig'
import { sample } from '../src/motion/pose'
import type { Score } from '../src/motion/director'
const rig = new Rig(await (await fetch('/character/skeleton.json')).json())
const stage = new Stage(document.querySelector('canvas')!, rig, 0)
await stage.load('/character/athlete.glb')
stage.render()
const show = (score: Score) => stage.pose(sample(rig, score))
Object.assign(window, { stage, ready: true, show })
