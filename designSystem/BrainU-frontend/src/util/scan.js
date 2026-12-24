// 一个病例的影像和分割结果，读进内存后翻层、换序列都在浏览器里完成。
// 影像块的格式是 { low, size, data }：第一个体素在 240 × 240 × 155 里的位置、大小、每个体素 1 字节，依次按 z、y、x 排列
import { getScan, getVolume } from '@/api/segment'
import { DEPTH, rowOfAxial, SIZE } from './geometry'

const WHOLE = SIZE * SIZE * DEPTH
const HEADER = 12 // 字节

let latest = { base: '', requests: {} }

// 只保留最近一个病例。失败的不保留，下次重新读取
function once(base, key, load) {
    if (latest.base !== base) latest = { base, requests: {} }
    const { requests } = latest
    if (!requests[key]) {
        requests[key] = load()
        requests[key].catch(() => { delete requests[key] })
    }
    return requests[key]
}

// Flair 和分割结果，格式见 python_server/app/scan.py
export function loadScan(base) {
    return once(base, 'scan', async () => {
        const buffer = await (await getScan(base)).arrayBuffer()
        if (buffer.byteLength !== 2 * WHOLE) throw new Error('影像不完整')
        const box = start => ({ low: [0, 0, 0], size: [SIZE, SIZE, DEPTH], data: new Uint8Array(buffer, start, WHOLE) })
        return { image: box(0), labels: box(WHOLE) }
    })
}

// 其他序列已经裁掉四周的空白，格式见 python_server/app/volume.py。fields 是 3D 用的各区域范围
async function readVolume(base, modal) {
    const buffer = await (await getVolume(base, modal)).arrayBuffer()
    const [x, y, z, ...low] = new Int16Array(buffer, 0, HEADER / 2)
    const count = x * y * z
    if (buffer.byteLength !== HEADER + 5 * count) throw new Error('影像不完整')
    return { low, size: [x, y, z], data: new Uint8Array(buffer, HEADER, count), fields: new Uint8Array(buffer, HEADER + count, 4 * count) }
}

export const VOLUME_MODAL = 'T1c' // 3D 用的序列，它通常三个方向都清楚，脑沟最分明

export function loadVolume(base) {
    return once(base, VOLUME_MODAL, () => readVolume(base, VOLUME_MODAL))
}

export function loadImage(base, modal) {
    if (modal === 'Flair') return loadScan(base).then(({ image }) => image)
    if (modal === VOLUME_MODAL) return loadVolume(base)
    return once(base, modal, async () => {
        const { low, size, data } = await readVolume(base, modal)
        return { low, size, data: data.slice() } // 另存一份，不占着用不到的范围数据
    })
}

// 切出一层，补到 240 × 240。冠状位和矢状位头顶朝上
export function cut({ low: [left, front, foot], size: [width, height, depth], data }, plane, index) {
    const out = new Uint8Array(SIZE * SIZE)
    if (plane === 'se') {
        const z = index - foot
        if (z < 0 || z >= depth) return out
        copy(out, front * SIZE, data, z * height * width, height, width, left)
        return out
    }
    const side = plane === 'seSide'
    const fixed = index - (side ? left : front)
    if (fixed < 0 || fixed >= (side ? width : height)) return out
    for (let z = 0; z < depth; z++) {
        const row = rowOfAxial(z + foot) * SIZE
        if (side) for (let y = Math.max(0, -front); y < Math.min(height, SIZE - front); y++) out[row + y + front] = data[(z * height + y) * width + fixed]
        else copy(out, row, data, (z * height + fixed) * width, 1, width, left)
    }
    return out
}

// 裁剪后四周会留几层空的，所以影像块可能超出 240 的范围，超出的部分不要
function copy(out, start, data, from, rows, width, left) {
    const skip = Math.max(0, -left)
    const length = Math.min(width, SIZE - left)
    for (let y = 0; y < rows; y++) {
        const at = start + y * SIZE
        if (at < 0 || at >= out.length) continue
        out.set(data.subarray(from + y * width + skip, from + y * width + length), at + left + skip)
    }
}

// 默认的窗宽窗位：下限是脑组织亮度中位数的几成，上限是 99% 处亮度的几倍。用三个真实病例定的
const WINDOWS = { T1: [0.17, 1.21], T1c: [0.13, 1.1], T2: [0.04, 0.98], Flair: [0.14, 1] }

export function windowOf(modal, { data }) {
    const counts = new Uint32Array(256)
    for (let i = 0; i < data.length; i++) counts[data[i]]++
    counts[0] = 0
    const mean = counts.reduce((sum, count, value) => sum + count * value, 0) / Math.max(1, counts.reduce((a, b) => a + b, 0))
    counts.fill(0, 0, Math.floor(mean / 2)) // 去掉脑脊液和边缘的暗处
    const total = counts.reduce((a, b) => a + b, 0)
    const at = share => {
        let passed = 0
        return Math.max(0, counts.findIndex(count => (passed += count) > total * share))
    }
    const [low, high] = [at(0.5) * WINDOWS[modal][0], (at(0.99) || 255) * WINDOWS[modal][1]]
    return { width: Math.round(high - low), level: Math.round((high + low) / 2) }
}
