import { sliceUrl } from '@/api/segment'
import { SIZE } from './geometry'

// 后端把分割结果直接涂在切片上，颜色见 storage.py 的 LABEL_COLORS。影像本身是灰色的，
// 所以能按颜色还原出每个区域，再用界面的颜色画成轮廓，不挡住下面的影像。
const COLORS = [['necrosis', 255, 69, 0], ['edema', 127, 255, 0], ['tumor', 240, 230, 140]]

const KEEP = 48
const cache = new Map()

function loadImage(url) {
    return new Promise((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = () => reject(Object.assign(new Error('这一层没有加载出来'), { url }))
        image.src = url
    })
}

export function pixelsOf(image) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(image, 0, 0, SIZE, SIZE)
    return context.getImageData(0, 0, SIZE, SIZE)
}

function masksOf(image) {
    const { data } = pixelsOf(image)
    const masks = {}
    for (let i = 0; i < SIZE * SIZE; i++) {
        const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]
        if (Math.max(r, g, b) - Math.min(r, g, b) < 24) continue
        let name = ''
        let best = Infinity
        for (const [region, red, green, blue] of COLORS) {
            const distance = (r - red) ** 2 + (g - green) ** 2 + (b - blue) ** 2
            if (distance < best) [name, best] = [region, distance]
        }
        const mask = masks[name] || (masks[name] = new Uint8Array(SIZE * SIZE))
        mask[i] = 1
    }
    return masks
}

// 把一个区域描成轮廓（marching squares）。先和相邻像素稍微平均，去掉锯齿；中心的权重大于一半，单个像素的病灶也不会消失
export function outline(mask) {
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

// 一层切片：原始影像的地址和各区域的轮廓
export function loadSlice(base, plane, index) {
    const key = `${base}/${plane}/${index}`
    let request = cache.get(key)
    if (!request) {
        const original = sliceUrl(base, plane, index, true)
        request = Promise.all([loadImage(original), loadImage(sliceUrl(base, plane, index))]).then(([image, painted]) => {
            const paths = {}
            Object.entries(masksOf(painted)).forEach(([name, mask]) => { paths[name] = outline(mask) })
            return { key, url: original, image, paths }
        })
        request.catch(() => cache.delete(key)) // 失败的不保留，翻到这一层时重新读取
    }
    cache.delete(key)
    cache.set(key, request)
    if (cache.size > KEEP) cache.delete(cache.keys().next().value)
    return request
}
