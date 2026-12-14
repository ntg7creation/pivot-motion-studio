# Motion notes and integration guide

[Play the complete routine](validation/shadow-flow.mp4) · [Inspect the motion files](../public/motions/) · [Skeleton and coordinate system](SKELETON.md) · [Open the offline studio](../release/Pivot.html)

Pivot contains **66 clips at 60 frames per second**, with 7,072 stored samples and 116.77 seconds of clip time. This total counts all directions and recovery excerpts. The actor performs alone. All animation channels come from the TypeScript generator.

## Choosing a clip

The library has 50 primary takes, four rotated versions and twelve recoveries. The primary takes are two stances, 41 single actions, two turning steps, three combinations and two transitions. Each name below opens the recorded preview. **Pose** is the zero-based inspection frame. For the twelve actions with a separate recovery it is also the splice point for the corresponding recovery.

| Preview | Start → end | Seconds | Samples | Pose | Files |
| --- | --- | ---: | ---: | ---: | --- |
| [Standing idle](validation/idle.mp4) | Idle → Idle | 4.300 | 259 | 70 | [GLB](../public/motions/idle.glb) · [BVH](../public/motions/idle.bvh) · [JSON](../public/motions/idle.json) |
| [Athletic guard](validation/ready.mp4) | Guard → Guard | 2.367 | 143 | 34 | [GLB](../public/motions/ready.glb) · [BVH](../public/motions/ready.bvh) · [JSON](../public/motions/ready.json) |
| [Left straight](validation/straight-left.mp4) | Guard → Guard | 1.100 | 67 | 31 | [GLB](../public/motions/straight-left.glb) · [BVH](../public/motions/straight-left.bvh) · [JSON](../public/motions/straight-left.json) |
| [Right straight](validation/straight-right.mp4) | Guard → Guard | 1.200 | 73 | 33 | [GLB](../public/motions/straight-right.glb) · [BVH](../public/motions/straight-right.bvh) · [JSON](../public/motions/straight-right.json) |
| [Left hook](validation/hook-left.mp4) | Guard → Guard | 1.267 | 77 | 35 | [GLB](../public/motions/hook-left.glb) · [BVH](../public/motions/hook-left.bvh) · [JSON](../public/motions/hook-left.json) |
| [Right hook](validation/hook-right.mp4) | Guard → Guard | 1.367 | 83 | 38 | [GLB](../public/motions/hook-right.glb) · [BVH](../public/motions/hook-right.bvh) · [JSON](../public/motions/hook-right.json) |
| [Left uppercut](validation/uppercut-left.mp4) | Guard → Guard | 1.333 | 81 | 37 | [GLB](../public/motions/uppercut-left.glb) · [BVH](../public/motions/uppercut-left.bvh) · [JSON](../public/motions/uppercut-left.json) |
| [Right uppercut](validation/uppercut-right.mp4) | Guard → Guard | 1.433 | 87 | 40 | [GLB](../public/motions/uppercut-right.glb) · [BVH](../public/motions/uppercut-right.bvh) · [JSON](../public/motions/uppercut-right.json) |
| [Left front kick](validation/front-kick-left.mp4) | Guard → Guard | 1.833 | 111 | 55 | [GLB](../public/motions/front-kick-left.glb) · [BVH](../public/motions/front-kick-left.bvh) · [JSON](../public/motions/front-kick-left.json) |
| [Right front kick](validation/front-kick-right.mp4) | Guard → Guard | 1.933 | 117 | 58 | [GLB](../public/motions/front-kick-right.glb) · [BVH](../public/motions/front-kick-right.bvh) · [JSON](../public/motions/front-kick-right.json) |
| [Left side kick](validation/side-kick-left.mp4) | Guard → Guard | 2.217 | 134 | 71 | [GLB](../public/motions/side-kick-left.glb) · [BVH](../public/motions/side-kick-left.bvh) · [JSON](../public/motions/side-kick-left.json) |
| [Right side kick](validation/side-kick-right.mp4) | Guard → Guard | 2.450 | 148 | 79 | [GLB](../public/motions/side-kick-right.glb) · [BVH](../public/motions/side-kick-right.bvh) · [JSON](../public/motions/side-kick-right.json) |
| [Left roundhouse](validation/roundhouse-left.mp4) | Guard → Guard | 2.067 | 125 | 64 | [GLB](../public/motions/roundhouse-left.glb) · [BVH](../public/motions/roundhouse-left.bvh) · [JSON](../public/motions/roundhouse-left.json) |
| [Right roundhouse](validation/roundhouse-right.mp4) | Guard → Guard | 2.167 | 131 | 67 | [GLB](../public/motions/roundhouse-right.glb) · [BVH](../public/motions/roundhouse-right.bvh) · [JSON](../public/motions/roundhouse-right.json) |
| [Left inward crescent](validation/inward-crescent-left.mp4) | Guard → Guard | 2.133 | 129 | 66 | [GLB](../public/motions/inward-crescent-left.glb) · [BVH](../public/motions/inward-crescent-left.bvh) · [JSON](../public/motions/inward-crescent-left.json) |
| [Right inward crescent](validation/inward-crescent-right.mp4) | Guard → Guard | 2.250 | 136 | 70 | [GLB](../public/motions/inward-crescent-right.glb) · [BVH](../public/motions/inward-crescent-right.bvh) · [JSON](../public/motions/inward-crescent-right.json) |
| [Left outward crescent](validation/outward-crescent-left.mp4) | Guard → Guard | 2.217 | 134 | 69 | [GLB](../public/motions/outward-crescent-left.glb) · [BVH](../public/motions/outward-crescent-left.bvh) · [JSON](../public/motions/outward-crescent-left.json) |
| [Right outward crescent](validation/outward-crescent-right.mp4) | Guard → Guard | 2.333 | 141 | 73 | [GLB](../public/motions/outward-crescent-right.glb) · [BVH](../public/motions/outward-crescent-right.bvh) · [JSON](../public/motions/outward-crescent-right.json) |
| [Left axe kick](validation/axe-kick-left.mp4) | Guard → Guard | 2.217 | 134 | 68 | [GLB](../public/motions/axe-kick-left.glb) · [BVH](../public/motions/axe-kick-left.bvh) · [JSON](../public/motions/axe-kick-left.json) |
| [Right axe kick](validation/axe-kick-right.mp4) | Guard → Guard | 2.333 | 141 | 71 | [GLB](../public/motions/axe-kick-right.glb) · [BVH](../public/motions/axe-kick-right.bvh) · [JSON](../public/motions/axe-kick-right.json) |
| [Left hook kick](validation/hook-kick-left.mp4) | Guard → Guard | 2.367 | 143 | 78 | [GLB](../public/motions/hook-kick-left.glb) · [BVH](../public/motions/hook-kick-left.bvh) · [JSON](../public/motions/hook-kick-left.json) |
| [Right hook kick](validation/hook-kick-right.mp4) | Guard → Guard | 2.483 | 150 | 82 | [GLB](../public/motions/hook-kick-right.glb) · [BVH](../public/motions/hook-kick-right.bvh) · [JSON](../public/motions/hook-kick-right.json) |
| [Left knee](validation/knee-left.mp4) | Guard → Guard | 1.667 | 101 | 47 | [GLB](../public/motions/knee-left.glb) · [BVH](../public/motions/knee-left.bvh) · [JSON](../public/motions/knee-left.json) |
| [Right knee](validation/knee-right.mp4) | Guard → Guard | 1.783 | 108 | 51 | [GLB](../public/motions/knee-right.glb) · [BVH](../public/motions/knee-right.bvh) · [JSON](../public/motions/knee-right.json) |
| [Left shin check](validation/shin-check-left.mp4) | Guard → Guard | 1.667 | 101 | 48 | [GLB](../public/motions/shin-check-left.glb) · [BVH](../public/motions/shin-check-left.bvh) · [JSON](../public/motions/shin-check-left.json) |
| [Right shin check](validation/shin-check-right.mp4) | Guard → Guard | 1.783 | 108 | 51 | [GLB](../public/motions/shin-check-right.glb) · [BVH](../public/motions/shin-check-right.bvh) · [JSON](../public/motions/shin-check-right.json) |
| [Left horizontal elbow](validation/horizontal-elbow-left.mp4) | Guard → Guard | 1.350 | 82 | 39 | [GLB](../public/motions/horizontal-elbow-left.glb) · [BVH](../public/motions/horizontal-elbow-left.bvh) · [JSON](../public/motions/horizontal-elbow-left.json) |
| [Right horizontal elbow](validation/horizontal-elbow-right.mp4) | Guard → Guard | 1.417 | 86 | 41 | [GLB](../public/motions/horizontal-elbow-right.glb) · [BVH](../public/motions/horizontal-elbow-right.bvh) · [JSON](../public/motions/horizontal-elbow-right.json) |
| [Left backfist](validation/backfist-left.mp4) | Guard → Guard | 1.150 | 70 | 31 | [GLB](../public/motions/backfist-left.glb) · [BVH](../public/motions/backfist-left.bvh) · [JSON](../public/motions/backfist-left.json) |
| [Right backfist](validation/backfist-right.mp4) | Guard → Guard | 1.217 | 74 | 33 | [GLB](../public/motions/backfist-right.glb) · [BVH](../public/motions/backfist-right.bvh) · [JSON](../public/motions/backfist-right.json) |
| [Left rising block](validation/rising-block-left.mp4) | Guard → Guard | 1.300 | 79 | 37 | [GLB](../public/motions/rising-block-left.glb) · [BVH](../public/motions/rising-block-left.bvh) · [JSON](../public/motions/rising-block-left.json) |
| [Right rising block](validation/rising-block-right.mp4) | Guard → Guard | 1.367 | 83 | 39 | [GLB](../public/motions/rising-block-right.glb) · [BVH](../public/motions/rising-block-right.bvh) · [JSON](../public/motions/rising-block-right.json) |
| [Left low block](validation/low-block-left.mp4) | Guard → Guard | 1.400 | 85 | 43 | [GLB](../public/motions/low-block-left.glb) · [BVH](../public/motions/low-block-left.bvh) · [JSON](../public/motions/low-block-left.json) |
| [Right low block](validation/low-block-right.mp4) | Guard → Guard | 1.600 | 97 | 49 | [GLB](../public/motions/low-block-right.glb) · [BVH](../public/motions/low-block-right.bvh) · [JSON](../public/motions/low-block-right.json) |
| [Left parry](validation/parry-left.mp4) | Guard → Guard | 1.000 | 61 | 25 | [GLB](../public/motions/parry-left.glb) · [BVH](../public/motions/parry-left.bvh) · [JSON](../public/motions/parry-left.json) |
| [Right parry](validation/parry-right.mp4) | Guard → Guard | 1.067 | 65 | 27 | [GLB](../public/motions/parry-right.glb) · [BVH](../public/motions/parry-right.bvh) · [JSON](../public/motions/parry-right.json) |
| [Left slip](validation/slip-left.mp4) | Guard → Guard | 0.917 | 56 | 23 | [GLB](../public/motions/slip-left.glb) · [BVH](../public/motions/slip-left.bvh) · [JSON](../public/motions/slip-left.json) |
| [Right slip](validation/slip-right.mp4) | Guard → Guard | 0.983 | 60 | 24 | [GLB](../public/motions/slip-right.glb) · [BVH](../public/motions/slip-right.bvh) · [JSON](../public/motions/slip-right.json) |
| [Left roll](validation/roll-left.mp4) | Guard → Guard | 1.350 | 82 | 38 | [GLB](../public/motions/roll-left.glb) · [BVH](../public/motions/roll-left.bvh) · [JSON](../public/motions/roll-left.json) |
| [Right roll](validation/roll-right.mp4) | Guard → Guard | 1.417 | 86 | 40 | [GLB](../public/motions/roll-right.glb) · [BVH](../public/motions/roll-right.bvh) · [JSON](../public/motions/roll-right.json) |
| [Left sidestep](validation/sidestep-left.mp4) | Guard → Guard | 1.867 | 113 | 55 | [GLB](../public/motions/sidestep-left.glb) · [BVH](../public/motions/sidestep-left.bvh) · [JSON](../public/motions/sidestep-left.json) |
| [Right sidestep](validation/sidestep-right.mp4) | Guard → Guard | 1.933 | 117 | 56 | [GLB](../public/motions/sidestep-right.glb) · [BVH](../public/motions/sidestep-right.bvh) · [JSON](../public/motions/sidestep-right.json) |
| [Pull back](validation/pull-back.mp4) | Guard → Guard | 1.050 | 64 | 28 | [GLB](../public/motions/pull-back.glb) · [BVH](../public/motions/pull-back.bvh) · [JSON](../public/motions/pull-back.json) |
| [Step left · Right straight](validation/turn-left-cross.mp4) | Guard → Guard | 4.317 | 260 | 123 | [GLB](../public/motions/turn-left-cross.glb) · [BVH](../public/motions/turn-left-cross.bvh) · [JSON](../public/motions/turn-left-cross.json) |
| [Step right · Left front kick](validation/turn-right-kick.mp4) | Guard → Guard | 4.817 | 290 | 141 | [GLB](../public/motions/turn-right-kick.glb) · [BVH](../public/motions/turn-right-kick.bvh) · [JSON](../public/motions/turn-right-kick.json) |
| [Shadowboxing flow](validation/shadow-flow.mp4) | Idle → Idle | 6.967 | 419 | 253 | [GLB](../public/motions/shadow-flow.glb) · [BVH](../public/motions/shadow-flow.bvh) · [JSON](../public/motions/shadow-flow.json) |
| [Jab · Cross · Hook](validation/one-two-hook.mp4) | Guard → Guard | 2.200 | 133 | 91 | [GLB](../public/motions/one-two-hook.glb) · [BVH](../public/motions/one-two-hook.bvh) · [JSON](../public/motions/one-two-hook.json) |
| [Uppercut · Hook · Roundhouse](validation/rising-turn.mp4) | Guard → Guard | 3.467 | 209 | 146 | [GLB](../public/motions/rising-turn.glb) · [BVH](../public/motions/rising-turn.bvh) · [JSON](../public/motions/rising-turn.json) |
| [Right straight · +35°](validation/straight-right-p35.mp4) | Guard +35° → Guard +35° | 1.200 | 73 | 33 | [GLB](../public/motions/straight-right-p35.glb) · [BVH](../public/motions/straight-right-p35.bvh) · [JSON](../public/motions/straight-right-p35.json) |
| [Left hook · -45°](validation/hook-left-m45.mp4) | Guard -45° → Guard -45° | 1.267 | 77 | 35 | [GLB](../public/motions/hook-left-m45.glb) · [BVH](../public/motions/hook-left-m45.bvh) · [JSON](../public/motions/hook-left-m45.json) |
| [Left front kick · +45°](validation/front-kick-left-p45.mp4) | Guard +45° → Guard +45° | 1.833 | 111 | 55 | [GLB](../public/motions/front-kick-left-p45.glb) · [BVH](../public/motions/front-kick-left-p45.bvh) · [JSON](../public/motions/front-kick-left-p45.json) |
| [Right roundhouse · -35°](validation/roundhouse-right-m35.mp4) | Guard -35° → Guard -35° | 2.167 | 131 | 67 | [GLB](../public/motions/roundhouse-right-m35.glb) · [BVH](../public/motions/roundhouse-right-m35.bvh) · [JSON](../public/motions/roundhouse-right-m35.json) |
| [Idle to guard](validation/enter.mp4) | Idle → Guard | 1.767 | 107 | 56 | [GLB](../public/motions/enter.glb) · [BVH](../public/motions/enter.bvh) · [JSON](../public/motions/enter.json) |
| [Guard to idle](validation/exit.mp4) | Guard → Idle | 1.883 | 114 | 70 | [GLB](../public/motions/exit.glb) · [BVH](../public/motions/exit.bvh) · [JSON](../public/motions/exit.json) |
| [Left straight recovery](validation/recover-straight-left.mp4) | Extension → Guard | 0.583 | 36 | 9 | [GLB](../public/motions/recover-straight-left.glb) · [BVH](../public/motions/recover-straight-left.bvh) · [JSON](../public/motions/recover-straight-left.json) |
| [Right straight recovery](validation/recover-straight-right.mp4) | Extension → Guard | 0.650 | 40 | 11 | [GLB](../public/motions/recover-straight-right.glb) · [BVH](../public/motions/recover-straight-right.bvh) · [JSON](../public/motions/recover-straight-right.json) |
| [Left hook recovery](validation/recover-hook-left.mp4) | Extension → Guard | 0.683 | 42 | 11 | [GLB](../public/motions/recover-hook-left.glb) · [BVH](../public/motions/recover-hook-left.bvh) · [JSON](../public/motions/recover-hook-left.json) |
| [Right hook recovery](validation/recover-hook-right.mp4) | Extension → Guard | 0.733 | 45 | 12 | [GLB](../public/motions/recover-hook-right.glb) · [BVH](../public/motions/recover-hook-right.bvh) · [JSON](../public/motions/recover-hook-right.json) |
| [Left uppercut recovery](validation/recover-uppercut-left.mp4) | Extension → Guard | 0.717 | 44 | 12 | [GLB](../public/motions/recover-uppercut-left.glb) · [BVH](../public/motions/recover-uppercut-left.bvh) · [JSON](../public/motions/recover-uppercut-left.json) |
| [Right uppercut recovery](validation/recover-uppercut-right.mp4) | Extension → Guard | 0.767 | 47 | 12 | [GLB](../public/motions/recover-uppercut-right.glb) · [BVH](../public/motions/recover-uppercut-right.bvh) · [JSON](../public/motions/recover-uppercut-right.json) |
| [Left front kick recovery](validation/recover-front-kick-left.mp4) | Extension → Guard | 0.917 | 56 | 15 | [GLB](../public/motions/recover-front-kick-left.glb) · [BVH](../public/motions/recover-front-kick-left.bvh) · [JSON](../public/motions/recover-front-kick-left.json) |
| [Right front kick recovery](validation/recover-front-kick-right.mp4) | Extension → Guard | 0.967 | 59 | 16 | [GLB](../public/motions/recover-front-kick-right.glb) · [BVH](../public/motions/recover-front-kick-right.bvh) · [JSON](../public/motions/recover-front-kick-right.json) |
| [Left side kick recovery](validation/recover-side-kick-left.mp4) | Extension → Guard | 1.033 | 63 | 17 | [GLB](../public/motions/recover-side-kick-left.glb) · [BVH](../public/motions/recover-side-kick-left.bvh) · [JSON](../public/motions/recover-side-kick-left.json) |
| [Right side kick recovery](validation/recover-side-kick-right.mp4) | Extension → Guard | 1.133 | 69 | 18 | [GLB](../public/motions/recover-side-kick-right.glb) · [BVH](../public/motions/recover-side-kick-right.bvh) · [JSON](../public/motions/recover-side-kick-right.json) |
| [Left roundhouse recovery](validation/recover-roundhouse-left.mp4) | Extension → Guard | 1.000 | 61 | 16 | [GLB](../public/motions/recover-roundhouse-left.glb) · [BVH](../public/motions/recover-roundhouse-left.bvh) · [JSON](../public/motions/recover-roundhouse-left.json) |
| [Right roundhouse recovery](validation/recover-roundhouse-right.mp4) | Extension → Guard | 1.050 | 64 | 17 | [GLB](../public/motions/recover-roundhouse-right.glb) · [BVH](../public/motions/recover-roundhouse-right.bvh) · [JSON](../public/motions/recover-roundhouse-right.json) |

