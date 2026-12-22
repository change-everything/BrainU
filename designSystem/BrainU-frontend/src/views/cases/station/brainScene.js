import {
    Box3, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, LineBasicMaterial, LineLoop, Mesh, NoColorSpace,
    PerspectiveCamera, Scene, ShaderMaterial, Sprite, SpriteMaterial, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader'
import { DEPTH, PAD, SIZE } from './geometry'

const HALF = (SIZE - 1) / 2
const MID = (DEPTH - 1) / 2
const TOP = SIZE - 1 - PAD - MID
const BOTTOM = -PAD - MID

// 世界坐标：x 向左、y 向上、z 向前，单位毫米，与后端 surfaces.py 一致。三个方向必须成右手系，否则画面左右颠倒
// 每个平面的四角，顺序为图像的左上、右上、左下、右下
const CORNERS = {
    se: [[-HALF, 0, HALF], [HALF, 0, HALF], [-HALF, 0, -HALF], [HALF, 0, -HALF]],
    seFont: [[-HALF, TOP, 0], [HALF, TOP, 0], [-HALF, BOTTOM, 0], [HALF, BOTTOM, 0]],
    seSide: [[0, TOP, HALF], [0, TOP, -HALF], [0, BOTTOM, HALF], [0, BOTTOM, -HALF]]
}
// 平面垂直于哪个轴，第 index 层在轴上的位置
const AXIS = { se: ['y', index => index - MID], seFont: ['z', index => HALF - index], seSide: ['x', index => index - HALF] }
const LETTERS = { L: ['x', 1], R: ['x', -1], S: ['y', 1], I: ['y', -1], A: ['z', 1], P: ['z', -1] }

// 默认从患者的右前上方看，与轴位图像一样，患者的右侧在画面左边
const VIEW = new Vector3(-0.5, 0.36, 0.79).normalize()
const WHOLE = new Box3(new Vector3(-HALF, -MID, -HALF), new Vector3(HALF, MID, HALF))
const LETTER_GAP = 14 // 毫米
const LETTER_SIZE = 22 // 像素，含字母四周的空白

// 背景是纯黑，直接丢弃，三张切片就能互相穿过
const planeMaterial = () => new ShaderMaterial({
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

// 光源跟着镜头。半透明时轮廓比正面更实，看得出形状又不挡住里面
const surfaceMaterial = (color, opacity) => new ShaderMaterial({
    transparent: true,
    uniforms: { color: { value: color }, opacity: { value: opacity } },
    vertexShader: `varying vec3 vNormal; varying vec3 vView;
        void main() {
            vec4 place = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalMatrix * normal;
            vView = -place.xyz;
            gl_Position = projectionMatrix * place;
        }`,
    fragmentShader: `uniform vec3 color; uniform float opacity; varying vec3 vNormal; varying vec3 vView;
        void main() {
            vec3 normal = normalize(vNormal);
            float light = 0.42 + 0.63 * max(dot(normal, normalize(vec3(-0.4, 0.6, 1.0))), 0.0);
            float rim = pow(1.0 - abs(dot(normal, normalize(vView))), 2.0);
            gl_FragColor = vec4(color * light, mix(opacity, 1.0, rim * 0.5));
        }`
})

function letterSprite(letter) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const context = canvas.getContext('2d')
    context.font = '700 48px sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.lineWidth = 10
    context.strokeText(letter, 32, 34) // 黑色描边，在浅色的脑表面上也看得清
    context.fillStyle = '#e4eaf0'
    context.fillText(letter, 32, 34)
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    const sprite = new Sprite(new SpriteMaterial({ map, depthWrite: false }))
    sprite.renderOrder = 100
    return sprite
}

export class BrainScene {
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
        this.surfaces = {}
        this.letters = {}
        Object.keys(CORNERS).forEach(key => this.addPlane(key))
        Object.keys(LETTERS).forEach(letter => this.scene.add(this.letters[letter] = letterSprite(letter)))
        this.enclose(WHOLE)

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
        const mesh = new Mesh(surface, planeMaterial())
        mesh.visible = false
        const border = new LineLoop(new BufferGeometry(), new LineBasicMaterial({ color: 0x5f7488 }))
        const group = new Group()
        group.add(mesh, border)
        this.scene.add(group)
        this.planes[key] = { group, mesh, border, loaded: false }
    }

    // 边框和方位字母围住 box，镜头也按它取景
    enclose(box) {
        this.box = box
        Object.keys(this.planes).forEach(key => {
            const axis = AXIS[key][0]
            const [u, v] = ['x', 'y', 'z'].filter(name => name !== axis)
            const corners = [['min', 'min'], ['max', 'min'], ['max', 'max'], ['min', 'max']].map(([a, b]) => {
                const corner = new Vector3()
                corner[u] = box[a][u]
                corner[v] = box[b][v]
                return corner
            })
            this.planes[key].border.geometry.setFromPoints(corners)
        })
        Object.entries(LETTERS).forEach(([letter, [axis, side]]) => {
            const { position } = this.letters[letter]
            box.getCenter(position)
            position[axis] = (side > 0 ? box.max : box.min)[axis] + side * LETTER_GAP
        })
    }

    // 先移动平面，贴图到了再换；贴图读取失败时仍保留边框作定位
    setSlice(key, index, url) {
        const plane = this.planes[key]
        const [axis, place] = AXIS[key]
        plane.group.position[axis] = place(index)
        this.render()
        if (!url || this.wanted[key] === url) return
        this.wanted[key] = url
        const { map } = plane.mesh.material.uniforms
        const done = loaded => {
            plane.loaded = loaded
            plane.mesh.visible = loaded && this.showPlanes
            this.render()
        }
        this.loader.load(url, texture => {
            if (this.disposed || this.wanted[key] !== url) return texture.dispose()
            texture.colorSpace = NoColorSpace
            if (map.value) map.value.dispose()
            map.value = texture
            done(true)
        }, undefined, () => {
            if (this.disposed || this.wanted[key] !== url) return
            this.wanted[key] = '' // 重新读取时可以再试
            done(false)
        })
    }

    // 读入后端生成的 GLB，返回里面有哪些表面。颜色和不透明度以文件为准，顺序是从里到外
    async addSurfaces(buffer) {
        const { scene } = await new GLTFLoader().parseAsync(buffer, '')
        const parts = []
        scene.traverse(object => { if (object.isMesh) parts.push(object) })
        if (this.disposed) return []
        parts.forEach(({ name, geometry, material }, i) => {
            geometry.computeVertexNormals()
            const color = material.color.clone().convertLinearToSRGB()
            const shown = new Mesh(geometry, surfaceMaterial(color, material.opacity))
            // 先只写深度，再上颜色。这样每个表面只画最靠前的一层，脑沟不会一层层叠在一起
            const depth = new Mesh(geometry, surfaceMaterial(color, 1))
            depth.material.colorWrite = false
            depth.renderOrder = i * 2 + 1
            shown.renderOrder = i * 2 + 2
            const group = new Group()
            group.add(depth, shown)
            this.scene.add(group)
            this.surfaces[name] = { group, opacity: shown.material.uniforms.opacity }
            material.dispose()
        })
        const { brain } = this.surfaces
        if (brain) {
            this.enclose(new Box3().setFromObject(brain.group).expandByScalar(4))
            this.resize()
        }
        this.render()
        return Object.keys(this.surfaces)
    }

    // planes：是否显示切片图像；surfaces：各个表面的不透明度，0 为隐藏，true 为使用文件里的值
    setLayers(planes, surfaces) {
        this.showPlanes = planes
        Object.values(this.planes).forEach(plane => { plane.mesh.visible = planes && plane.loaded })
        Object.entries(this.surfaces).forEach(([name, { group, opacity }]) => {
            const value = surfaces[name]
            group.visible = Boolean(value)
            if (typeof value === 'number') opacity.value = value
        })
        this.render()
    }

    reset() {
        this.moved = false
        this.fit()
        this.render()
    }

    // 沿默认方向取刚好能放下边框和字母的距离
    fit() {
        const { min, max } = this.box
        const center = this.box.getCenter(new Vector3())
        const points = [min.x, max.x].flatMap(x => [min.y, max.y].flatMap(y => [min.z, max.z].map(z => new Vector3(x, y, z))))
        Object.values(this.letters).forEach(({ position }) => points.push(position.clone()))
        points.forEach(point => point.sub(center))
        const right = new Vector3(0, 1, 0).cross(VIEW).normalize()
        const up = VIEW.clone().cross(right)
        const tan = Math.tan(this.camera.fov * Math.PI / 360) * 0.95
        const distance = Math.max(...points.map(point => point.dot(VIEW) +
            Math.max(Math.abs(point.dot(up)) / tan, Math.abs(point.dot(right)) / (tan * this.camera.aspect))))
        this.controls.target.copy(center)
        this.camera.position.copy(VIEW).multiplyScalar(distance).add(center)
        this.controls.update()
    }

    resize() {
        const width = Math.max(this.dom.clientWidth, 1)
        const height = Math.max(this.dom.clientHeight, 1)
        this.camera.aspect = width / height
        this.camera.updateProjectionMatrix()
        this.renderer.setSize(width, height)
        if (!this.moved) this.fit() // 用户转过视角后不再改动
        // 窗口大小不同时，字母看起来一样大
        const visible = 2 * this.camera.position.distanceTo(this.controls.target) * Math.tan(this.camera.fov * Math.PI / 360)
        Object.values(this.letters).forEach(letter => letter.scale.setScalar(LETTER_SIZE * visible / height))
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
        this.scene.traverse(({ geometry, material }) => {
            if (geometry) geometry.dispose()
            if (!material) return
            const map = material.map || (material.uniforms && material.uniforms.map && material.uniforms.map.value)
            if (map) map.dispose()
            material.dispose()
        })
        this.renderer.dispose()
        this.renderer.forceContextLoss()
        this.renderer.domElement.remove()
    }
}
