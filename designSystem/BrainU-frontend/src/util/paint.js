// 画一层影像：灰度、区域底色、轮廓、定位线，全部画在一张画布上
import { contours, pathOf } from './contour'
import { SIZE } from './geometry'
import { css, REGIONS } from './regions'

const LABEL = Object.fromEntries(REGIONS.map(region => [region.key, region.label]))
const only = (...keys) => [0, 1, 2, 3, 4].map(label => keys.some(key => LABEL[key] === label || (key === 'tumor' && label === 3)))

// 两条边界一层套一层：外面是整个病灶，里面是强化和坏死合起来的肿瘤核心。相邻区域共用的边界只描一次
export function shapesOf(labels, show) {
    const whole = show.edema ? contours(labels, only(...['edema', 'tumor', 'necrosis'].filter(key => key === 'edema' || show[key]))) : []
    const core = show.tumor ? contours(labels, only('tumor', ...(show.necrosis ? ['necrosis'] : []))) : []
    const necrosis = show.necrosis ? contours(labels, only('necrosis')) : []
    const inside = show.tumor ? core : necrosis
    return {
        fills: { edema: show.edema && pathOf(whole, inside), tumor: show.tumor && pathOf(core, necrosis), necrosis: show.necrosis && pathOf(necrosis) },
        lines: { edema: show.edema && pathOf(whole), tumor: show.tumor && pathOf(core), necrosis: show.necrosis && !show.tumor && pathOf(necrosis) }
    }
}

const small = document.createElement('canvas')
small.width = small.height = SIZE
const pen = small.getContext('2d', { willReadFrequently: true })
const pixels = pen.createImageData(SIZE, SIZE)
const words = new Uint32Array(pixels.data.buffer)

// size 只在导出图片时用，画布不在页面上
export function paint(canvas, { gray, shapes, frame, opacity, tone, cross, line = 1.6, size }) {
    const ratio = size ? 2 : Math.min(window.devicePixelRatio || 1, 2)
    const width = size || Math.round(canvas.clientWidth * ratio)
    const height = size || Math.round(canvas.clientHeight * ratio)
    if (!width || !height) return
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
    const context = canvas.getContext('2d')
    const table = new Uint32Array(256)
    for (let i = 0; i < 256; i++) {
        const value = Math.max(0, Math.min(255, Math.round((i - tone.level + tone.width / 2) / tone.width * 255)))
        table[i] = 0xff000000 | value << 16 | value << 8 | value
    }
    for (let i = 0; i < words.length; i++) words[i] = table[gray[i]]
    pen.putImageData(pixels, 0, 0)

    const scale = Math.min(width, height) / frame.side
    const left = width / 2 - (frame.x + frame.side / 2) * scale
    const top = height / 2 - (frame.y + frame.side / 2) * scale
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.globalCompositeOperation = 'source-over'
    context.fillStyle = '#000'
    context.fillRect(0, 0, width, height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(small, left, top, SIZE * scale, SIZE * scale)

    context.setTransform(scale, 0, 0, scale, left, top)
    if (opacity > 0) {
        // 先乘再加：影像的明暗原样保留，只是换了颜色，不会像盖了一层雾
        REGIONS.forEach(({ key, rgb, strength, lift }) => {
            const path = shapes.fills[key]
            if (!path) return
            const amount = Math.min(1, strength * opacity)
            context.globalCompositeOperation = 'multiply'
            context.fillStyle = css(rgb.map(c => 1 - amount + amount * (1 - lift) * c))
            context.fill(path, 'evenodd')
            context.globalCompositeOperation = 'lighter'
            context.fillStyle = css(rgb.map(c => amount * lift * c))
            context.fill(path, 'evenodd')
        })
        context.globalCompositeOperation = 'source-over'
        context.lineJoin = 'round'
        context.lineWidth = line * ratio / scale
        ;['edema', 'necrosis', 'tumor'].forEach(key => {
            if (!shapes.lines[key]) return
            context.strokeStyle = css(REGIONS.find(region => region.key === key).rgb)
            context.stroke(shapes.lines[key])
        })
    }
    if (cross) {
        context.setTransform(1, 0, 0, 1, 0, 0)
        const x = Math.round(left + cross.x * scale) + 0.5
        const y = Math.round(top + cross.y * scale) + 0.5
        const gap = Math.min(width, height) * 0.06
        context.strokeStyle = 'rgba(255, 255, 255, .34)'
        context.lineWidth = Math.max(1, ratio / 1.5)
        context.beginPath()
        ;[[0, y, x - gap, y], [x + gap, y, width, y], [x, 0, x, y - gap], [x, y + gap, x, height]].forEach(([x1, y1, x2, y2]) => { context.moveTo(x1, y1); context.lineTo(x2, y2) })
        context.stroke()
    }
}
