// 登录页的等高线大脑，表面是从一位真实患者的 T1 影像提取的，UPENN-GBM-00002。每条线是一层扫描，线的粗细表示明暗，穿过肿瘤的部分换成蓝色。只在画面变化时渲染
import {
    AlwaysStencilFunc, BufferAttribute, BufferGeometry, Color, CustomBlending, EqualStencilFunc,
    KeepStencilOp, LessEqualDepth, Mesh, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, ReplaceStencilOp, Scene, ShaderMaterial, Vector3, WebGLRenderer
} from 'three'
import modelUrl from './engraving.bin?url'

const VIEW = { yaw: -1.05, pitch: 0.2 }
const CENTER = [-1, -7, -10]
const GAP = 0.84 // 线距，毫米
const SCAN_FROM = -74
const SCAN_TO = 68
const SCAN_MS = 2600

const VERTEX = `attribute float occ; varying vec3 vN; varying vec3 vP; varying vec3 vV; varying float vO;
    void main() {
        vec3 place = position * 327.67; // 文件里 1 个单位是 0.01 毫米
        vP = place; vO = occ; vN = normalMatrix * normal;
        vec4 p = modelViewMatrix * vec4(place, 1.0);
        vV = -p.xyz;
        gl_Position = projectionMatrix * p;
    }`

const FRAGMENT = `varying vec3 vN; varying vec3 vP; varying vec3 vV; varying float vO;
    uniform vec3 ink, tip; uniform float gap, scan, thin, thick, invert, dpr;
    void main() {
        vec3 n = normalize(vN);
        // 越暗的地方线越粗，深色界面反过来
        float lit = clamp(dot(n, normalize(vec3(-.45, .75, .6))) * .5 + .5, 0., 1.);
        float dark = clamp((1. - lit) * .95 + vO * .62 - .10, 0., 1.);
        float tone = mix(dark, 1. - dark, invert);
        tone = tone * tone * (3. - 2. * tone);
        tone = mix(tone, tone * tone, invert);
        float v = vP.y / gap, f = max(fwidth(v), 1e-4), near = .5 - abs(fract(v) - .5);
        float half_ = min(mix(thin, thick, tone) * dpr * .5, .36 / f);
        float line = 1. - smoothstep(half_ - .55, half_ + .55, near / f);
        line *= min(1., half_ * 2.);
        // 线挤到一起分不开的地方，改成均匀的灰度，避免摩尔纹
        line = mix(line, min(.9, 2. * half_ * f), smoothstep(.22, .42, f));
        float below = smoothstep(0., gap * 1.5, scan - vP.y);
        float lead = below * (1. - smoothstep(0., gap * 9., scan - vP.y));
        line *= below;
        gl_FragColor = vec4(mix(ink, tip, lead) * line, line);
    }`

let model = null

// 文件用 gzip 压缩：4 字节长度 + JSON 目录 { 名称: [顶点数, 序号数] }，然后是每个表面的数据。
// 位置（16 位，单位 0.01 毫米）和序号存的是差值，并且按列排放，这样压缩得更小
function loadModel() {
    model = model || fetch(modelUrl).then(({ body }) => new Response(body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()).then(buffer => {
        const length = new DataView(buffer).getUint32(0, true)
        const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)))
        let at = 4 + length
        const take = size => new Uint8Array(buffer, (at += size) - size, size)
        return Object.fromEntries(Object.entries(head).map(([name, [vertices, indices]]) => {
            const steps = new Int16Array(take(6 * vertices).slice().buffer)
            const turned = new Int8Array(take(3 * vertices).slice().buffer)
            const position = new Int16Array(3 * vertices)
            const normal = new Int8Array(3 * vertices)
            for (let axis = 0; axis < 3; axis++) {
                for (let i = 0, value = 0; i < vertices; i++) {
                    position[3 * i + axis] = value += steps[axis * vertices + i]
                    normal[3 * i + axis] = turned[axis * vertices + i]
                }
            }
            const occ = take(vertices).slice()
            const bytes = take(4 * indices)
            const read = i => bytes[i] | bytes[indices + i] << 8 | bytes[2 * indices + i] << 16 | bytes[3 * indices + i] << 24
            const order = new Uint32Array(indices)
            const triangles = indices / 3
            for (let i = 0, first = 0; i < triangles; i++) {
                first += read(i)
                order.set([first, first + read(triangles + i), first + read(2 * triangles + i)], 3 * i)
            }
            const geometry = new BufferGeometry()
            geometry.setAttribute('position', new BufferAttribute(position, 3, true))
            geometry.setAttribute('normal', new BufferAttribute(normal, 3, true))
            geometry.setAttribute('occ', new BufferAttribute(occ, 1, true))
            geometry.setIndex(new BufferAttribute(order, 1))
            return [name, geometry]
        }))
    })
    model.catch(() => { model = null })
    return model
}

/**
 * @param dom 铺满的容器
 * @param still 不播放扫描动画
 * @param colors { dark, ink, tip, edema, core, weight: { ink, edema, core } }，weight 是最细和最粗的线宽
 * @param place (宽, 高) => { x, y, unit }，大脑中心的位置，以及 1 毫米占多少像素
 */
