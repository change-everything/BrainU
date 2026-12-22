// 三个方向切片之间的换算。体数据 x 向左、y 向后、z 向上，大小 240 × 240 × 155。
// 后端把冠状位和矢状位上下补零到 240 行再上下翻转，所以图像第 r 行对应 z = 239 - 42 - r。
export const SIZE = 240
export const DEPTH = 155
export const PAD = 42

export const PLANES = {
    se: { key: 'se', name: '轴位', count: DEPTH, orientation: { top: 'A', right: 'L', bottom: 'P', left: 'R' } },
    seSide: { key: 'seSide', name: '矢状位', count: SIZE, orientation: { top: 'S', right: 'P', bottom: 'I', left: 'A' } },
    seFont: { key: 'seFont', name: '冠状位', count: SIZE, orientation: { top: 'S', right: 'L', bottom: 'I', left: 'R' } }
}

const rowOfAxial = z => SIZE - 1 - PAD - z
const percent = pixel => (pixel + 0.5) / SIZE * 100
const clamp = (value, max) => Math.min(max, Math.max(0, value))

// position = { se: z, seSide: x, seFont: y }，返回某个方向上十字线的百分比位置
export function crosshair(key, position) {
    if (key === 'se') return { x: percent(position.seSide), y: percent(position.seFont) }
    return { x: percent(key === 'seSide' ? position.seFont : position.seSide), y: percent(rowOfAxial(position.se)) }
}

// 在某个方向的图像上点选一个位置（0 到 1），返回另外两个方向应跳到的层
export function locate(key, point) {
    const column = clamp(Math.floor(point.x * SIZE), SIZE - 1)
    const row = clamp(Math.floor(point.y * SIZE), SIZE - 1)
    if (key === 'se') return { seSide: column, seFont: row }
    const se = clamp(rowOfAxial(row), DEPTH - 1)
    return key === 'seSide' ? { seFont: column, se } : { seSide: column, se }
}
