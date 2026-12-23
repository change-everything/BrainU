// 病例的 3D 模型。脑从当前层切开：下半是实心的，上半是半透明的，切面贴着这一层的影像
import {
    Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, FrontSide, Mesh, NoColorSpace, PerspectiveCamera, Scene,
    ShaderMaterial, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, WebGLRenderer
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { DEPTH, SIZE } from '@/util/geometry'
import { pixelsOf } from '@/util/slices'

// 世界坐标：x 向左、y 向上、z 向前，单位毫米，与后端 surfaces.py 一致。三个方向必须成右手系，否则画面左右颠倒
const HALF = (SIZE - 1) / 2
const heightOf = index => index - (DEPTH - 1) / 2

// 默认从患者的右前上方看，与轴位图像一样，患者的右侧在画面左边
const VIEW = new Vector3(-0.51, 0.48, 0.71).normalize()
const LETTERS = { 左: ['x', 1], 右: ['x', -1], 前: ['z', 1], 后: ['z', -1] }
const LETTER_GAP = 20 // 毫米
const LETTER_SIZE = 22 // 像素，含文字四周的空白
const TUMORS = ['necrosis', 'tumor', 'edema'] // 从里到外
const COLORS = { edema: '#2fbfa8', tumor: '#f2b134', necrosis: '#f0553c' }

const VERTEX = `attribute float occ; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vO;
    void main() {
        vP = position; vO = occ; vN = normalMatrix * normal;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vV = -p.xyz;
        gl_Position = projectionMatrix * p;
    }`
const HEAD = `varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vO;
    uniform vec3 light, shade, rim; uniform float cut, above, alpha, gloss;
    void main() {
        if ((vP.y - cut) * above < 0.) discard;
        vec3 n = normalize(vN), v = normalize(vV);`
const SOLID = HEAD + `
        bool inside = dot(n, v) < -.05;
        if (inside) n = -n;
        vec3 lamp = normalize(vec3(-.35, .8, .55));
        float key = dot(n, lamp) * .5 + .5;
        float side = dot(n, normalize(vec3(.8, .1, .4))) * .5 + .5;
        float t = clamp(key * .78 + side * .22, 0., 1.) * (1. - .78 * vO);
        vec3 c = mix(shade, light, smoothstep(.12, .92, t));
        c = mix(c, rim, pow(1. - max(dot(n, v), 0.), 2.5) * .45);
        float shine = pow(max(dot(n, normalize(lamp + v)), 0.), 60.) * gloss * (1. - vO);
        if (inside) c = shade * .92;
        gl_FragColor = vec4(c + shine, alpha);
    }`
const GLASS = HEAD + `
        float r = pow(1. - abs(dot(n, v)), 1.6);
        gl_FragColor = vec4(mix(light, shade, clamp(r + vO * .5, 0., 1.)), (r * .75 + vO * .30 + .05) * alpha);
    }`

function material(fragmentShader, { light, shade, rim = light, alpha = 1, gloss = 0, above = 1, ...options }) {
    const color = value => ({ value: new Color().setStyle(value, 'srgb-linear') }) // 着色器直接输出屏幕颜色，不再换算
    return new ShaderMaterial({
        vertexShader: VERTEX, fragmentShader,
        uniforms: { light: color(light), shade: color(shade), rim: color(rim), cut: { value: 0 }, above: { value: above }, alpha: { value: alpha }, gloss: { value: gloss } },
        ...options
    })
}

function letterSprite(letter) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const context = canvas.getContext('2d')
    context.font = '500 40px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.lineWidth = 7
    context.lineJoin = 'round'
    context.strokeStyle = 'rgba(0, 0, 0, .75)' // 深色描边，压在浅色的脑表面上也看得清
    context.strokeText(letter, 32, 34)
    context.fillStyle = '#d5d9e0'
    context.fillText(letter, 32, 34)
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    const sprite = new Sprite(new SpriteMaterial({ map, depthTest: false, depthWrite: false }))
    sprite.renderOrder = 100
    return sprite
}

const TEXTURE = 960

