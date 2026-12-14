# Skeleton and motion format

The rig identifier is `pivot-hm08-v1`. The [bind GLB](../public/character/athlete.glb) contains one skin and eight skinned meshes. The [joint table](../public/character/skeleton.json) contains the hierarchy and full-precision rest data. Every exported motion repeats the information needed by its own format.

## Frames of reference

- Positions use meters in a right-handed coordinate system. The ground is Y = 0. +Y points up, +Z is the initial facing direction and +X points to the character's anatomical left. A front camera looks toward −Z. Positive yaw turns +Z toward +X.
- Quaternions are active rotations in **[x, y, z, w]** order. Local orientations are relative to the parent. The root orientation is relative to the world. No extra yaw or pose offset needs to be applied at playback.
- The rest mesh is an A-pose. The axes of all local frames coincide with the world axes at rest, so each bind quaternion is [0, 0, 0, 1]. Each child offset is its rest position minus its parent's rest position. The root offset is its absolute bind position. A motion's root translation **replaces** that offset.
- The floor contact at `ToeBase` is a hinge at the ball of the foot. The point is inside the foot, above the sole. An ankle height of zero would place the foot underground.
- Names follow a Mixamo-style convention with a capitalized side prefix. The rig has distinct forearm twist, eye and lid joints and different rest axes from many external characters. For retargeting, map anatomical names and align rest frames first. Fold a missing twist joint into its child by composing their local orientations and accounting for their changed offsets.

## Hierarchy

The numbers are zero-based JSON channel indices. The diagram follows the tree. The array order is parent-before-child and differs from a depth-first traversal.

```text
00 Hips
├─ 01 Spine
│  └─ 02 Spine1
│     └─ 03 Spine2
│        └─ 04 Chest
│           ├─ 05 Neck
│           │  └─ 06 Head
│           │     ├─ 55 LeftEye
│           │     ├─ 56 LeftUpperLid
│           │     ├─ 57 LeftLowerLid
│           │     ├─ 58 RightEye
│           │     ├─ 59 RightUpperLid
│           │     └─ 60 RightLowerLid
│           ├─ 07 LeftShoulder
│           │  └─ 08 LeftArm
│           │     └─ 09 LeftForeArm
│           │        └─ 10 LeftForeArmTwist
│           │           └─ 11 LeftHand
│           │              ├─ 12 LeftHandThumb1
│           │              │  └─ 13 LeftHandThumb2
│           │              │     └─ 14 LeftHandThumb3
│           │              ├─ 15 LeftHandIndex1
│           │              │  └─ 16 LeftHandIndex2
│           │              │     └─ 17 LeftHandIndex3
│           │              ├─ 18 LeftHandMiddle1
│           │              │  └─ 19 LeftHandMiddle2
│           │              │     └─ 20 LeftHandMiddle3
│           │              ├─ 21 LeftHandRing1
│           │              │  └─ 22 LeftHandRing2
│           │              │     └─ 23 LeftHandRing3
│           │              └─ 24 LeftHandPinky1
│           │                 └─ 25 LeftHandPinky2
│           │                    └─ 26 LeftHandPinky3
│           └─ 31 RightShoulder
│              └─ 32 RightArm
│                 └─ 33 RightForeArm
│                    └─ 34 RightForeArmTwist
│                       └─ 35 RightHand
│                          ├─ 36 RightHandThumb1
│                          │  └─ 37 RightHandThumb2
│                          │     └─ 38 RightHandThumb3
│                          ├─ 39 RightHandIndex1
│                          │  └─ 40 RightHandIndex2
│                          │     └─ 41 RightHandIndex3
│                          ├─ 42 RightHandMiddle1
│                          │  └─ 43 RightHandMiddle2
│                          │     └─ 44 RightHandMiddle3
│                          ├─ 45 RightHandRing1
│                          │  └─ 46 RightHandRing2
│                          │     └─ 47 RightHandRing3
│                          └─ 48 RightHandPinky1
│                             └─ 49 RightHandPinky2
│                                └─ 50 RightHandPinky3
├─ 27 LeftUpLeg
│  └─ 28 LeftLeg
│     └─ 29 LeftFoot
│        └─ 30 LeftToeBase
└─ 51 RightUpLeg
   └─ 52 RightLeg
      └─ 53 RightFoot
         └─ 54 RightToeBase
```

`Arm` pivots at the shoulder, `ForeArm` at the elbow, `Hand` at the wrist, `UpLeg` at the hip, `Leg` at the knee and `Foot` at the ankle. Finger numbers run from proximal to distal. Each eyeball and its two eyelids have independent orientations about the same orbital center, so three position channels coincide on each side. The mapping from the MakeHuman source names is in [character.py](../tools/character.py).

## JSON

[Example file](../public/motions/straight-left.json) · [Type definitions](../src/core/rig.ts) · [Writer and reader](../src/io/motion.ts)

