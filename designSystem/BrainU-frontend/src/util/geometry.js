// 三个方向切片之间的换算。体数据 x 向左、y 向后、z 向上，大小 240 × 240 × 155。
// 冠状位和矢状位上下补零到 240 行再上下翻转，所以图像第 r 行对应 z = 239 - 42 - r。
export const SIZE = 240
export const DEPTH = 155
export const PAD = 42

// edges 依次是图像的上、右、下、左对应患者的哪个方向
export const PLANES = {
    se: { key: 'se', name: '轴位', count: DEPTH, edges: ['前', '左', '后', '右'], ends: ['脚侧', '头侧'] },
    seSide: { key: 'seSide', name: '矢状位', count: SIZE, edges: ['上', '后', '下', '前'], ends: ['右侧', '左侧'] },
    seFont: { key: 'seFont', name: '冠状位', count: SIZE, edges: ['上', '左', '下', '右'], ends: ['前侧', '后侧'] }
}

export const rowOfAxial = z => SIZE - 1 - PAD - z
const clamp = (value, max) => Math.min(max, Math.max(0, value))

// position = { se: z, seSide: x, seFont: y }，返回某个方向上十字线在图像里的像素位置
export function crosshair(key, position) {
    if (key === 'se') return { x: position.seSide + 0.5, y: position.seFont + 0.5 }
    return { x: (key === 'seSide' ? position.seFont : position.seSide) + 0.5, y: rowOfAxial(position.se) + 0.5 }
}

// 在某个方向的图像上点选一个像素，返回另外两个方向应跳到的层
export function locate(key, { x, y }) {
    const column = clamp(Math.floor(x), SIZE - 1)
    const row = clamp(Math.floor(y), SIZE - 1)
    if (key === 'se') return { seSide: column, seFont: row }
    const se = clamp(rowOfAxial(row), DEPTH - 1)
    return key === 'seSide' ? { seFont: column, se } : { seSide: column, se }
}

const MARGIN = 7

// 图像里脑所在的方形范围。三个方向用同样的边长，脑的大小看起来才一致
export function frames(stats) {
    const whole = { x: 0, y: 0, side: SIZE }
    if (!stats) return { se: whole, seSide: whole, seFont: whole }
    const { se: { brain: z }, seSide: { brain: x }, seFont: { brain: y } } = stats.layers
    const side = Math.min(SIZE, Math.max(x[1] - x[0], y[1] - y[0], z[1] - z[0]) + 1 + 2 * MARGIN)
    const box = (columns, rows) => ({ x: (columns[0] + columns[1] + 1 - side) / 2, y: (rows[0] + rows[1] + 1 - side) / 2, side })
    const upright = [rowOfAxial(z[1]), rowOfAxial(z[0])]
    return { se: box(x, y), seSide: box(y, upright), seFont: box(x, upright) }
}