// 切面的贴图：影像加上各区域的轮廓，脑以外的背景是透明的
function paint(canvas, { image, paths }, show) {
    const pixels = pixelsOf(image)
    const { data } = pixels
    // 从四边往里找连成一片的黑色。脑室也是黑的，但不和背景相连，不会变透明
    const outside = new Uint8Array(SIZE * SIZE)
    const queue = []
    const visit = (column, row) => {
        const i = row * SIZE + column
        if (column < 0 || row < 0 || column >= SIZE || row >= SIZE || outside[i] || data[i * 4] > 14) return
        outside[i] = 1
        queue.push(i)
    }
    for (let i = 0; i < SIZE; i++) [[i, 0], [i, SIZE - 1], [0, i], [SIZE - 1, i]].forEach(place => visit(...place))
    while (queue.length) {
        const i = queue.pop()
        const column = i % SIZE
        const row = (i - column) / SIZE
        visit(column - 1, row)
        visit(column + 1, row)
        visit(column, row - 1)
        visit(column, row + 1)
    }
    outside.forEach((out, i) => { if (out) data[i * 4 + 3] = 0 })
    const small = document.createElement('canvas')
    small.width = small.height = SIZE
    small.getContext('2d').putImageData(pixels, 0, 0)

    const context = canvas.getContext('2d')
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.globalAlpha = 1
    context.clearRect(0, 0, TEXTURE, TEXTURE)
    context.imageSmoothingQuality = 'high'
    context.setTransform(TEXTURE / SIZE, 0, 0, TEXTURE / SIZE, 0, 0)
    context.drawImage(small, 0, 0)
    // 影像比周围的模型暗，提亮三成
    context.globalCompositeOperation = 'lighter'
    context.globalAlpha = 0.3
    context.drawImage(small, 0, 0)
    context.globalCompositeOperation = 'source-over'
    context.lineJoin = 'round'
    context.lineWidth = 0.9
    for (const name of ['edema', 'tumor', 'necrosis']) {
        if (!paths[name] || !show[name]) continue
        const path = new Path2D(paths[name])
        context.globalAlpha = 0.24
        context.fillStyle = context.strokeStyle = COLORS[name]
        context.fill(path, 'evenodd')
        context.globalAlpha = 1
        context.stroke(path)
    }
}

export class BrainScene {
    constructor(dom) {
        this.dom = dom
        this.renderer = new WebGLRenderer({ antialias: true, alpha: true })
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        dom.appendChild(this.renderer.domElement)

        this.scene = new Scene()
        this.camera = new PerspectiveCamera(22, 1, 10, 4000)
        this.controls = new OrbitControls(this.camera, this.renderer.domElement)
        this.controls.enablePan = false
        this.controls.minDistance = 250
        this.controls.maxDistance = 1400
        this.controls.addEventListener('change', () => this.render())
        this.controls.addEventListener('start', () => { this.moved = true })

        this.state = { cut: true, index: 77, show: { edema: true, tumor: true, necrosis: true }, brain: 0.45 }
        this.parts = {}
        this.box = new Box3(new Vector3(-75, -65, -90), new Vector3(75, 65, 90))
        this.addSlice()
        this.letters = Object.entries(LETTERS).map(([letter, [axis, side]]) => {
            const sprite = letterSprite(letter)
            sprite.userData = { axis, side }
            this.scene.add(sprite)
            return sprite
        })
        this.observer = new ResizeObserver(() => this.resize())
        this.observer.observe(dom)
        this.resize()
    }

