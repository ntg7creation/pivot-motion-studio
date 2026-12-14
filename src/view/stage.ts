import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Rig, type Pose } from '../core/rig'
import { fov } from './framing'

export class Stage {
  readonly renderer: T.WebGLRenderer
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(fov, 1, 0.028, 70)
  readonly controls: OrbitControls
  readonly grid: T.Mesh
  readonly actor = new T.Group()
  readonly bones: T.Object3D[] = []
  readonly blobs: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>[] = []
  private width = 0
  private height = 0
  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly rig: Rig,
    quality = 1,
  ) {
    const renderer = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    }))
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    const controls = (this.controls = new OrbitControls(this.camera, canvas))
    controls.minDistance = 0.35
    controls.maxDistance = 12
    controls.maxPolarAngle = Math.PI * 0.52
    controls.zoomToCursor = true
    controls.enableDamping = true
    controls.dampingFactor = 0.16
    this.scene.add(this.actor, new T.HemisphereLight(0xfffcfa, 0xc9d2e1, 1.75))
    const light = (color: number, intensity: number, x: number, y: number, z: number) => {
      const l = new T.DirectionalLight(color, intensity)
      l.position.set(x, y, z)
      this.scene.add(l)
      return l
    }
    const key = light(0xfff1df, 2.32, 3.4, 6, 4)
    key.castShadow = true
    key.shadow.mapSize.setScalar(quality > 0 ? 2048 : 1024)
    Object.assign(key.shadow.camera, { left: -2, right: 2, bottom: -2, top: 2, near: 1, far: 15 })
    key.shadow.normalBias = 0.009
    key.shadow.bias = -0.00018
    light(0xe4f1ff, 1.4, -3, 2, 2)
    light(0xfffaf4, 2.45, -2, 3, -4)
    const floor = new T.Mesh(
      new T.PlaneGeometry(30, 30),
      new T.ShadowMaterial({ color: 0x334052, opacity: 0.21, depthWrite: false }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    floor.renderOrder = -4
    this.scene.add(floor)
    const grid = (this.grid = new T.Mesh(
      new T.PlaneGeometry(25, 25),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader:
          'varying vec2 v; void main(){v=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `varying vec2 v;
        float line(vec2 p){
          vec2 g=abs(fract(p-.5)-.5)/max(vec2(.0001),fwidth(p));
          return 1.-min(1.,min(g.x,g.y));
        }
        void main() {
          float a=(.15*line(v*4.)+.10*line(v))*(1.-smoothstep(1.,4.6,length(v)));
          gl_FragColor=vec4(.35,.41,.49,a);
        }`,
      }),
    ))
    grid.rotation.x = -Math.PI / 2
    grid.renderOrder = -3
    this.scene.add(grid)
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')!,
      gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    gradient.addColorStop(0, '#ffffff')
    gradient.addColorStop(0.4, '#ffffff80')
    gradient.addColorStop(1, '#ffffff00')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 128, 128)
    const tex = new T.CanvasTexture(c)
    for (let i = 0; i < 5; i++) {
      const b = new T.Mesh(
        new T.PlaneGeometry(1, 1),
        new T.MeshBasicMaterial({ map: tex, color: 0x263449, transparent: true, depthWrite: false }),
      )
      b.rotation.x = -Math.PI / 2
      b.renderOrder = -2
      this.blobs.push(b)
      this.scene.add(b)
    }
    this.resize()
    this.view()
  }
  async load(source: string | Uint8Array) {
    const loader = new GLTFLoader()
    const { scene } =
      typeof source === 'string'
        ? await loader.loadAsync(source)
        : await loader.parseAsync(source.slice().buffer, '')
    scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = true
        o.receiveShadow = true
        o.frustumCulled = false
      }
    })
    for (const j of this.rig.joints) {
      const b = scene.getObjectByName(j.name)
      if (!b) throw new Error('Mesh missing ' + j.name)
      this.bones.push(b)
    }
    this.actor.add(scene)
    this.pose(this.rig.bindPose())
  }
  pose(pose: Pose) {
    this.bones[0].position.fromArray(pose.root)
    this.bones.forEach((b, i) => b.quaternion.fromArray(pose.rotations[i]))
    this.actor.updateMatrixWorld(true)
    const p = new T.Vector3()
    this.blobs.forEach((blob, i) => {
      const id = i === 4 ? 0 : this.rig.id((i < 2 ? 'Left' : 'Right') + (i % 2 ? 'ToeBase' : 'Foot'))
      this.bones[id].getWorldPosition(p)
      const h = Math.max(0, p.y - (i % 2 ? 0.03 : 0.076))
      blob.position.set(p.x, 0.0001, p.z)
      blob.scale.setScalar(i === 4 ? 1.8 : 0.28 + h * 0.5)
      blob.material.opacity = i === 4 ? 0.12 : 0.4 * Math.exp(-h * 18)
      blob.visible = this.actor.visible
    })
  }
  resize() {
    const w = this.canvas.clientWidth || 1,
      h = this.canvas.clientHeight || 1
    if (w === this.width && h === this.height) return
    this.width = w
    this.height = h
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  view(azimuth = 29, elevation = 9, radius?: number, center = [0, 0.9, 0.09]) {
    this.controls.enableDamping = false
    this.controls.update()
    this.controls.maxDistance = Math.max(12, (radius ?? 0) * 1.25)
    this.controls.target.fromArray(center)
    this.camera.position
      .setFromSphericalCoords(
        radius ?? 4.28 * Math.max(1, 0.96 / this.camera.aspect),
        ((90 - elevation) * Math.PI) / 180,
        (azimuth * Math.PI) / 180,
      )
      .add(this.controls.target)
    this.controls.update()
    this.controls.enableDamping = true
  }
  render() {
    this.resize()
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }
}