The left foot leads in guard. Right-sided and left-sided actions use different preparation times, heel motion and trunk rotation. With a fixed heading, the root position and orientation are rotated together. Keep the same yaw for the entry state or let the game apply yaw to an unrotated take. The two footwork clips change heading by stepping and return to their starting guard.

### Transition examples

- For a basic state machine use `idle → enter → ready → straight-left → ready → exit → idle`. Use short blends out of the moving idle or guard phase. Set the action to play once even though the endpoints also support looping.
- For a branch from a right side kick, frames 0–79 of `side-kick-right` end at the first sample of `recover-side-kick-right`. Resume at recovery frame 1 if frame 79 has already been presented. The full kick already contains that return.
- For an uninterrupted sequence use `shadow-flow`. It starts at rest, steps into guard, plays one three-action phrase, settles and steps back to rest. Its 419 samples span 418 intervals. Omit the repeated terminal sample when concatenating cycles.
- Branching at an arbitrary instant requires blending in your engine. The free-running stance has changing velocity. An instant cut mid-swing can pop, even if both actions use the same bones.

## Single-action expansion

The 29 new actions use a common guard and include their own recovery. The [game export guide](GODOT.md) explains how to omit the character. The earlier six-action showcase has been shortened. Every combination has three actions at most.

| Movement references | New animated actions |
| --- | --- |
| [Taekwondo student manual, p. 11](https://www.npstkd.org/downloads/2016StudentManual.pdf#page=11) and [Taekwondo kick catalogue](https://www.nbtkda.com/kicks) | Inward and outward crescent, axe and hook kicks on both sides |
| [IFMA shadow Muay Thai rules](https://muaythai.sport/wp-content/uploads/2025/03/IFMA-Chok-Lom-Muaythai-v1.02.3_060325.pdf#page=6) | Knees, horizontal elbows and shin checks |
| [Karate syllabus](https://indiankaratefederation.com/syllabus/) | Backfists, rising blocks and low blocks |
| [England Boxing handbook](https://www.englandboxing.org/wp-content/uploads/2026/02/EB_Boxing-Coaching-Handbook-Part-1_09_02_26.pdf#page=85) | Parries, slips, rolls, sidesteps and a pull back |

These are references for movement categories. All timings, paths and rotations were authored in code. The [leg curves](../src/motion/leg-styles.ts) independently vary thigh direction, knee flexion and ankle angle. The [upper-body and evasion cues](../src/motion/solo.ts) use shoulder-relative wrist arcs, torso rotation and moving foot anchors. After the first render pass, a wider outward arc distinguished the backfist from the straight. The revised roll travels continuously through its lowest point. Shorter sidesteps use less upward bounce.

## How the movement was made

The [routine definitions](../src/motion/library.ts) specify time windows, intensity and overlap. Quintic curves ease stationary transitions. Accents use a rounded peak with matching curvature on both sides. Clamped cubic splines carry velocity through the kick phases. The timing of the hips, rib cage, shoulder, head and limbs is staggered. Damped secondary movement, eyes, blinking, breath and small posture changes continue through the longer takes.

[Arm and leg solvers](../src/solver/limbs.ts) use the actual bind lengths, a bend plane and the two-link law of cosines. Soft reach limits keep the joints away from straight-line singularities. Straights guide the knuckles while a separate elbow angle controls extension. Hooks and uppercuts follow different arcs. Forearm twist is distributed along the arm. Airborne legs use thigh orientation and scalar knee flexion to keep the knee bending in a stable plane.

The forefoot stays anchored through pivots. The ankle is recovered from the ball position and the rotated toe offset. A [whole-take pelvis pass](../src/motion/trajectory.ts) estimates mass distribution, shifts weight toward the supporting foot and smooths the path. The leg poses are solved again after pelvis changes. This is an approximate kinematic model. There is no runtime dynamics dependency.

![Three views of the step into the rear straight](validation/turn-left-cross.jpg)

### What changed during visual review

Early versions produced a sudden elbow turn when a wrist target passed near the shoulder. Blending the upper-arm orientation and keeping a separate hinge angle removed that flip. Straight punches were then adjusted to travel along a more direct path. The heel now releases before a large pivot. The side kicks gained preparation time so the transfer finishes before extension. Whole-take smoothing reduced sharp changes in pelvis speed during the entrance and turning steps. The longer combinations overlap actions to avoid repeated stops in guard.

All 66 takes were rendered from front, profile and rear three-quarter views at seven times each. A separate 60 fps playback recording for each clip provides another angle. Browse the [recordings and sheets](validation/) by clip ID. The player uses root translation and shortest-arc quaternion interpolation between samples.

## File checks and limits

All 198 full GLB, BVH and JSON files were decoded independently of generation. The glTF validator reported zero errors and zero warnings across the 66 character GLBs and 66 motion-only GLBs. [Independent Three.js playback](validation/interop.json) compared 431,392 joint poses per format against the JSON recordings using GLTFLoader, BVHLoader and AnimationMixer. The largest world-position disagreement was 0.00132 mm and the largest local orientation disagreement was under 0.00010°. These are agreement checks between files. Visual quality was judged separately from the rendered poses and sequences.

The rig uses a custom 61-joint A-pose with Mixamo-style names. There is no separate locomotion root. Use a scene parent for gameplay transforms and leave the pelvic motion intact. When retargeting, align source and target rest axes, map bones by function, preserve the target offsets and rescale hip travel for the target leg length. BVH stores meters but has no unit marker. Verify the imported scale against the 1.82 m body height before hair. Ignore optional eye and lid channels on characters without matching joints.

Godot 4.4.1 played all 66 actions on one shared Pivot skeleton from the combined TRES, individual TRES and individual motion GLBs. Five sample times for each clip in each format gave 60,390 joint positions with a maximum difference under 0.001 mm from JSON. Other engines may interpret bind axes, root motion or compression differently. A substantially different target rig can require foot-placement adjustments. Minor clipping is acceptable for this set. Collision response belongs to the game. The motions are deterministic and specific to this build and lead stance. For a broader set, the next useful step would be to author timing and step spacing for different builds and an opposite lead.

[Static character inputs and usage rights](../source/README.md) · [Project instructions](../README.md)
