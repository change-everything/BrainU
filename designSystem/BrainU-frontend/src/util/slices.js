import { getScan, getThumbnail } from '@/api/segment'
import { DEPTH, PAD, rowOfAxial, SIZE } from './geometry'

// 整个影像一次读进内存，每一层都在这里切出来，翻层不再请求服务器。
// 格式见 python_server/app/scan.py：先是每个体素 1 字节的灰度，接着每个体素 1 字节的标签，依次按 z、y、x 排列。
const LAYER = SIZE * SIZE
const NAMES = [null, 'necrosis', 'edema', 'tumor', 'tumor'] // 标签对应的区域
const COLORS = [null, [255, 69, 0], [127, 255, 0], [240, 230, 140], [240, 230, 140]] // 下载的图片里用的颜色，与 storage.py 的 LABEL_COLORS 一致

const KEEP = 60
const thumbnails = new Map()
let latest = { base: '', request: null }

async function read(request, depth) {
    const buffer = await (await request).arrayBuffer()
    if (buffer.byteLength !== 2 * depth * LAYER) throw new Error('影像不完整')
    return { gray: new Uint8Array(buffer, 0, depth * LAYER), labels: new Uint8Array(buffer, depth * LAYER) }
}

// 只保留最近一个病例，病例页和全屏阅片的三个方向共用
export function loadScan(base) {
    if (latest.base !== base) {
        const mine = latest = { base, request: read(getScan(base), DEPTH) }
        mine.request.catch(() => { if (latest === mine) latest = { base: '', request: null } }) // 失败的不保留，下次重新读取
    }
    return latest.request
}

// 只有肿瘤最大的一层轴位，给病例列表用
export function loadThumbnail(base) {
    const request = thumbnails.get(base) || read(getThumbnail(base), 1)
    request.catch(() => thumbnails.delete(base))
    thumbnails.delete(base)
    thumbnails.set(base, request)
    if (thumbnails.size > KEEP) thumbnails.delete(thumbnails.keys().next().value)
    return request
}

// 切出一层。冠状位和矢状位上下留空补到 240 行，头顶朝上
export function cut(scan, plane, index) {
    if (plane === 'se') {
        const part = data => data.subarray(index * LAYER, (index + 1) * LAYER)
        return { gray: part(scan.gray), labels: part(scan.labels) }
    }
    const slice = { gray: new Uint8Array(LAYER), labels: new Uint8Array(LAYER) }
    const [start, step] = plane === 'seFont' ? [index * SIZE, 1] : [index, SIZE]
    for (let row = PAD, i = row * SIZE; row < PAD + DEPTH; row++) {
        for (let column = 0, from = rowOfAxial(row) * LAYER + start; column < SIZE; column++, i++, from += step) {
            slice.gray[i] = scan.gray[from]
            slice.labels[i] = scan.labels[from]
        }
    }
    return slice
}

// painted 为 true 时把分割结果涂在影像上
export function draw(canvas, { gray, labels }, painted) {
    canvas.width = canvas.height = SIZE
    const context = canvas.getContext('2d')
    const image = context.createImageData(SIZE, SIZE)
    for (let i = 0; i < LAYER; i++) {
        const color = painted && COLORS[labels[i]]
        for (let c = 0; c < 3; c++) image.data[i * 4 + c] = color ? color[c] : gray[i]
        image.data[i * 4 + 3] = 255
    }
    context.putImageData(image, 0, 0)
}

export async function slicePng(base, plane, index, painted) {
    const canvas = document.createElement('canvas')
    draw(canvas, cut(await loadScan(base), plane, index), painted)
    const file = await new Promise(resolve => canvas.toBlob(resolve))
    if (!file) throw new Error('浏览器没有生成图片，请重试')
    return file
}

// 各区域的轮廓，键是区域名称，没有的区域不出现
export function outlines({ labels }) {
    const masks = {}
    for (let i = 0; i < LAYER; i++) {
        const name = NAMES[labels[i]]
        if (name) (masks[name] || (masks[name] = new Uint8Array(LAYER)))[i] = 1
    }
    return Object.fromEntries(Object.entries(masks).map(([name, mask]) => [name, outline(mask)]))
}

// 把一个区域描成轮廓（marching squares）。先和相邻像素稍微平均，去掉锯齿；中心的权重大于一半，单个像素的病灶也不会消失
function outline(mask) {
    const width = SIZE + 2 // 外面补一圈空的，保证轮廓封闭
    const field = new Float32Array(width * width)
    const at = (column, row) => (column < 0 || row < 0 || column >= SIZE || row >= SIZE ? 0 : mask[row * SIZE + column])
    let [left, top, right, bottom] = [SIZE, SIZE, -1, -1]
    for (let i = 0; i < mask.length; i++) {
        if (!mask[i]) continue
        const column = i % SIZE
        const row = (i - column) / SIZE
        left = Math.min(left, column)
        right = Math.max(right, column)
        top = Math.min(top, row)
        bottom = Math.max(bottom, row)
    }
    if (right < 0) return ''
    const blur = [0.125, 0.75, 0.125]
    for (let row = top - 1; row <= bottom + 1; row++) {
        for (let column = left - 1; column <= right + 1; column++) {
            let value = 0
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) value += blur[dy + 1] * blur[dx + 1] * at(column + dx, row + dy)
            field[(row + 1) * width + column + 1] = value
        }
    }

    // 每个小格最多两段线，按起点存起来，最后首尾相接。区域始终在前进方向的左边
    const next = new Map()
    const points = new Map()
    const cross = (a, b) => (0.5 - a) / (b - a)
    for (let row = Math.max(0, top - 1); row <= Math.min(SIZE, bottom + 1); row++) {
        for (let column = Math.max(0, left - 1); column <= Math.min(SIZE, right + 1); column++) {
            const i = row * width + column
            const [tl, tr, bl, br] = [field[i], field[i + 1], field[i + width], field[i + width + 1]]
            const kind = (tl > 0.5) << 3 | (tr > 0.5) << 2 | (br > 0.5) << 1 | (bl > 0.5)
            if (kind === 0 || kind === 15) continue
            const ends = {
                t: () => [i * 2, column + cross(tl, tr), row],
                b: () => [(i + width) * 2, column + cross(bl, br), row + 1],
                l: () => [i * 2 + 1, column, row + cross(tl, bl)],
                r: () => [(i + 1) * 2 + 1, column + 1, row + cross(tr, br)]
            }
            for (const [from, to] of SEGMENTS[kind]) {
                const [start, x, y] = ends[from]()
                next.set(start, ends[to]()[0])
                points.set(start, [x, y])
            }
        }
    }
    let path = ''
    for (const start of points.keys()) {
        if (!next.has(start)) continue
        let command = 'M'
        for (let point = start; next.has(point);) {
            const [x, y] = points.get(point)
            path += command + (x - 0.5).toFixed(2) + ' ' + (y - 0.5).toFixed(2) // 像素中心在 .5 处，补的一圈又占去 1
            command = 'L'
            const following = next.get(point)
            next.delete(point)
            point = following
        }
        path += 'Z'
    }
    return path
}

// 键是四角是否在区域内（左上 8、右上 4、右下 2、左下 1），值是线段从哪条边到哪条边
const SEGMENTS = {
    1: ['bl'], 2: ['rb'], 3: ['rl'], 4: ['tr'], 5: ['tl', 'br'], 6: ['tb'], 7: ['tl'],
    8: ['lt'], 9: ['bt'], 10: ['lb', 'rt'], 11: ['rt'], 12: ['lr'], 13: ['br'], 14: ['lb']
}