    addSlice() {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = TEXTURE
        const map = new CanvasTexture(canvas)
        map.colorSpace = NoColorSpace
        map.anisotropy = 8
        // 四角的顺序是图像的左上、右上、左下、右下。每个像素的中心对应一个体素，所以边缘在半个体素之外
        const edge = HALF + 0.5
        const geometry = new BufferGeometry()
        geometry.setAttribute('position', new BufferAttribute(new Float32Array([-edge, 0, edge, edge, 0, edge, -edge, 0, -edge, edge, 0, -edge]), 3))
        geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 2))
        geometry.setIndex([0, 2, 1, 2, 3, 1])
        const mesh = new Mesh(geometry, new ShaderMaterial({
            transparent: true, side: DoubleSide, uniforms: { map: { value: map } },
            vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
            fragmentShader: `uniform sampler2D map; varying vec2 vUv;
                void main() { vec4 c = texture2D(map, vUv); if (c.a < .02) discard; gl_FragColor = c; }`
        }))
        mesh.renderOrder = 3
        mesh.visible = false
        this.scene.add(mesh)
        this.slice = { mesh, map, canvas, content: null }
    }

    setSurfaces(geometries) {
        const add = (key, name, shader, options, order) => {
            if (!geometries[name]) return
            const mesh = new Mesh(geometries[name], material(shader, options))
            mesh.renderOrder = order
            this.scene.add(mesh)
            this.parts[key] = mesh
        }
        add('lower', 'brain', SOLID, { light: '#e4e2df', shade: '#474b56', rim: '#d9dce3', gloss: 0.08, above: -1, side: DoubleSide }, 1)
        // 先只写深度，再上颜色。这样只画最靠前的一层，脑沟不会一层层叠在一起
        add('depth', 'brain', SOLID, { light: '#ffffff', shade: '#ffffff', transparent: true, colorWrite: false }, 20)
        add('upper', 'brain', GLASS, { light: '#aab4c8', shade: '#ffffff', transparent: true, depthWrite: false }, 21)
        const clear = { transparent: true, depthWrite: false, side: FrontSide }
        add('necrosis', 'necrosis', SOLID, { light: '#ff8468', shade: '#a81c10', gloss: 0.2 }, 5)
        add('tumor', 'tumor', SOLID, { light: '#ffd06a', shade: '#c47a00', alpha: 0.6, ...clear }, 6)
        add('edema', 'edema', GLASS, { light: '#8ff0e0', shade: '#1a9c8c', alpha: 0.95, ...clear }, 7)
        if (geometries.brain) this.box = geometries.brain.boundingBox.clone()
        this.moved = false
        this.resize()
    }

    // slice 是 loadSlice 的结果，还没有读到时为 null
    set({ slice, ...change }) {
        const { show } = this.state
        Object.assign(this.state, change)
        if (slice !== undefined || show !== this.state.show) {
            this.slice.content = slice === undefined ? this.slice.content : slice
            if (this.slice.content) {
                paint(this.slice.canvas, this.slice.content, this.state.show)
                this.slice.map.needsUpdate = true
            }
        }
        this.update()
    }

    update() {
        const { cut, index, show, brain } = this.state
        const height = heightOf(index)
        const { lower, upper, depth } = this.parts
        const level = cut ? height : -999
        Object.values(this.parts).forEach(({ material: { uniforms } }) => { uniforms.cut.value = level })
        TUMORS.forEach(name => { if (this.parts[name]) this.parts[name].visible = show[name] })
        if (lower) lower.visible = cut
        if (upper) {
            upper.material.uniforms.alpha.value = brain
            upper.visible = depth.visible = brain > 0
        }
        // 模型还没有读出来时，也能先看到这一层影像
        this.slice.mesh.visible = Boolean(this.slice.content) && cut
        this.slice.mesh.position.y = height + 0.15
        this.placeLetters(cut ? height : this.box.getCenter(new Vector3()).y)
        this.render()
    }

    placeLetters(height) {
        const center = this.box.getCenter(new Vector3())
        this.letters.forEach(sprite => {
            const { axis, side } = sprite.userData
            sprite.position.copy(center)
            sprite.position.y = Math.max(this.box.min.y, Math.min(this.box.max.y, height))
            sprite.position[axis] = (side > 0 ? this.box.max : this.box.min)[axis] + side * LETTER_GAP
        })
    }

    reset() {
        this.moved = false
        this.resize()
    }

    // 沿默认方向取刚好能放下整个脑和方位文字的距离
    fit() {
        const { min, max } = this.box
        const center = this.box.getCenter(new Vector3())
        const points = [min.x, max.x].flatMap(x => [min.y, max.y].flatMap(y => [min.z, max.z].map(z => new Vector3(x, y, z).sub(center).multiplyScalar(0.86))))
        this.letters.forEach(({ userData: { axis, side } }) => {
            const point = new Vector3()
            point[axis] = (side > 0 ? max : min)[axis] - center[axis] + side * (LETTER_GAP + 4)
            points.push(point)
        })
        const right = new Vector3(0, 1, 0).cross(VIEW).normalize()
        const up = VIEW.clone().cross(right)
        const tan = Math.tan(this.camera.fov * Math.PI / 360) * 0.94
        const distance = Math.max(...points.map(point => point.dot(VIEW) +
            Math.max(Math.abs(point.dot(up)) / tan, Math.abs(point.dot(right)) / (tan * this.camera.aspect))))
        this.controls.maxDistance = Math.max(1400, distance * 1.5)
        this.controls.target.copy(center)
        this.camera.position.copy(VIEW).multiplyScalar(distance).add(center)
        this.controls.update()
    }

    resize() {
        const width = Math.max(this.dom.clientWidth, 1)
        const height = Math.max(this.dom.clientHeight, 1)
        this.camera.aspect = width / height
        this.camera.updateProjectionMatrix()
        this.renderer.setSize(width, height, false)
        if (!this.moved) this.fit() // 用户转过视角后不再改动
        // 窗口大小不同时，方位文字看起来一样大
        const visible = 2 * this.camera.position.distanceTo(this.controls.target) * Math.tan(this.camera.fov * Math.PI / 360)
        this.letters.forEach(letter => letter.scale.setScalar(LETTER_SIZE * visible / height))
        this.update()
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
        this.scene.traverse(({ geometry, material: used }) => {
            geometry?.dispose() // 表面的数据还在内存里，下次打开时会重新传给显卡
            used?.map?.dispose()
            used?.uniforms?.map?.value.dispose()
            used?.dispose()
        })
        this.renderer.dispose()
        this.renderer.forceContextLoss()
        this.renderer.domElement.remove()
    }
}
