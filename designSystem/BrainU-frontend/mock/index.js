// 界面预览用的模拟后端，接口路径和返回格式与 python_server 一致。数据都是编造的，重启后还原。
import express from 'express'
import { slicePng } from './phantom.js'
import stats from './stats.js'
import surfaces from './surfaces.js'

const DAY = 86400000
const SEGMENT_MS = 8000
const doctors = [
    { id: '1', doctorName: '周明远', doctorId: 100001, doctorPhone: '13800000001', doctorEmail: 'zhou@example.com', doctorOffice: '影像科', status: 1 },
    { id: '2', doctorName: '林知夏', doctorId: 100002, doctorPhone: '13800000002', doctorEmail: 'lin@example.com', doctorOffice: '影像科', status: 1 },
    { id: '3', doctorName: '陈立', doctorId: 100003, doctorPhone: '13800000003', doctorEmail: 'chen@example.com', doctorOffice: '神经外科', status: 0 }
]
let models = [
    { id: '1', modelName: 'U-Net模型', modelPath: '/opt/brainu/models/unet.pth', modelDescribe: '四个模态作为四个通道一起输入的基础 U-Net。' },
    { id: '2', modelName: 'Multi-modal U-Net模型', modelPath: '/opt/brainu/models/best_epoch.pth', modelDescribe: '四个模态各自编码、逐层交叉连接。' }
]
const caseId = i => String(1870000000000000100n + BigInt(i) * 1000n) // 和旧数据一样是 19 位，超出 JavaScript 能精确表示的整数
const sliceBase = (id, seed) => `/api/tumor/segment/slices/${id}/demo${seed}`
let patients = [
    ['沈佳宁', 47, 0, 0], ['罗建国', 63, 1, 0], ['唐雨欣', 35, 0, 0], ['何志强', 58, 1, 0],
    ['苏婉清', 52, 0, 1], ['韩冬', 41, 1, 1], ['叶文静', 66, 0, 1], ['邵振华', 59, 1, 1], ['梁思远', 29, 1, 1], ['冯玉兰', 71, 0, 1],
    ['曹磊', 44, 1, 1], ['秦雪', 38, 0, 1], ['段海涛', 55, 1, 1], ['孟晓彤', 33, 0, 1], ['潘卫东', 62, 1, 1], ['姚丽华', 49, 0, 1]
].map(([patientName, patientAge, patientGender, isHandle], i) => ({
    id: caseId(i), patientName, patientAge, patientGender, isHandle,
    patientPhone: '1390000' + String(1000 + i), patientIdcard: '110101' + (2025 - patientAge) + '0101' + String(1000 + i),
    createTime: Date.now() - (i + 1) * DAY * 0.7,
    updateTime: isHandle ? Date.now() - i * DAY * 0.6 : null,
    handleBy: isHandle ? String(100001 + i % 3) : null,
    slices: isHandle ? sliceBase(caseId(i), i) : null
}))

const ok = data => ({ code: 0, msg: '成功！', data })
const page = (list, req) => {
    const { pageNum, pageSize } = req.params
    return ok({ records: list.slice((pageNum - 1) * pageSize, pageNum * pageSize), total: list.length })
}

