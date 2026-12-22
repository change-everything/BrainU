// 演示用的 3D 模型，与 phantom.js 的切片是同一个形状。真实模型由 python_server/app/surfaces.py 从 mha 提取。
const { COLORS, sample, TUMORS } = require('./phantom')

const ROWS = 120
const COLUMNS = 180

// 从 center 向各个方向找到 inside 的边界，得到一个封闭的表面
function shell(center, inside) {
    const vertices = []
    const triangles = []
    for (let row = 0; row <= ROWS; row++) {
        for (let column = 0; column <= COLUMNS; column++) {
            const polar = Math.PI * row / ROWS
            const around = 2 * Math.PI * column / COLUMNS
            // 世界坐标：x 向左、y 向上、z 向前
            const [dx, dy, dz] = [Math.sin(polar) * Math.sin(around), Math.cos(polar), Math.sin(polar) * Math.cos(around)]
            let near = 0
            let far = 130
            for (let i = 0; i < 12; i++) {
                const middle = (near + far) / 2
                if (inside(center[0] + dx * middle, center[1] - dz * middle, center[2] + dy * middle)) near = middle
                else far = middle
            }
            vertices.push(center[0] + dx * near - 119.5, center[2] + dy * near - 77, 119.5 - center[1] + dz * near)
            if (row < ROWS && column < COLUMNS) {
                const at = row * (COLUMNS + 1) + column
                const below = at + COLUMNS + 1
                triangles.push(at, below, at + 1, at + 1, below, below + 1)
            }
        }
    }
    return { vertices, triangles }
}

// 外层减去内层，内层的表面朝里
function between(outer, inner) {
    const offset = outer.vertices.length / 3
    return {
        vertices: outer.vertices.concat(inner.vertices),
        triangles: outer.triangles.concat(inner.triangles.map(index => index + offset).reverse())
    }
}

function toGlb(parts) {
    const linear = value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: parts.map((_, i) => i) }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [] }
    const buffers = []
    let length = 0
    const add = (array, accessor) => {
        json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: array.byteLength })
        json.accessors.push({ bufferView: json.accessors.length, ...accessor })
        buffers.push(Buffer.from(array.buffer))
        length += array.byteLength
        return json.accessors.length - 1
    }
    parts.forEach(({ name, color, opacity, vertices, triangles }, i) => {
        const axis = n => vertices.filter((_, at) => at % 3 === n)
        const bound = pick => [0, 1, 2].map(n => axis(n).reduce((a, b) => pick(a, b)))
        const POSITION = add(Float32Array.from(vertices), { componentType: 5126, count: vertices.length / 3, type: 'VEC3', min: bound(Math.min), max: bound(Math.max) })
        const indices = add(Uint32Array.from(triangles), { componentType: 5125, count: triangles.length, type: 'SCALAR' })
        json.nodes.push({ name, mesh: i, scale: [0.001, 0.001, 0.001] })
        json.meshes.push({ primitives: [{ attributes: { POSITION }, indices, material: i }] })
        json.materials.push({ alphaMode: opacity < 1 ? 'BLEND' : 'OPAQUE', pbrMetallicRoughness: { baseColorFactor: [...color.map(c => linear(c / 255)), opacity] } })
    })
    json.buffers = [{ byteLength: length }]
    let header = Buffer.from(JSON.stringify(json))
    header = Buffer.concat([header, Buffer.alloc((4 - header.length % 4) % 4, ' ')])
    const words = (...values) => Buffer.from(Uint32Array.from(values).buffer)
    return Buffer.concat([words(0x46546c67, 2, 28 + header.length + length, header.length, 0x4e4f534a), header, words(length, 0x004e4942), ...buffers])
}

module.exports = function surfaces(seed) {
    const tumor = TUMORS[seed % TUMORS.length]
    const center = [120 + 68 * tumor.x, 122 + 88 * tumor.y, 70 + 66 * tumor.z]
    const region = (...labels) => shell(center, (x, y, z) => labels.includes(sample(x, y, z, tumor)[1]))
    const [necrosis, core, whole] = [region(1), region(1, 4), region(1, 4, 2)]
    return toGlb([
        { name: 'necrosis', color: COLORS[1], opacity: 1, ...necrosis },
        { name: 'tumor', color: COLORS[4], opacity: 0.35, ...between(core, necrosis) },
        { name: 'edema', color: COLORS[2], opacity: 0.2, ...between(whole, core) },
        { name: 'brain', color: [205, 211, 217], opacity: 0.15, ...shell([120, 122, 70], (x, y, z) => sample(x, y, z, tumor)[0] > 0) }
    ])
}
