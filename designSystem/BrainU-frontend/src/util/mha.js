/* global DecompressionStream */
// 读取 .mha（MetaImage）文件的中间一层，用来在上传前预览。
const TYPES = {
    MET_UCHAR: [1, 'getUint8'], MET_CHAR: [1, 'getInt8'], MET_USHORT: [2, 'getUint16'], MET_SHORT: [2, 'getInt16'],
    MET_UINT: [4, 'getUint32'], MET_INT: [4, 'getInt32'], MET_FLOAT: [4, 'getFloat32'], MET_DOUBLE: [8, 'getFloat64']
}

async function readHeader(file) {
    const text = new TextDecoder('latin1').decode(await file.slice(0, 4096).arrayBuffer())
    const match = /ElementDataFile\s*=\s*(\S+)\s*?\n/.exec(text)
    if (!match || match[1] !== 'LOCAL') throw new Error('不是单文件的 mha 影像')
    const fields = {}
    text.slice(0, match.index).split('\n').forEach(line => {
        const at = line.indexOf('=')
        if (at > 0) fields[line.slice(0, at).trim()] = line.slice(at + 1).trim()
    })
    return { fields, offset: match.index + match[0].length }
}

// 解压时读够需要的长度就停，不展开整个体数据
async function readBytes(file, offset, start, length, compressed) {
    if (!compressed) return file.slice(offset + start, offset + start + length).arrayBuffer()
    const reader = file.slice(offset).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    const out = new Uint8Array(length)
    let position = 0
    while (position < start + length) {
        const { done, value } = await reader.read()
        if (done) throw new Error('影像数据不完整')
        const from = Math.max(0, start - position)
        const to = Math.min(value.length, start + length - position)
        if (to > from) out.set(value.subarray(from, to), position + from - start)
        position += value.length
    }
    reader.cancel().catch(() => {})
    return out.buffer
}

export async function middleSlice(file) {
    const { fields, offset } = await readHeader(file)
    const [width, height, depth] = (fields.DimSize || '').split(/\s+/).map(Number)
    const type = TYPES[fields.ElementType]
    if (!type || !(width * height * depth > 0)) throw new Error('无法识别的影像格式')
    const [bytes, getter] = type
    const count = width * height
    const start = Math.floor(depth / 2) * count * bytes
    const buffer = await readBytes(file, offset, start, count * bytes, /true/i.test(fields.CompressedData))
    const view = new DataView(buffer)
    const little = !/true/i.test(fields.BinaryDataByteOrderMSB || fields.ElementByteOrderMSB)
    const values = Array.from({ length: count }, (_, i) => view[getter](i * bytes, little))
    const max = values.reduce((a, b) => Math.max(a, b), 0) || 1

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    const image = context.createImageData(width, height)
    values.forEach((value, i) => {
        image.data.fill(Math.max(0, value) / max * 255, i * 4, i * 4 + 3)
        image.data[i * 4 + 3] = 255
    })
    context.putImageData(image, 0, 0)
    return { url: canvas.toDataURL(), size: `${width} × ${height} × ${depth}` }
}