export default function mock(app) {
    const json = express.json()
    const wait = ms => (req, res, next) => setTimeout(next, ms)
    app.use('/api', wait(180))

    app.post('/api/auth/login', json, (req, res) => {
        const doctor = doctors.find(d => String(d.doctorId) === req.body.username)
        if (!doctor || req.body.password === '000000') return res.json({ code: 10001, msg: '登录失败', data: null })
        const payload = Buffer.from(JSON.stringify({ sub: req.body.username })).toString('base64')
        res.json(ok({ doctorId: doctor.doctorId, token: `mock.${payload}.mock` }))
    })

    app.get('/api/tumor/notify-info', (req, res) => res.json(ok(patients.filter(p => !p.isHandle).map((p, i) => ({
        id: i, context: `您有新患者等待处理:【${p.patientName}】`, createTime: new Date(p.createTime).toISOString().slice(0, 10), patientId: p.id
    })))))

    app.post('/api/user/patient/list/:pageNum/:pageSize/:isHandle', json, (req, res) => {
        const { patientName, handleBy } = req.body
        res.json(page(patients.filter(p => p.isHandle === Number(req.params.isHandle) &&
            (!patientName || p.patientName.includes(patientName)) && (!handleBy || p.handleBy === String(handleBy)))
            .map(p => ({
                ...p,
                handleByName: (doctors.find(d => String(d.doctorId) === p.handleBy) || {}).doctorName
            })), req))
    })
    app.post('/api/user/patient', json, (req, res) => {
        Object.assign(patients.find(p => p.id === req.body.id), req.body)
        res.json(ok())
    })
    app.delete('/api/user/patient/:id', (req, res) => {
        patients = patients.filter(p => p.id !== req.params.id)
        res.json(ok())
    })

    app.post('/api/user/doctor-info/list', (req, res) => res.json(ok(doctors)))
    app.post('/api/user/doctor-info/list/:pageNum/:pageSize', json, (req, res) => {
        const { doctorName, doctorId, doctorOffice } = req.body
        res.json(page(doctors.filter(d => (!doctorName || d.doctorName.includes(doctorName)) &&
            (!doctorId || String(d.doctorId) === String(doctorId)) && (!doctorOffice || d.doctorOffice === doctorOffice)), req))
    })

    app.get('/api/model/modelInfo/list', (req, res) => res.json(ok(models)))
    app.get('/api/model/modelInfo/list/:pageNum/:pageSize', (req, res) => res.json(page(models, req)))
    app.post('/api/model/modelInfo', json, (req, res) => {
        const existing = models.find(m => m.id === req.body.id)
        if (existing) Object.assign(existing, req.body)
        else models.push({ ...req.body, id: String(Date.now()) })
        res.json(ok())
    })
    app.delete('/api/model/modelInfo/:id', (req, res) => {
        models = models.filter(m => m.id !== req.params.id)
        res.json(ok())
    })

    app.post('/api/tumor/segment/upload', (req, res) => {
        req.resume()
        req.on('end', () => {
            patients.unshift({ id: String(Date.now()), patientName: '新导入病例', patientAge: 50, patientGender: 1, isHandle: 0, createTime: Date.now(), patientPhone: '', patientIdcard: '' })
            res.json(ok('/tmp/demo'))
        })
    })
    app.get('/api/tumor/segment/slices/:id/demo:seed/:layer/:view/:index', (req, res) => {
        const { seed, layer, view, index } = req.params
        res.set('Cache-Control', 'private, max-age=3600').type('png').send(slicePng(view, Number(index), layer === 'result', Number(seed)))
    })
    app.get('/api/tumor/segment/slices/:id/demo:seed/stats', (req, res) => res.set('Cache-Control', 'private, max-age=3600').json(ok(stats(Number(req.params.seed)))))
    app.get('/api/tumor/segment/slices/:id/demo:seed/surfaces', wait(1200), (req, res) => res.type('model/gltf-binary').send(surfaces(Number(req.params.seed))))
    app.get('/api/tumor/segment/downloadTumor', (req, res) => res.type('application/octet-stream').send(Buffer.from('mock mha')))
    // “罗建国”固定失败，用来预览出错时的界面
    let job = null
    const jobView = () => {
        const elapsed = Date.now() - job.startedAt
        const part = elapsed / SEGMENT_MS
        const [stage, total, share] = part < 0.15 ? ['loading', 0, 0] : part < 0.7 ? ['predicting', 155, (part - 0.15) / 0.55] : ['saving', 1270, (part - 0.7) / 0.3]
        return { ...job, stage, total, done: Math.min(total, Math.floor(total * share)), elapsed }
    }
    app.post('/api/tumor/segment/:modelId/:patientId', (req, res) => {
        const patient = patients.find(p => p.id === req.params.patientId)
        if (job && job.status === 'running') return res.json({ code: 50001, msg: `正在分割${job.patientName}的影像，完成后才能开始下一个`, data: null })
        const mine = job = { id: String(Date.now()), patientId: patient.id, patientName: patient.patientName, modelId: req.params.modelId, status: 'running', error: '', startedAt: Date.now() }
        setTimeout(() => {
            if (patient.patientName === '罗建国') return Object.assign(mine, { status: 'failed', error: 'T1c 文件读不出来，可能已损坏' })
            Object.assign(patient, { isHandle: 1, slices: sliceBase(patient.id, patients.indexOf(patient)), handleBy: '100001', updateTime: Date.now() })
            mine.status = 'done'
        }, SEGMENT_MS)
        res.json(ok(jobView()))
    })
    app.get('/api/tumor/segment/jobs/current', (req, res) => res.json(ok(job && job.status === 'running' ? jobView() : null)))
    app.get('/api/tumor/segment/jobs/:id', (req, res) => res.json(ok(jobView())))
}