| Field | Meaning |
| --- | --- |
| `format`, `quaternionOrder` | `pivot.motion/1`, `xyzw` |
| `id`, `name`, `category` | Stable library key, display title and group |
| `fps`, `frameCount`, `duration` | 60, number of samples and seconds from first to last sample |
| `loop`, `heading` | Recommended cycling and constant world yaw already baked into the root, in degrees. Dynamic turns are in the tracks. |
| `focus`, `highlight`, `markers` | Initial joint, zero-based inspection frame, and phase labels with frame indices |
| `jointNames` | 61 entries, shared by every array in the sample |
| `skeleton` | `id`, `unit`, `axes` and `joints`. Each joint includes `name`, `parent` (−1 for the root), `offset`, `restPosition` and `restRotation`. |
| `frames[i].time` | i / 60 seconds |
| `rootTranslation`, `rootRotation` within each frame | Absolute pelvis position and orientation. The orientation is also `localRotations[0]`. Apply it once. |
| `localRotations` | 61 × 4 quaternions. Neighboring signs are chosen on the same hemisphere. |
| `globalPositions` | 61 × 3 joint centers in world XYZ, including Hips |
| `contacts` | [left, right]. `flat` means a planted sole, `ball` a forefoot pivot and `air` a released foot. |

Channels are rounded to eight decimal places. Normalize the quaternions when loading. For joint j with parent p, forward kinematics uses `Q[j] = Q[p] * q[j]` and `P[j] = P[p] + rotate(Q[p], offset[j])`. Between samples interpolate the root linearly and the local orientations with shortest-arc SLERP, then recompute positions. Directly interpolating world positions can change bone lengths.

A frame range from 0 to 66 contains 67 samples and lasts 1.1 s. The final sample of a looping motion repeats its first pose. Use `(frameCount - 1) / fps` as the period. When joining clips at a common pose, emit that boundary sample once. A recovery starts at the matching single's `highlight` frame. Its motion includes the incoming follow-through of the source. Free-running stances have nonzero velocity at some splice points. Ease their phase rate toward a stop before joining a resting action when exact velocity matching matters.

### Read a position track with Python

```python
from pathlib import Path
import json

path = Path("public/motions/shadow-flow.json")
clip = json.loads(path.read_text(encoding="utf-8"))
j = clip["jointNames"].index("RightFoot")
track = [(f["time"], *f["globalPositions"][j]) for f in clip["frames"]]
print(len(track), track[clip["highlight"]])
```

## GLB

The character GLB for each motion contains the complete mesh, embedded textures, inverse bind matrices and exactly one animation. It has 62 tracks, one `Hips.translation` plus a rotation per joint. Sampling uses a shared float32 time accessor. The animation extras carry the Pivot metadata and contact states. Standard glTF players can ignore the extras. The bind-only asset contains no animation.

The **Motion only** GLB retains the 61 rest nodes, one skin with inverse bind matrices, the animation tracks and the Pivot metadata. It omits all visual assets. The skin deliberately has no mesh reference. Some importers ignore an unused skin, so use the separate Godot library export if you already have a matching skeleton in Godot.

**Godot library** writes a Godot 4 AnimationLibrary with the 62 tracks at 60 Hz. Its paths are relative to the AnimationPlayer root and use `Skeleton3D:Hips`, `Skeleton3D:Spine` and the other bone names in the hierarchy. It has no character, rest pose or dependency on an external scene. Different rigs need rest-pose alignment and retargeting.

```ts
import { AnimationMixer, LoopOnce } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const asset = await new GLTFLoader().loadAsync('/motions/shadow-flow.glb')
scene.add(asset.scene)
const mixer = new AnimationMixer(asset.scene)
const action = mixer.clipAction(asset.animations[0])
action.setLoop(LoopOnce, 1)
action.clampWhenFinished = true
action.play()
// In your render loop, advance with elapsed seconds.
mixer.update(deltaSeconds)
```

## BVH

The root has zero static offset and absolute XYZ translation channels. Other offsets are parent-local meters. Each joint has intrinsic Z, Y, X rotation channels in degrees, with equivalent Euler branches unwrapped toward the previous sample. Read the hierarchy to determine channel order. Terminal End Sites are display offsets, outside the 61 animated joints. The BVH carries the motion and skeleton, with no mesh, material, title, contact labels or phase metadata. Some DCC tools assume centimeters and need an explicit unit conversion.

The viewer reads Pivot's 60 Hz JSON, GLB and BVH profiles. It checks joint identity, hierarchy, sample times, rotation data and offsets. On BVH import it derives a title from the filename and approximates foot contact from the forefoot and ankle heights. Use the original GLB or JSON to retain exact contact and phase annotations. Arbitrary foreign characters need a separate retargeting step.
