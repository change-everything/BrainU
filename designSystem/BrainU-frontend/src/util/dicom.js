// 读取医院导出的 DICOM 文件夹：在浏览器里读文件头，按序列分组。哪个序列是哪种模态由后端判断。
import dicomParser from 'dicom-parser'
import { grayImage } from './grayImage'

const HEADER = 128 * 1024 // 绝大多数文件头不到这么长，不用读进整个文件
const AT_ONCE = 24
const PIXELS = 'x7fe00010'
const LITTLE_ENDIAN = ['1.2.840.10008.1.2', '1.2.840.10008.1.2.1'] // 没有压缩、可以直接画出来的两种
const MIN_IMAGES = 10 // 比这还少的是定位像或截图，与 python_server/app/dicom.py 一致

async function parse(file) {
    const read = async length => {
        const bytes = new Uint8Array(await file.slice(0, length).arrayBuffer())
        if (new TextDecoder('latin1').decode(bytes.subarray(128, 132)) !== 'DICM') return null
        return dicomParser.parseDicom(bytes, { untilTag: PIXELS })
    }
    try {
        return await read(HEADER)
    } catch {
        if (file.size <= HEADER) return null
        return read(file.size).catch(() => null)
    }
}

const ESCAPE = new RegExp(String.fromCharCode(27) + '[$()-]+[A-Z]', 'g') // 切换字符集的标记

const decode = (bytes, encoding) => new TextDecoder(encoding).decode(bytes)

// 很多国内设备用 GBK 写中文，但没有注明。有的 GBK 碰巧也是合法的 UTF-8，所以解出来有汉字才算对
function text(data, tag) {
    const element = data.elements[tag]
    if (!element?.length) return ''
    const raw = String.fromCharCode(...data.byteArray.subarray(element.dataOffset, element.dataOffset + element.length)).replace(ESCAPE, '')
    const bytes = Uint8Array.from(raw, letter => letter.charCodeAt(0))
    const value = ['utf-8', 'gb18030'].map(encoding => decode(bytes, encoding)).find(one => /\p{Script=Han}/u.test(one)) ?? decode(bytes, 'latin1')
    return value.replaceAll(String.fromCharCode(0), '').trim()
}

const number = (data, tag) => {
    const value = parseFloat(data.string(tag))
    return Number.isFinite(value) ? value : null
}
const numbers = (data, tag) => (data.string(tag) || '').split('\\').map(Number)

function patientOf(data) {
    // 姓名分三段：字母、汉字、读音
    const [letters, characters] = text(data, 'x00100010').split('=')
    const age = /^(\d+)([YMWD])$/.exec(text(data, 'x00101010').toUpperCase())
    return {
        patientName: (characters || letters || '').replace(/\^/g, ' ').trim(),
        patientAge: age ? (age[2] === 'Y' ? Number(age[1]) : 0) : '',
        patientGender: { M: 1, F: 0 }[text(data, 'x00100040').toUpperCase()] ?? null
    }
}

function seriesOf(data) {
    const [description, protocol] = [text(data, 'x0008103e'), text(data, 'x00181030')]
    const o = numbers(data, 'x00200037')
    const contrast = text(data, 'x00180010').toLowerCase()
    return {
        slices: [],
        images: 0,
        name: description || protocol,
        words: `${description} ${protocol}`,
        order: number(data, 'x00200011') ?? 0,
        date: data.string('x00080020') || '',
        tr: number(data, 'x00180080'),
        te: number(data, 'x00180081'),
        ti: number(data, 'x00180082'),
        thickness: number(data, 'x00180050'),
        axial: o.length === 6 && Math.abs(o[0] * o[4] - o[1] * o[3]) > 0.7, // 层面的法线主要朝上下方向
        contrast: ['', 'none', 'no', 'n'].includes(contrast) ? '' : '有',
        kind: data.string('x00080008') || '',
        patientId: text(data, 'x00100020'),
        patient: patientOf(data)
    }
}

