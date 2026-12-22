import {
    BufferGeometry, DoubleSide, Float32BufferAttribute, Group, LineBasicMaterial, LineLoop, Mesh, NoColorSpace,
    PerspectiveCamera, Scene, ShaderMaterial, TextureLoader, Vector3, WebGLRenderer
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'
import { DEPTH, PAD, SIZE } from './geometry'

const HALF = (SIZE - 1) / 2
const MID = (DEPTH - 1) / 2
const TOP = SIZE - 1 - PAD - MID
const BOTTOM = -PAD - MID

// 每个平面的四角，顺序为图像的左上、右上、左下、右下。世界坐标：x 向左，y 向上，z 向后
const CORNERS = {
    se: [[-HALF, 0, -HALF], [HALF, 0, -HALF], [-HALF, 0, HALF], [HALF, 0, HALF]],
    seFont: [[-HALF, TOP, 0], [HALF, TOP, 0], [-HALF, BOTTOM, 0], [HALF, BOTTOM, 0]],
    seSide: [[0, TOP, -HALF], [0, TOP, HALF], [0, BOTTOM, -HALF], [0, BOTTOM, HALF]]
}
const AXIS = { se: ['y', MID], seFont: ['z', HALF], seSide: ['x', HALF] }

// 默认视角的方向，从左前上方看
const VIEW = new Vector3(-0.6, 0.46, -0.65).normalize()
// 边框只画有数据的范围，不包括上下补零的部分
const inside = ([x, y, z]) => [x, Math.max(-MID, Math.min(MID, y)), z]
const FRAME_POINTS = Object.values(CORNERS).flat().map(corner => new Vector3(...inside(corner)))

// 背景是纯黑，直接丢弃，三张切片就能互相穿过
const material = () => new ShaderMaterial({
    side: DoubleSide,
    uniforms: { map: { value: null } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; varying vec2 vUv;
        void main() {
            vec3 color = texture2D(map, vUv).rgb;
            if (max(color.r, max(color.g, color.b)) < 0.07) discard;
            gl_FragColor = vec4(color, 1.0);
        }`
})

export class TriPlanar {
    constructor(dom) {
        this.dom = dom
        this.renderer = new WebGLRenderer({ antialias: true, alpha: true })
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        dom.appendChild(this.renderer.domElement)

        this.scene = new Scene()
        this.camera = new PerspectiveCamera(20, 1, 1, 4000)
        this.controls = new OrbitControls(this.camera, this.renderer.domElement)
        this.controls.enablePan = false
        this.controls.minDistance = 300
        this.controls.maxDistance = 2400
        this.controls.addEventListener('change', () => this.render())
        this.controls.addEventListener('start', () => { this.moved = true })

        this.loader = new TextureLoader()
        this.wanted = {}
        this.planes = {}
        Object.keys(CORNERS).forEach(key => this.addPlane(key))

        this.observer = new ResizeObserver(() => this.resize())
        this.observer.observe(dom)
        this.reset()
        this.resize()
    }

    addPlane(key) {
        const [tl, tr, bl, br] = CORNERS[key]
        const surface = new BufferGeometry()
        surface.setAttribute('position', new Float32BufferAttribute([...tl, ...tr, ...bl, ...br], 3))
        surface.setAttribute('uv', new Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2))
        surface.setIndex([0, 2, 1, 2, 3, 1])
        const mesh = new Mesh(surface, material())
        mesh.visible = false

        const border = new BufferGeometry()
        border.setAttribute('position', new Float32BufferAttribute([tl, tr, br, bl].map(inside).flat(), 3))
        const group = new Group()
        group.add(mesh, new LineLoop(border, new LineBasicMaterial({ color: 0x5f7488 })))
        this.scene.add(group)
        this.planes[key] = { group, mesh }
    }

    // 先移动平面，贴图到了再换；贴图读取失败时仍保留边框作定位
    setSlice(key, index, url) {
        const { group, mesh } = this.planes[key]
        const [axis, origin] = AXIS[key]
        group.position[axis] = index - origin
        this.render()
        if (!url || this.wanted[key] === url) return
        this.wanted[key] = url
        this.loader.load(url, texture => {
            if (this.disposed || this.wanted[key] !== url) return texture.dispose()
            texture.colorSpace = NoColorSpace
            if (mesh.material.uniforms.map.value) mesh.material.uniforms.map.value.dispose()
            mesh.material.uniforms.map.value = texture
            mesh.visible = true
            this.render()
        }, undefined, () => {
            if (this.disposed || this.wanted[key] !== url) return
            this.wanted[key] = '' // 重新读取时可以再试
            mesh.visible = false
            this.render()
        })
    }

    reset() {
        this.moved = false
        this.fit()
        this.render()
    }

    // 沿默认方向取刚好能放下三个边框的距离
    fit() {
        const right = new Vector3(0, 1, 0).cross(VIEW).normalize()
        const up = VIEW.clone().cross(right)
        const tan = Math.tan(this.camera.fov * Math.PI / 360) * 0.95
        const distance = Math.max(...FRAME_POINTS.map(point => point.dot(VIEW) +
            Math.max(Math.abs(point.dot(up)) / tan, Math.abs(point.dot(right)) / (tan * this.camera.aspect))))
        this.controls.target.set(0, 0, 0)
        this.camera.position.copy(VIEW).multiplyScalar(distance)
        this.controls.update()
    }

    resize() {
        const width = Math.max(this.dom.clientWidth, 1)
        const height = Math.max(this.dom.clientHeight, 1)
        this.camera.aspect = width / height
        this.camera.updateProjectionMatrix()
        this.renderer.setSize(width, height)
        if (!this.moved) this.fit() // 用户转过视角后不再改动
        this.render()
    }

    // 只在画面变化时渲染，不占用持续的 GPU 时间
    render() {
        if (this.disposed || this.frame) return
        this.frame = requestAnimationFrame(() => {
            this.frame = null
            this.renderer.render(this.scene, this.camera)
        })
    }

    dispose() {
        this.disposed = true
        cancelAnimationFrame(this.frame)
        this.observer.disconnect()
        this.controls.dispose()
        this.scene.traverse(object => {
            if (object.geometry) object.geometry.dispose()
            if (object.material) {
                if (object.material.uniforms && object.material.uniforms.map.value) object.material.uniforms.map.value.dispose()
                object.material.dispose()
            }
        })
        this.renderer.dispose()
        this.renderer.forceContextLoss()
        this.renderer.domElement.remove()
    }
}
