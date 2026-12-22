// 生成一个模拟脑部 MRI 的切片，只用于界面预览，不是真实影像。
const zlib = require('zlib')

const SIZE = 240
const PAD = 42 // 与后端一致：冠状位、矢状位上下补零到 240
const COLORS = { 1: [255, 69, 0], 2: [127, 255, 0], 3: [240, 230, 140], 4: [240, 230, 140] }
const TUMORS = [
    { x: -0.42, y: -0.3, z: 0.18, r: 0.4 },
    { x: 0.4, y: 0.1, z: 0.3, r: 0.34 },
    { x: 0.36, y: -0.42, z: 0.1, r: 0.3 },
    { x: -0.38, y: 0.4, z: 0.12, r: 0.36 }
]

function sample(x, y, z, tumor) {
    const px = (x - 120) / 68
    const py = (y - 122) / 88
    const pz = (z - 70) / 66
    const wave = Math.sin(9 * px + 4 * Math.sin(5 * py + 2 * pz)) + Math.sin(8 * py + 4 * Math.sin(6 * pz + 3 * px))
    const depth = 1 - Math.sqrt(px * px + py * py + pz * pz) - 0.014 * wave
    if (depth <= 0) return [0, 0]

    const folds = Math.sin(15 * px + 5 * Math.sin(7 * py)) * Math.sin(13 * py + 5 * Math.sin(8 * px + 6 * pz))
    let value = depth < 0.14 + 0.05 * wave ? 0.5 : 0.38
    if (depth < 0.24 && Math.abs(folds) < 0.13) value = 0.2
    if (Math.abs(px) < 0.014 && depth < 0.5) value = 0.14
    const vx = (Math.abs(px) - 0.13 - 0.12 * py * py) / 0.07
    const vent = vx * vx + ((py - 0.02) / 0.36) ** 2 + ((pz - 0.16) / 0.24) ** 2
    if (vent < 1) value = 0.09

    const wobble = 0.12 * Math.sin(11 * py + 7 * px) + 0.1 * Math.sin(13 * pz - 9 * px)
    const q = Math.hypot(px - tumor.x, py - tumor.y, pz - tumor.z) / tumor.r + wobble
    let label = 0
    if (q < 0.34) { label = 1; value = 0.3 } else if (q < 0.62) { label = 4; value = 0.72 } else if (q < 1) { label = 2; value = 0.66 }

    const grain = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453
    return [Math.min(1, value + (grain - Math.floor(grain) - 0.5) * 0.06), label]
}

function crc32(buffer) {
    let crc = ~0
    for (let i = 0; i < buffer.length; i++) {
        crc ^= buffer[i]
        for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
    return ~crc >>> 0
}

function chunk(type, data) {
    const body = Buffer.concat([Buffer.from(type), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), body.length + 4)
    return out
}

function slicePng(plane, index, overlay, seed) {
    const tumor = TUMORS[seed % TUMORS.length]
    const raw = Buffer.alloc((SIZE * 3 + 1) * SIZE)
    for (let row = 0; row < SIZE; row++) {
        for (let col = 0; col < SIZE; col++) {
            const z = SIZE - 1 - row - PAD
            const [value, label] = plane === 'se' ? sample(col, row, index, tumor)
                : plane === 'seFont' ? sample(col, index, z, tumor)
                    : sample(index, col, z, tumor)
            const at = row * (SIZE * 3 + 1) + 1 + col * 3
            const rgb = overlay && label ? COLORS[label] : [value * 255, value * 255, value * 255]
            for (let c = 0; c < 3; c++) raw[at + c] = rgb[c]
        }
    }
    const header = Buffer.alloc(13)
    header.writeUInt32BE(SIZE, 0)
    header.writeUInt32BE(SIZE, 4)
    header[8] = 8
    header[9] = 2
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))
    ])
}

module.exports = { COLORS, sample, slicePng, TUMORS }
