# Pivot game animations

Choose one delivery format. No character model, textures or materials are included in the game pack.

| File | Use |
| --- | --- |
| `Pivot.tres` | One Godot 4 AnimationLibrary containing the whole collection. Contains animation tracks only. |
| `Godot/<id>.tres` | A single action in its own AnimationLibrary. Same as **Export → Godot library**. |
| `Motion/<id>.motion.glb` | Joint hierarchy, bind transforms and one animation. Same as **Export → Motion only**. Importable back into Pivot. |
| `skeleton.json` | Source joint names, rest offsets, parents and joint indices. |
| `index.json` | IDs, names, frame counts, action markers, headings, library looping defaults and filenames. |

## Godot 4 with a matching rig

1. Copy **only** the library you need into your project, e.g. `res://Pivot.tres`.
2. Use an existing character with the Pivot rest pose and joint names. The AnimationPlayer root should have a child named `Skeleton3D`. Each track points to `Skeleton3D:<bone>` relative to the player's root. For a deeper hierarchy, adapt that prefix in the text resource, e.g. `Armature/Skeleton3D:`.
3. Load the library into the AnimationPlayer using **Manage Animations** or this example on the character root.

```gdscript
extends Node3D

@onready var player: AnimationPlayer = $AnimationPlayer

func _ready() -> void:
    player.add_animation_library(&"pivot", preload("res://Pivot.tres"))
    player.play(&"pivot/inward-crescent-left")
```

Use the same animation ID with the per-clip library. Add the library once. In the native libraries only the standing idle and athletic guard loop automatically. Use `ready` between actions or cross-fade into another state. The per-action files and combined file duplicate the same keys, so there is no need to ship both. TRES is an engine export. Use GLB, BVH or JSON for editing in Pivot.

## Different rigs and game engines

Use the motion GLB to retain the source rest skeleton for retargeting. In Godot, select the GLB, choose **Import As → Animation Library**, set animation FPS to 60 and reimport. Use compatible BoneMaps and aligned rest poses for different skeletons. Check limb proportions, forearm twist, hips translation and facing. Matching names alone may leave the arms misaligned. Some importers discard skins with no mesh. In that case import Pivot's **Character + motion** GLB as an animation library or use BVH in your retargeting tool.

- [Godot animation library import](https://docs.godotengine.org/en/4.4/tutorials/assets_pipeline/importing_3d_scenes/import_configuration.html#using-animation-libraries)
- [Godot 3D skeleton retargeting](https://docs.godotengine.org/en/4.4/tutorials/assets_pipeline/retargeting_3d_skeletons.html)

## Playback details

The source uses metres, Y up, +Z facing, +X anatomical left, and 60 samples per second. Timestamps start at 0 and the last key is at (frameCount − 1) / 60. Each clip carries one Hips position track and 61 local quaternion tracks. Hips position replaces its rest translation. Retain the hip travel for balance and stepping. These animations do not move the gameplay character node. Take account of facing changes when blending directional variants.

From the source checkout, `npm run game` rebuilds this folder from the saved per-frame files. No rendering or motion generation is needed.
