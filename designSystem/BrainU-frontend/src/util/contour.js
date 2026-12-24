// 把一个区域描成平滑的轮廓（marching squares），坐标单位是影像的像素
import { SIZE } from './geometry'

const SEGMENTS = {
    1: ['bl'], 2: ['rb'], 3: ['rl'], 4: ['tr'], 5: ['tl', 'br'], 6: ['tb'], 7: ['tl'],
    8: ['lt'], 9: ['bt'], 10: ['lb', 'rt'], 11: ['rt'], 12: ['lr'], 13: ['br'], 14: ['lb']
}

export function contours(labels, wanted) {
    const width = SIZE + 2
    const at = (column, row) => (column < 0 || row < 0 || column >= SIZE || row >= SIZE ? 0 : +wanted[labels[row * SIZE + column]])
    let [left, top, right, bottom] = [SIZE, SIZE, -1, -1]
    for (let i = 0; i < labels.length; i++) {
        if (!wanted[labels[i]]) continue
        const column = i % SIZE
        const row = (i - column) / SIZE
        if (column < left) left = column
        if (column > right) right = column
        if (row < top) top = row
        if (row > bottom) bottom = row
    }
    if (right < 0) return []
    const field = new Float32Array(width * width)
    const blur = [0.125, 0.75, 0.125]
    for (let row = top - 1; row <= bottom + 1; row++) {
        for (let column = left - 1; column <= right + 1; column++) {
            let value = 0
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) value += blur[dy + 1] * blur[dx + 1] * at(column + dx, row + dy)
            field[(row + 1) * width + column + 1] = value
        }
    }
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
                points.set(start, [x - 0.5, y - 0.5])
            }
        }
    }
    const loops = []
    for (const start of points.keys()) {
        if (!next.has(start)) continue
        const loop = []
        for (let point = start; next.has(point);) {
            loop.push(points.get(point))
            const following = next.get(point)
            next.delete(point)
            point = following
        }
        loops.push(relax(loop))
    }
    return loops
}

// 去掉体素的台阶。每个点只向相邻点靠拢一点，边界移动不到半个体素；很小的病灶不处理，免得缩小
function relax(loop) {
    if (loop.length < 14) return loop
    for (let pass = 0; pass < 3; pass++) {
        const from = loop
        loop = from.map(([x, y], i) => {
            const [ax, ay] = from[(i || from.length) - 1]
            const [bx, by] = from[(i + 1) % from.length]
            return [x / 2 + (ax + bx) / 4, y / 2 + (ay + by) / 4]
        })
    }
    return loop
}

export function pathOf(...groups) {
    const path = new Path2D()
    groups.flat().forEach(loop => {
        loop.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)))
        path.closePath()
    })
    return path
}
