// 演示用的 3D 影像，与 phantom.js 是同一个形状，四种影像相同。格式见 python_server/app/volume.py。
import zlib from 'node:zlib'
import { sample, TUMORS } from './phantom.js'

const LOW = [48, 30, 1] // 模拟的脑所在的范围，四周留几层空的
const SIZE = [144, 184, 139]
const FIELD = { 1: 0, 3: 1, 4: 1, 2: 2 } // 标签对应坏死、肿瘤、水肿中的哪一个
const cache = new Map()

export default function volume(seed) {
    const key = seed % TUMORS.length
    if (!cache.has(key)) cache.set(key, build(TUMORS[key]))
    return cache.get(key)
}

function build(tumor) {
    const [width, height, depth] = SIZE
    const count = width * height * depth
    const image = Buffer.alloc(count)
    const fields = Buffer.alloc(4 * count)
    for (let z = 0, i = 0; z < depth; z++) {
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++, i++) {
                const [value, label] = sample(x + LOW[0], y + LOW[1], z + LOW[2], tumor)
                image[i] = value * 255
                if (label) fields[4 * i + FIELD[label]] = 255
                if (label || value > 0.17) fields[4 * i + 3] = 255
            }
        }
    }
    // 每个方向和相邻的体素平均一次，表面才不会一格一格的
    for (const step of [4, 4 * width, 4 * width * height]) {
        const before = Buffer.from(fields)
        for (let i = step; i < fields.length - step; i++) fields[i] = (before[i - step] + 2 * before[i] + before[i + step]) / 4
    }
    return zlib.gzipSync(Buffer.concat([Buffer.from(Int16Array.from([...SIZE, ...LOW]).buffer), image, fields]), { level: 1 })
}
