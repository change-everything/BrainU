// 病例的 3D 画面：镜头、方位文字和体渲染的脑。脑从当前层切开，切面就是这一层的影像
import { Box3, CanvasTexture, PerspectiveCamera, Scene, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { DEPTH } from '@/util/geometry'
import { BrainVolume } from './volume'

// 世界坐标：x 向左、y 向上、z 向前，单位毫米，与后端生成的 GLB 模型一致。三个方向必须成右手系，否则画面左右颠倒
const heightOf = index => index - (DEPTH - 1) / 2

// 默认从患者的右前上方看，与轴位图像一样，患者的右侧在画面左边
const VIEW = new Vector3(-0.51, 0.48, 0.71).normalize()
const LETTERS = { L: ['x', 1], R: ['x', -1], A: ['z', 1], P: ['z', -1] }
const LETTER_GAP = 20 // 毫米
const LETTER_SIZE = 22 // 像素，含文字四周的空白
const SETTLE = 160 // 毫秒，画面停下来这么久以后换成清晰的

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
    context.fillStyle = '#b8b8b8'
    context.fillText(letter, 32, 34)
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    const sprite = new Sprite(new SpriteMaterial({ map, depthTest: false, depthWrite: false }))
    sprite.renderOrder = 100
    return sprite
}

export class BrainScene {
    constructor(dom) {
        this.dom = dom
        this.renderer = new WebGLRenderer({ antialias: true, alpha: true })
        this.sharp = Math.min(window.devicePixelRatio || 1, 2)
        this.renderer.setPixelRatio(this.sharp)
        dom.appendChild(this.renderer.domElement)

        this.scene = new Scene()
        this.camera = new PerspectiveCamera(22, 1, 10, 4000)
        this.controls = new OrbitControls(this.camera, this.renderer.domElement)
        this.controls.enablePan = false
        this.controls.minDistance = 250
        this.controls.maxDistance = 1400
        this.controls.addEventListener('change', () => this.render())
        this.controls.addEventListener('start', () => { this.moved = true })

        this.state = { cut: true, index: 77, show: { edema: true, tumor: true, necrosis: true }, brain: 1 }
        this.volume = null
        this.box = new Box3(new Vector3(-75, -65, -90), new Vector3(75, 65, 90))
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

    setVolume(volume) {
        const first = !this.volume
        this.clearVolume()
        this.volume = new BrainVolume(volume)
        this.scene.add(this.volume)
        this.box = new Box3(this.volume.low, this.volume.high)
        if (first) this.moved = false // 换另一种影像时保持视角
        this.resize()
    }

    clearVolume() {
        if (!this.volume) return
        this.scene.remove(this.volume)
        this.volume.dispose()
        this.volume = null
    }

    set(change) {
        Object.assign(this.state, change)
        this.update()
    }

    update() {
        const { cut, index, show, brain } = this.state
        const height = heightOf(index)
        this.volume?.set({ cut: cut ? height : this.box.max.y, show, brain })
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

    // 只在画面变化时渲染，不占用持续的 GPU 时间。连续变化时先画得粗一些，停下来再画清晰的
    render() {
        if (this.disposed) return
        clearTimeout(this.settling)
        this.settling = setTimeout(() => this.draw(this.sharp), SETTLE)
        this.frame ??= requestAnimationFrame(() => {
            this.frame = null
            this.draw(this.sharp / 2)
        })
    }

    draw(ratio) {
        if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio)
        this.renderer.render(this.scene, this.camera)
    }

    // 画完马上读，否则画布会被清空
    picture() {
        this.draw(this.sharp)
        return this.renderer.domElement
    }

    dispose() {
        this.disposed = true
        cancelAnimationFrame(this.frame)
        clearTimeout(this.settling)
        this.observer.disconnect()
        this.controls.dispose()
        this.clearVolume()
        this.letters.forEach(({ material }) => {
            material.map.dispose()
            material.dispose()
        })
        this.renderer.dispose()
        this.renderer.forceContextLoss()
        this.renderer.domElement.remove()
    }
}
