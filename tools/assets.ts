import { readFileSync, writeFileSync } from 'node:fs'
import { Rig } from '../src/core/rig'

export const rig = new Rig(JSON.parse(readFileSync('public/character/skeleton.json', 'utf8')))
export const mesh = new Uint8Array(readFileSync('public/character/athlete.glb'))
export const save = (file: string, data: unknown) =>
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
