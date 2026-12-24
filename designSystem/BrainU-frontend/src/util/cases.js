import { listPatientIsHeadle } from '@/api/patient'

// 列表里读过的病例，打开阅片时直接用。后端没有按 id 读取单个病例的接口
let known = new Map()

export function remember(rows) {
    known = new Map(rows.map(row => [row.id, row]))
}

// 刷新或直接打开阅片地址时，到已分割的列表里逐页找。没有时返回 null
export async function findCase(id) {
    for (let page = 1; !known.has(id); page++) {
        const { records, total } = await listPatientIsHeadle(page, 100, {})
        records.forEach(row => known.set(row.id, row))
        if (page * 100 >= total) break
    }
    return known.get(id) ?? null
}
