# Character inputs

Pivot uses the MakeHuman Community **hm08** base mesh, the default joint definitions and associated skin weights. These are the components of one existing rigged character. The project builds a clothed adult athlete from those static components and a small set of shape targets. There is no motion asset in the build.

## Provenance

- The [pinned MakeHuman data tree](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data) supplies the body, default rig, weight map, shape targets, high-poly eyes and iris texture. The [upstream license, sections C and D](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.md#c-the-license-for-the-bundled-assets) assigns CC0 1.0 to bundled assets and distinguishes them from MakeHuman's application code. The upstream [license overview](LICENSE.md) and [CC0 text](LICENSE.ASSETS.md) are included. This project contains its own asset builder.
- The skin image, eyebrows and lashes come from the [MakeHuman system asset collection](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html). Their metadata files identify the CC0 release and credit Data Collection AB, Joel Palmius and Jonas Hauquier. See [skin](young_african_male.mhmat), [brows](eyebrow001.mhclo) and [lashes](eyelashes01.mhclo).
- [manifest.json](manifest.json) lists the upstream URL, archive path where applicable, and SHA-256 of every downloaded input. Files are flattened into this directory. Everything needed by the builder is here, with no sign-in or runtime asset service.

## Rebuilding the bind asset

The viewer and motion compiler use the finished [athlete.glb](../public/character/athlete.glb) and [skeleton.json](../public/character/skeleton.json). Rebuilding the character is optional. From the repository root, run the following in a Python environment with NumPy and Pillow.

```sh
python tools/character.py
npm run verify
npm run thumbs
```

The tested Python environment used Python 3.12, NumPy 2.3.5 and Pillow 13.0.0. Image compression can differ across builds. Regenerate the motions after changing the mesh because each GLB contains its own copy.

The [builder](../tools/character.py) combines six adult shape targets, rescales the body to 1.82 m before hair, reads joint locations from the morphed mesh, collapses the source weight groups to 61 nodes and normalizes four influences per vertex. It adjusts the forefoot weights for toe-off. The fitted jersey, trunks, tape and cropped hair are generated from the shaped surface. Their contours, trim, seams and colors are procedural. The skinned parts share one skeleton.

All movements originate in the [TypeScript generator](../src/motion/library.ts). No motion capture, downloaded animation, Mixamo login or personal credentials were used.
