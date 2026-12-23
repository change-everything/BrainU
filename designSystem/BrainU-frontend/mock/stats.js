// 演示用的体积和每层面积，与 phantom.js 的切片是同一个形状。真实数据由 python_server/app/stats.py 从 mha 数出来。
import { sample, TUMORS } from './phantom.js'

const COUNTS = { se: 155, seFont: 240, seSide: 240 }
const NAMES = { 1: 'necrosis', 2: 'edema', 3: 'tumor', 4: 'tumor' }
const STEP = 2 // 每个方向隔一个体素取一个，够画图用
const cache = new Map()

export default function stats(seed) {
    const key = seed % TUMORS.length
    if (!cache.has(key)) cache.set(key, count(TUMORS[key]))
    return cache.get(key)
}

function count(tumor) {
    const volumes = { edema: 0, tumor: 0, necrosis: 0 }
    const planes = Object.fromEntries(Object.entries(COUNTS).map(([view, length]) =>
        [view, Object.fromEntries(['brain', 'edema', 'tumor', 'necrosis'].map(name => [name, new Array(length).fill(0)]))]))
    const add = (name, z, y, x) => {
        planes.se[name][z] += STEP ** 2 / 100
        planes.seFont[name][y] += STEP ** 2 / 100
        planes.seSide[name][x] += STEP ** 2 / 100
    }
    for (let z = 0; z < COUNTS.se; z += STEP) {
        for (let y = 0; y < 240; y += STEP) {
            for (let x = 0; x < 240; x += STEP) {
                const [value, label] = sample(x, y, z, tumor)
                if (!value) continue
                add('brain', z, y, x)
                if (!label) continue
                add(NAMES[label], z, y, x)
                volumes[NAMES[label]] += STEP ** 3 / 1000
            }
        }
    }
    // 跳过的层取前后两层的平均
    Object.values(planes).forEach(plane => Object.values(plane).forEach(areas => {
        for (let i = 1; i < areas.length; i += STEP) areas[i] = (areas[i - 1] + (areas[i + 1] ?? areas[i - 1])) / 2
    }))
    return { volumes, planes }
}
