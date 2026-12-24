// 一个病例的四种序列和分割结果，一次读进内存，翻层、换序列都在浏览器里完成
import { rowOfAxial, SIZE } from './geometry'
import { SEQUENCES } from './sequences'
import { readFile } from '@/proto/files'

let request = null
export function loadScan() {
    request ||= Promise.all([readFile('case.json'), readFile('labels'), ...SEQUENCES.map(({ value }) => readFile(value))]).then(([info, labels, ...images]) => {
        const { box, stats } = JSON.parse(new TextDecoder().decode(info))
        return { ...box, stats: prepare(stats), labels, images: Object.fromEntries(SEQUENCES.map(({ value }, i) => [value, images[i]])) }
    })
    return request
}

// 切出一层，补到 240 × 240
export function cut({ low: [left, front, foot], size: [width, height, depth] }, data, plane, index) {
    const out = new Uint8Array(SIZE * SIZE)
    if (plane === 'se') {
        const z = index - foot
        if (z < 0 || z >= depth) return out
        for (let y = 0; y < height; y++) {
            const from = (z * height + y) * width
            out.set(data.subarray(from, from + width), (y + front) * SIZE + left)
        }
        return out
    }
    const side = plane === 'seSide'
    const fixed = index - (side ? left : front)
    if (fixed < 0 || fixed >= (side ? width : height)) return out
    for (let z = 0; z < depth; z++) {
        const row = rowOfAxial(z + foot) * SIZE
        if (side) for (let y = 0; y < height; y++) out[row + y + front] = data[(z * height + y) * width + fixed]
        else {
            const from = (z * height + fixed) * width
            out.set(data.subarray(from, from + width), row + left)
        }
    }
    return out
}

const sum = list => list.reduce((a, b) => a + b, 0)
function prepare({ volumes, planes }) {
    const layers = Object.fromEntries(Object.entries(planes).map(([plane, { brain, edema, tumor, necrosis }]) => {
        const core = tumor.map((value, i) => value + necrosis[i])
        const whole = core.map((value, i) => value + edema[i])
        const limit = Math.max(...brain) * 0.02
        return [plane, {
            brain: [brain.findIndex(value => value > limit), brain.findLastIndex(value => value > limit)],
            whole: range(whole), core: range(core), peak: whole.indexOf(Math.max(...whole)), corePeak: core.indexOf(Math.max(...core))
        }]
    }))
    return { volumes, total: sum(Object.values(volumes)), layers }
}
const range = list => {
    const first = list.findIndex(value => value > 0)
    return first < 0 ? null : [first, list.findLastIndex(value => value > 0)]
}
