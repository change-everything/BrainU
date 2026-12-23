// 演示用的整个影像和列表里的一层，由 phantom.js 算出来。格式见 python_server/app/scan.py。
import zlib from 'node:zlib'
import { sample, TUMORS } from './phantom.js'

const SIZE = 240
const DEPTH = 155
const LAYER = SIZE * SIZE
const cache = new Map()

export default function scan(seed) {
    const key = seed % TUMORS.length
    if (!cache.has(key)) cache.set(key, build(TUMORS[key]))
    return cache.get(key)
}

function build(tumor) {
    const gray = Buffer.alloc(DEPTH * LAYER)
    const labels = Buffer.alloc(DEPTH * LAYER)
    const areas = new Array(DEPTH).fill(0)
    for (let z = 0, i = 0; z < DEPTH; z++) {
        for (let y = 0; y < SIZE; y++) {
            for (let x = 0; x < SIZE; x++, i++) {
                const [value, label] = sample(x, y, z, tumor)
                gray[i] = value * 255
                labels[i] = label
                if (label) areas[z]++
            }
        }
    }
    const layer = areas.indexOf(Math.max(...areas))
    const pack = (from, to) => zlib.gzipSync(Buffer.concat([gray, labels].map(data => data.subarray(from * LAYER, to * LAYER))), { level: 1 })
    return { whole: pack(0, DEPTH), thumbnail: pack(layer, layer + 1) }
}
