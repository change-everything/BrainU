// 原型的数据：第一个病例是真实影像（UPENN-GBM-00002），其余姓名和数字都是编造的
import { reactive } from 'vue'
const DAY = 86400000
const day = n => Date.now() - n * DAY
export const doctors = [
    { id: 100001, name: '周明远', office: '影像科', phone: '13800000001', email: 'zhou@example.com', on: true },
    { id: 100002, name: '林知夏', office: '影像科', phone: '13800000002', email: 'lin@example.com', on: true },
    { id: 100003, name: '陈立', office: '神经外科', phone: '13800000003', email: 'chen@example.com', on: false },
    { id: 100004, name: '许文博', office: '神经外科', phone: '13800000004', email: 'xu@example.com', on: true },
    { id: 100005, name: '方晓', office: '放疗科', phone: '13800000005', email: 'fang@example.com', on: true }
]
let id = 1
const person = (name, age, gender, rest) => ({ id: String(id++), name, age, gender, phone: '1390000' + (1000 + id), idcard: `110101${2026 - age}0101${1000 + id}`, ...rest })
export const cases = reactive([
    ['苏婉清', 52, 0, 29.7, 196.6, '林知夏', 1], ['韩冬', 41, 1, 32.3, 111.7, '周明远', 2], ['叶文静', 66, 0, 11.8, 64.2, '林知夏', 2], ['邵振华', 59, 1, 45.1, 158.3, '陈立', 3],
    ['梁思远', 29, 1, 3.4, 27.9, '周明远', 4], ['冯玉兰', 71, 0, 18.6, 92.5, '林知夏', 5], ['曹磊', 44, 1, 8.2, 41.0, '周明远', 6], ['秦雪', 38, 0, 24.9, 133.8, '许文博', 7],
    ['段海涛', 55, 1, 51.7, 171.2, '陈立', 8], ['孟晓彤', 33, 0, 0, 22.6, '林知夏', 9], ['潘卫东', 62, 1, 37.5, 120.4, '周明远', 11], ['姚丽华', 49, 0, 15.3, 78.1, '许文博', 12]
].map(([name, age, gender, core, whole, doctor, ago], i) => person(name, age, gender, { done: true, core, whole, doctor, created: day(ago + 0.8), updated: day(ago), real: i === 0 })).concat([
    ['沈佳宁', 47, 0, 0.3], ['罗建国', 63, 1, 0.9], ['唐雨欣', 35, 0, 1.6], ['何志强', 58, 1, 2.2]
].map(([name, age, gender, ago]) => person(name, age, gender, { done: false, created: day(ago), state: 'idle', stage: 0, seconds: 0 }))))
export const STAGES = ['转换', '对齐', '去颅骨', '读取', '分割']
export function start(one) {
    if (cases.some(other => other.state === 'running')) return false
    Object.assign(one, { state: 'running', stage: 0, seconds: 0 })
    const timer = setInterval(() => {
        one.seconds++
        one.stage = Math.min(4, Math.floor(one.seconds / 2))
        if (one.seconds < 10) return
        clearInterval(timer)
        if (one.name === '罗建国') return Object.assign(one, { state: 'failed', error: 'T1c 文件读不出来' })
        Object.assign(one, { state: 'idle', done: true, core: 21.4, whole: 88.9, doctor: '周明远', updated: Date.now() })
    }, 1000)
    return true
}
export const genders = ['女', '男']