export async function createEngraving(dom, { still, colors, place }) {
    const geometries = await loadModel()
    const renderer = new WebGLRenderer({ antialias: true, alpha: true, stencil: true })
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    renderer.setPixelRatio(ratio)
    renderer.autoClear = false
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
    dom.appendChild(renderer.domElement)

    const camera = new PerspectiveCamera(20, 1, 10, 6000)
    const inside = new Scene()
    const brain = new Scene()
    const materials = []
    const add = (scene, geometry, name, options) => {
        const material = new ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            uniforms: Object.fromEntries(Object.entries({ ink: new Color(), tip: new Color(), gap: GAP, scan: 999, thin: 0.5, thick: 2, invert: 0, dpr: ratio })
                .map(([key, value]) => [key, { value }])),
            ...options
        })
        material.name = name
        materials.push(material)
        const mesh = new Mesh(geometry, material)
        mesh.frustumCulled = false // 顶点在着色器里才换算成毫米
        mesh.renderOrder = scene.children.length
        scene.add(mesh)
    }
    // 肿瘤只写模板，不画颜色。之后画线时按模板换颜色
    const mark = { colorWrite: false, depthTest: false, depthWrite: false, stencilWrite: true, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp }
    add(inside, geometries.edema, 'mask', { ...mark, stencilRef: 1 })
    add(inside, geometries.core, 'mask', { ...mark, stencilRef: 2 })
    add(brain, geometries.brain, 'depth', { colorWrite: false })
    const over = { transparent: true, premultipliedAlpha: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, depthFunc: LessEqualDepth }
    ;['ink', 'edema', 'core'].forEach((name, i) => add(brain, geometries.brain, name, {
        ...over, stencilWrite: true, stencilRef: i, stencilFunc: EqualStencilFunc, stencilZPass: KeepStencilOp
    }))

    const state = { ...VIEW, toYaw: VIEW.yaw, toPitch: VIEW.pitch, scan: still ? 999 : SCAN_FROM, started: 0, last: 0 }
    const center = new Vector3(...CENTER)
    let [width, height, frame] = [1, 1, 0]

    function draw() {
        const { x, y, unit } = place(width, height)
        const distance = height / (2 * Math.tan(Math.PI / 18) * unit)
        camera.aspect = width / height
        camera.setViewOffset(width, height, width / 2 - x, height / 2 - y, width, height)
        camera.updateProjectionMatrix()
        camera.position.set(Math.sin(state.yaw) * Math.cos(state.pitch), Math.sin(state.pitch), Math.cos(state.yaw) * Math.cos(state.pitch)).multiplyScalar(distance).add(center)
        camera.lookAt(center)
        const gap = Math.max(GAP, 3.1 / unit) // 画面小的时候线少一些
        const scale = Math.min(1, gap * unit / 4.3)
        materials.forEach(({ name, uniforms }) => {
            const [thin, thick] = colors.weight[name] || colors.weight.ink
            uniforms.ink.value.setStyle(colors[name] || colors.ink, 'srgb-linear')
            uniforms.tip.value.setStyle(colors.tip, 'srgb-linear')
            uniforms.invert.value = colors.dark ? 1 : 0
            uniforms.scan.value = state.scan
            uniforms.gap.value = gap
            uniforms.thin.value = thin * scale
            uniforms.thick.value = thick * scale
        })
        renderer.clear()
        renderer.render(inside, camera)
        renderer.clearDepth()
        renderer.render(brain, camera)
    }

    function tick(now) {
        frame = 0
        let moving = false
        if (state.scan < SCAN_TO) {
            state.started = state.started || now
            const p = Math.min(1, (now - state.started) / SCAN_MS)
            const eased = p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2
            state.scan = SCAN_FROM + eased * (SCAN_TO - SCAN_FROM)
            moving = true
        }
        const [turn, tilt] = [state.toYaw - state.yaw, state.toPitch - state.pitch]
        if (Math.abs(turn) + Math.abs(tilt) > 0.0004) {
            const share = 1 - Math.exp(-Math.min(0.1, (now - (state.last || now - 16)) / 1000) * 4)
            state.yaw += turn * share
            state.pitch += tilt * share
            moving = true
        }
        state.last = moving ? now : 0
        draw()
        if (moving) request()
    }
    function request() {
        if (!frame) frame = requestAnimationFrame(tick)
    }

    const observer = new ResizeObserver(() => {
        width = dom.clientWidth || 1
        height = dom.clientHeight || 1
        renderer.setSize(width, height, false)
        draw()
        request()
    })
    observer.observe(dom)

    return {
        paint(next) {
            colors = next
            request()
        },
        look(turn, tilt) {
            state.toYaw = VIEW.yaw + turn
            state.toPitch = VIEW.pitch + tilt
            request()
        },
        dispose() {
            observer.disconnect()
            cancelAnimationFrame(frame)
            materials.forEach(material => material.dispose())
            Object.values(geometries).forEach(geometry => geometry.dispose())
            renderer.dispose()
            renderer.forceContextLoss()
            renderer.domElement.remove()
        }
    }
}
