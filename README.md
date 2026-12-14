# Pivot Motion Studio

**66 original non-contact animations for a 61-joint humanoid.** Every motion ships as a skinned GLB, a BVH and a JSON file sampled at 60 Hz. All files can be played independently. No generator, sign-in or external asset server is needed to use a clip.

[Game export guide](docs/GODOT.md) · [Open the offline viewer](release/Pivot.html) · [Watch the continuous routine](docs/validation/shadow-flow.mp4) · [Browse motions](public/motions/) · [Rig and file formats](docs/SKELETON.md) · [Motion notes](docs/REPORT.md)

![Pivot playing the right roundhouse](docs/viewer.png)

## Start here

Open **release/Pivot.html** in a recent WebGL 2 browser such as Chrome or Edge. The offline file embeds the actor, motion library and exports. The first pose is paused for inspection. Pick **Shadowboxing flow** under Combinations to play the whole performance from standing. The offline file can be copied by itself.

## Export animations without a character

- Pick a clip and select **Export → Motion only (GLB)** for the skeleton and one motion without meshes, clothing, textures or materials. The viewer can import this file again.
- Choose **Export → Godot library (TRES)** for animation tracks only. Run `npm run game` to write the full library to `release/Pivot-Game/Pivot.tres`, along with each separate TRES and motion GLB. See the [Godot setup and retargeting guide](docs/GODOT.md).
- Browse 29 additional single actions including inward and outward crescents, axe and hook kicks, elbows, knees, backfists, blocks, checks, parries and evasions. Each returns to guard. All combinations are limited to three actions. The [motion list](docs/REPORT.md) links previews and movement references.

![Motion-only and Godot export options](docs/export.png)

For game integration, open [shadow-flow.glb](public/motions/shadow-flow.glb) in a glTF 2.0 importer to check scale and facing. Use [athlete.glb](public/character/athlete.glb) for a clean A-pose and import the animation tracks from the clips you want. All GLBs share one joint hierarchy and bone names, so a game only needs one instance of the character. [index.json](public/motions/index.json) lists clip IDs, durations, recommended loop flags, highlight frames and phase markers.

## Use the viewer

| Task | Controls |
| --- | --- |
| Select a clip | Click a thumbnail or press `/` to search. A new selection plays from the start. |
| Inspect timing | Space plays or pauses. Use ← or → for one frame, Home or End to jump, the frame box for an exact sample, or click the timeline and its phase labels. |
| Adjust playback | Select 0.1× through 2× speed. Press L to toggle looping. |
| Move the camera | Drag to orbit, scroll or pinch to zoom, right-drag to pan. Choose Front, Side, Back or Top, or press R for the fitted view. |
| Inspect the pose | Display toggles the mesh, skeleton, joints, trajectory, balance overlay and 0.25 m grid. With joints visible, click one or select it by name. XYZ values are in meters. |
| Reuse a take | Export offers two GLB options, Godot TRES, BVH and JSON. Import or drop a Pivot GLB, BVH or JSON to play it and save it in a different format. File processing stays local. |
| Simplify the view | F toggles focus mode. Press ? for shortcuts. On small screens use the library and display buttons. |

A URL ending in `?clip=hook-right` opens the saved inspection pose. Append `&play=1` to start at frame zero. Imported files stay in memory for the current session. The loader accepts the project's 60 Hz formats up to 64 MiB per file. The output files also work in other applications. The viewer expects its own bind skeleton when reading them back.

## Using the clips in a game

1. Keep a game-controlled parent transform above **Hips**. The origin is on the floor. The hip track carries pelvic height, weight transfer and the steps within a take. Zeroing this translation will spoil foot placement. Use a separate scene transform for travel through the game world.
2. Play `idle` → `enter` → `ready`. The single actions and both turn sequences start and finish in guard. Play `exit` to return to neutral. Use a short crossfade when leaving a moving stance. The combined `shadow-flow` already includes entrance, a three-action phrase and exit.
3. For a one-shot action, disable repeat in the engine. The complete action already recovers. To branch at extension, switch at the source's zero-based `highlight` to sample 0 of the matching `recover-…` clip, or sample 1 if the source pose was already displayed.
4. The four fixed-heading clips include their world yaw. Match the actor heading when blending into those clips. The two `turn-…` takes contain real steps into and out of a changed facing. See the [transition guide](docs/REPORT.md).
5. Retarget by anatomical chain using the [hierarchy](docs/SKELETON.md). Match rest axes and units before copying any rotation. For a new body, scale pelvis displacement to leg length, preserve the target's bone lengths and check foot placement in its own proportions. Keep hit detection and collision responses in the game.

The character GLB preserves the rig, mesh, textures, animation and phase metadata. BVH is compact and uses meter offsets with Euler channels. JSON gives direct access to the bind pose, parent indices, root translation, local quaternions, global joint positions and contacts. See [playback examples](docs/SKELETON.md) for Three.js and Python.

## Run from source

Use Node.js 22.12+ or 24 with npm. Node 24.11 was used for the release. From a fresh copy of the project, run

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Open the address Vite prints, normally [the local performance](http://127.0.0.1:5173/?clip=shadow-flow&play=1). In Windows PowerShell, `npm.cmd` works in place of `npm`.

| Command | Purpose |
| --- | --- |
| `npm run generate` | Bake the entire library and manifest to `public/motions`. Overwrites generated files of the same name. |
| `npm run build` · `npm run preview` | Type-check and bundle a static app under `dist`, then serve the built version. |
| `npm run game` | Generate the Godot AnimationLibrary, individual TRES files and motion-only GLBs from saved clips. |
| `npm run portable` | Rebuild the single offline HTML viewer from the local assets. |
| `npm run interop` | Read every GLB and BVH with independent Three.js loaders, compare to JSON and check each GLB with the glTF validator. |
| `npm run thumbs` | Rebuild the pose thumbnails after editing motion. |
| `npm run capture` | Render the 60 fps previews and multi-angle frame sheets. |
| `npm run smoke` · `npm run test:portable` | Exercise import, playback and export against the built site or the offline file. |

The browser-based commands use a local Chrome or Edge via Playwright. Set `CHROME_PATH` if automatic detection does not find the browser. The viewer never invokes the generator. The bind character is supplied ready to load. Its [optional rebuild](source/README.md) uses Python, NumPy and Pillow.

## Project map

- [Character](public/character/) and [source inputs](source/README.md) contain the static MakeHuman Community assets, custom clothing build and licensing records.
- [Core](src/core/) owns the coordinate math, skeleton and forward kinematics. [Motion](src/motion/) contains the routine definitions, timing curves and coordinated pose generation. [Solvers](src/solver/) handle limb constraints, support and smooth weight transfer.
- [Serialization](src/io/) reads and writes GLB, BVH and JSON, and writes Godot AnimationLibrary resources. [Playback](src/playback/) samples existing files. [View](src/view/) is the Three.js rendering layer.
- [Motion files](public/motions/) and [preview recordings](docs/validation/) use the same filename stems. [Source credits](public/licenses/README.md) include the static asset and third-party notices.

No downloaded animation, motion capture or Mixamo account was used. The actor is derived from CC0 MakeHuman Community assets. The motion is synthesized in TypeScript.