// 沿层面法线的位置，用来找中间一层
function heightOf(data) {
    const [p, o] = [numbers(data, 'x00200032'), numbers(data, 'x00200037')]
    if (p.length !== 3 || o.length !== 6) return data.intString('x00200013') || 0
    return p[0] * (o[1] * o[5] - o[2] * o[4]) + p[1] * (o[2] * o[3] - o[0] * o[5]) + p[2] * (o[0] * o[4] - o[1] * o[3])
}

/**
 * @param files 文件夹里的全部文件，不需要后缀
 * @param onProgress 参数是已经读了多少个
 * @returns 序列的数组，按日期和序列号排列。没有核磁共振的 DICOM 时为空
 */
export async function readSeries(files, onProgress) {
    const found = new Map()
    const seen = new Set()
    for (let start = 0; start < files.length; start += AT_ONCE) {
        const batch = files.slice(start, start + AT_ONCE)
        const headers = await Promise.all(batch.map(parse))
        headers.forEach((data, i) => {
            if (!data || data.string('x00080060') !== 'MR' || !data.uint16('x00280010')) return
            const instance = data.string('x00080018')
            if (seen.has(instance)) return
            seen.add(instance)
            // 双回波序列把 T2 和质子像放在一起，按回波时间分开
            const key = data.string('x0020000e') + '|' + data.string('x00180081')
            if (!found.has(key)) found.set(key, { key, ...seriesOf(data) })
            const series = found.get(key)
            const frames = data.intString('x00280008') || 1
            series.slices.push({ file: batch[i], height: heightOf(data), frames })
            series.images += frames
        })
        onProgress?.(Math.min(files.length, start + AT_ONCE))
    }
    return [...found.values()].filter(series => series.images >= MIN_IMAGES)
        .sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.name.localeCompare(b.name))
}

// 发给后端判断模态的内容，不含姓名和病历号
export function describe({ name, words, images, tr, te, ti, thickness, axial, contrast, kind }) {
    return { name, words, images, tr, te, ti, thickness, axial, contrast, kind }
}

/** 画出一个序列的中间一层。压缩过的影像画不出来，返回空字符串 */
export async function middleOf(series) {
    const sorted = [...series.slices].sort((a, b) => a.height - b.height)
    const { file, frames } = sorted[sorted.length >> 1]
    const data = dicomParser.parseDicom(new Uint8Array(await file.arrayBuffer()), { untilTag: PIXELS })
    const [height, width, bits] = ['x00280010', 'x00280011', 'x00280100'].map(tag => data.uint16(tag))
    const pixels = data.elements[PIXELS]
    const count = width * height
    if (!pixels || !LITTLE_ENDIAN.includes(data.string('x00020010')) || bits !== 16 || (data.uint16('x00280002') || 1) !== 1) return ''
    const offset = pixels.dataOffset + (frames >> 1) * count * 2
    if (offset + count * 2 > data.byteArray.length) return ''
    const view = new DataView(data.byteArray.buffer, data.byteArray.byteOffset + offset, count * 2)
    const getter = data.uint16('x00280103') === 1 ? 'getInt16' : 'getUint16'
    const values = Array.from({ length: count }, (_, i) => view[getter](i * 2, true))
    const peak = [...values].sort((a, b) => a - b)[Math.floor(count * 0.995)] // 个别特别亮的血管不会让其他地方变暗
    return grayImage(values, width, height, peak)
}

/**
 * 几百个文件逐个上传很慢，也会超过后端的数量限制，所以每个序列首尾相接合成一个文件
 * @param chosen { 模态: 序列 }
 */
export function pack(chosen) {
    const data = new FormData()
    const layout = {}
    Object.entries(chosen).forEach(([modal, series]) => {
        const files = series.slices.map(slice => slice.file)
        layout[modal] = files.map(file => file.size)
        data.append('files', new Blob(files), modal)
    })
    data.append('layout', JSON.stringify(layout))
    return data
}
