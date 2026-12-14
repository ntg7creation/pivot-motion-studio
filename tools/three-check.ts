import {
  AnimationMixer,
  LoopOnce,
  Mesh,
  Quaternion,
  SkinnedMesh,
  Vector3,
  type Object3D,
  type AnimationClip,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js'

/** Independent reference playback. This module imports neither our decoder
 * nor the motion generator. Compare world positions via AnimationMixer. */
export async function checkThree(id: string) {
  const src = '/motions/' + id
  const [doc, glb, bvh] = await Promise.all([
    fetch(src + '.json').then((r) => r.json()),
    new GLTFLoader().loadAsync(src + '.glb'),
    new BVHLoader().loadAsync(src + '.bvh'),
  ])
  let skinnedMeshes = 0
  glb.scene.traverse((n) => {
    if (n instanceof SkinnedMesh) skinnedMeshes++
  })
  if (!skinnedMeshes || glb.animations.length !== 1) throw Error('GLB has no skinned mesh or clip')
  function compare(scene: Object3D, clip: AnimationClip) {
    const mixer = new AnimationMixer(scene)
    const action = mixer.clipAction(clip)
    action.setLoop(LoopOnce, 1).play()
    action.clampWhenFinished = true
    const bones = doc.jointNames.map((name: string) => {
      const obj = scene.getObjectByName(name)
      if (!obj) throw Error('Missing ' + name)
      return obj
    }) as Object3D[]
    const v = new Vector3(),
      w = new Vector3()
    const local = new Quaternion(),
      reference = new Quaternion()
    let maxM = 0,
      maxDegrees = 0,
      checks = 0
    for (let i = 0; i < doc.frameCount; i++) {
      mixer.setTime(i / doc.fps)
      scene.updateMatrixWorld(true)
      for (let k = 0; k < bones.length; k++) {
        v.setFromMatrixPosition(bones[k].matrixWorld)
        w.fromArray(doc.frames[i].globalPositions[k])
        maxM = Math.max(maxM, v.distanceTo(w))
        // Positions alone cannot certify rotation channels on leaf joints
        // such as the eyes, eyelids, fingertips and balls of the feet.
        reference.fromArray(doc.frames[i].localRotations[k]).normalize()
        local.copy(bones[k].quaternion).normalize()
        maxDegrees = Math.max(maxDegrees, (local.angleTo(reference) * 180) / Math.PI)
        checks++
      }
    }
    mixer.stopAllAction()
    mixer.uncacheRoot(scene)
    return { maxM, maxDegrees, checks }
  }
  const report = {
    id,
    skinnedMeshes,
    glb: compare(glb.scene, glb.animations[0]),
    bvh: compare(bvh.skeleton.bones[0], bvh.clip),
  }
  glb.scene.traverse((n) => {
    if (n instanceof Mesh) {
      n.geometry.dispose()
      const materials = Array.isArray(n.material) ? n.material : [n.material]
      materials.forEach((m) => {
        m.map?.dispose()
        m.dispose()
      })
    }
  })
  return report
}
