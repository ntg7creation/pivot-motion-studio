import type { Clip } from '../core/rig'

/** Godot 4 text AnimationLibrary. The tracks belong to the animation player
 * and name its target skeleton relative to the player's root_node.
 * No bones, mesh, transforms for the scene, or materials are instantiated.
 */
export function encodeGodot(clips: Clip[], skeletonPath = 'Skeleton3D'): Uint8Array {
  if (!clips.length) throw Error('At least one animation is required')
  if (!/^[a-zA-Z0-9 _./-]+$/.test(skeletonPath)) throw Error('Invalid skeleton node path')
  const lines = [
    '[gd_resource type="AnimationLibrary" load_steps=' + (clips.length + 1) + ' format=3]',
    '',
  ]
  const names = new Set<string>()
  const entries: string[] = []
  const number = (v: number) => String(+v.toFixed(8))
  for (const [idx, clip] of clips.entries()) {
    const name =
      (clip.category === 'Imported' ? clip.name : clip.id)
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'motion'
    if (names.has(name)) throw Error('Duplicate animation ' + name)
    names.add(name)
    const sub = '"Animation_' + (idx + 1) + '"'
    entries.push('&"' + name + '": SubResource(' + sub + ')')
    // Only passive stances repeat by default. Action clips stop on the
    // last guard pose so the game's state machine can choose what follows.
    const loop = clip.loop && clip.category === 'Stances'
    lines.push(
      '[sub_resource type="Animation" id=' + sub + ']',
      'resource_name = "' + name + '"',
      'length = ' + number(clip.duration),
      'loop_mode = ' + Number(loop),
      'step = ' + number(1 / clip.fps),
    )
    const time = clip.frames.map((_, i) => number(i / clip.fps) + ', 1, ')
    for (let tr = 0; tr <= clip.skeleton.joints.length; tr++) {
      const joint = clip.skeleton.joints[Math.max(0, tr - 1)].name
      if (!/^[a-zA-Z0-9_]+$/.test(joint)) throw Error('Invalid bone name')
      const prefix = 'tracks/' + tr + '/'
      const values = clip.frames.map(
        (frame, i) => time[i] + (tr ? frame.rotations[tr - 1] : frame.root).map(number).join(', '),
      )
      lines.push(
        prefix + 'type = "' + (tr ? 'rotation_3d' : 'position_3d') + '"',
        prefix + 'imported = false',
        prefix + 'enabled = true',
        prefix + 'path = NodePath("' + skeletonPath + ':' + joint + '")',
        prefix + 'interp = 1',
        prefix + 'loop_wrap = ' + loop,
        prefix + 'keys = PackedFloat32Array(' + values.join(', ') + ')',
      )
    }
    lines.push('')
  }
  lines.push('[resource]', '_data = {', entries.join(',\n'), '}', '')
  return new TextEncoder().encode(lines.join('\n'))
}
