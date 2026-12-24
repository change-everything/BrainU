// 原型的影像。打包后内嵌在网页里，开发时从 public/demo 读取
import { SEQUENCES } from '@/util/sequences'

const cache = new Map()
export function readFile(name) {
    if (!cache.has(name)) cache.set(name, load(name))
    return cache.get(name)
}

async function unzip(blob) {
    return new Uint8Array(await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}

async function load(name) {
    const inline = document.getElementById('file-' + name)
    if (inline) {
        const text = atob(inline.textContent.trim())
        inline.remove()
        const bytes = new Uint8Array(text.length)
        for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
        const data = await unzip(new Blob([bytes]))
        if (name === 'volume') return rebuild(data)
        if (SEQUENCES.some(({ value }) => value === name)) restore(data, ...(await boxOf()).size)
        return data
    }
    const plain = name.endsWith('.json')
    const response = await fetch(`/demo/${name}${plain ? '' : '.gz'}`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    return bytes[0] === 0x1f && bytes[1] === 0x8b ? unzip(new Blob([bytes])) : bytes
}

const boxOf = () => readFile('case.json').then(info => JSON.parse(new TextDecoder().decode(info)).box)

// 内嵌的影像存的是和预测值的差，压缩后更小。预测值由左、上、左上三个体素推出，无损还原
function restore(data, width, height, depth) {
    for (let z = 0, i = 0; z < depth; z++) {
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++, i++) {
                const left = x ? data[i - 1] : 0
                const up = y ? data[i - width] : 0
                const guess = left + up - (x && y ? data[i - width - 1] : 0)
                const [low, high] = left < up ? [left, up] : [up, left]
                data[i] += guess < low ? low : guess > high ? high : guess
            }
        }
    }
}

// 3D 用的影像就是 T1c 调了亮度，不重复存。文件里只有范围：依次是坏死、肿瘤、水肿、脑
async function rebuild(data) {
    const [image, { low, size }] = await Promise.all([readFile('T1c'), boxOf()])
    const head = new DataView(data.buffer)
    const [width, height, depth, ...from] = Array.from({ length: 6 }, (_, i) => head.getInt16(i * 2, true))
    const ratio = head.getFloat32(12, true)
    const count = width * height * depth
    const planes = [0, 1, 2, 3].map(i => data.subarray(16 + i * count, 16 + (i + 1) * count))
    restore(planes[3], width, height, depth)
    const out = new Uint8Array(12 + 5 * count)
    out.set(data.subarray(0, 12))
    for (let z = 0; z < size[2]; z++) {
        for (let y = 0; y < size[1]; y++) {
            let source = (z * size[1] + y) * size[0]
            let target = 12 + ((z + low[2] - from[2]) * height + y + low[1] - from[1]) * width + low[0] - from[0]
            for (let x = 0; x < size[0]; x++) out[target++] = Math.min(255, Math.round(image[source++] * ratio))
        }
    }
    for (let i = 0, at = 12 + count; i < count; i++) for (let k = 0; k < 4; k++) out[at++] = planes[k][i]
    return out
}
