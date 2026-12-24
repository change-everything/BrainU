// 界面预览用的后端，接口路径和返回格式与 python_server 一致。医生和联系方式是编造的，重启后还原。
// 影像和分割结果来自一位真实患者，出处见 data/README.md。这里不能分割，每个病例看到的都是这一例
import express from 'express'
import { readFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'

const DAY = 86400000
const SEGMENT_MS = 8000
const STAGES = [['loading', 0.3], ['predicting', 1]] // 到总时间的几成为止
const DICOM_STAGES = [['converting', 0.1], ['aligning', 0.4], ['stripping', 0.7], ['loading', 0.8], ['predicting', 1]]
const doctors = [
    { id: '1', doctorName: '周明远', doctorId: 100001, doctorPhone: '13800000001', doctorEmail: 'zhou@example.com', doctorOffice: '影像科', status: 1 },
    { id: '2', doctorName: '林知夏', doctorId: 100002, doctorPhone: '13800000002', doctorEmail: 'lin@example.com', doctorOffice: '影像科', status: 1 },
    { id: '3', doctorName: '陈立', doctorId: 100003, doctorPhone: '13800000003', doctorEmail: 'chen@example.com', doctorOffice: '神经外科', status: 0 }
]
const caseId = i => String(1870000000000000100n + BigInt(i) * 1000n) // 和旧数据一样是 19 位，超出 JavaScript 能精确表示的整数
const sliceBase = id => `/api/tumor/segment/slices/${id}/preview`
let patients = [
    { patientName: '文件损坏的病例', isHandle: 0 }, // 固定分割失败，用来预览出错时的界面
    { patientName: 'UPENN-GBM-00002', patientAge: 61, patientGender: 0, isHandle: 0, dicom: true },
    { patientName: 'UPENN-GBM-00002', patientAge: 61, patientGender: 0, isHandle: 1 }
].map((patient, i) => ({
    patientAge: null, patientGender: null, patientPhone: '', patientIdcard: '', ...patient, id: caseId(i),
    createTime: Date.now() - (i + 1) * DAY,
    updateTime: patient.isHandle ? Date.now() - i * DAY : null,
    handleBy: patient.isHandle ? '100001' : null,
    slices: patient.isHandle ? sliceBase(caseId(i)) : null
}))

const data = name => readFileSync(new URL(`./data/${name}`, import.meta.url))
// T1 和 T2 只存了影像，后面 3D 用的各区域范围补成空的。3D 只用 T1c
function volume(modal) {
    if (modal === 'T1c') return data('volume-T1c.gz')
    const image = gunzipSync(data(`image-${modal}.gz`))
    return gzipSync(Buffer.concat([image, Buffer.alloc(4 * (image.length - 12))]), { level: 1 })
}

const ok = data => ({ code: 0, msg: '成功！', data })
const page = (list, req) => {
    const { pageNum, pageSize } = req.params
    return ok({ records: list.slice((pageNum - 1) * pageSize, pageNum * pageSize), total: list.length })
}

export default function mock(app) {
    const json = express.json()
    const wait = ms => (req, res, next) => setTimeout(next, ms)
    app.use('/api', wait(180))

    // BRAINU_DEMO=true npm run mock：预览演示模式
    app.get('/api/config', (req, res) => res.json(ok({ demo: process.env.BRAINU_DEMO === 'true' ? { username: '100001', password: 'brainu-demo' } : null })))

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

    const upload = dicom => (req, res) => {
        req.resume()
        req.on('end', () => {
            patients.unshift({ id: String(Date.now()), patientName: '新导入病例', patientAge: null, patientGender: null, isHandle: 0, createTime: Date.now(), patientPhone: '', patientIdcard: '', dicom })
            res.json(ok('/tmp/demo'))
        })
    }
    app.post('/api/tumor/segment/upload', upload(false))
    app.post('/api/tumor/segment/dicom', upload(true))
    // 只看名字，真正的规则在 python_server/app/dicom.py
    app.post('/api/tumor/segment/dicom/identify', json, (req, res) => {
        const tests = { Flair: /flair/i, T1: /^(?!.*(\+c|ce|增强|t1c)).*t1/i, T1c: /t1.*(\+c|ce|增强)|t1c/i, T2: /^(?!.*flair).*t2/i }
        const chosen = {}
        const others = {}
        Object.entries(tests).forEach(([modal, test]) => {
            const [first, ...rest] = req.body.flatMap(({ name }, i) => (test.test(name) ? [i] : []))
            if (first !== undefined) chosen[modal] = first
            if (rest.length) others[modal] = rest
        })
        res.json(ok({ chosen, others }))
    })
    const packed = (res, content) => res.set({ 'Content-Encoding': 'gzip', 'Cache-Control': 'private, max-age=3600' }).type('application/octet-stream').send(content)
    app.get('/api/tumor/segment/slices/:id/preview/scan', (req, res) => packed(res, data('scan.gz')))
    app.get('/api/tumor/segment/slices/:id/preview/stats', (req, res) => res.set('Cache-Control', 'private, max-age=3600').json(ok(JSON.parse(data('stats.json')))))
    app.get('/api/tumor/segment/slices/:id/preview/surfaces', (req, res) => res.json({ code: 50001, msg: '预览界面不能导出 3D 模型', data: null }))
    app.get('/api/tumor/segment/slices/:id/preview/volume/:modal', (req, res) => packed(res, volume(req.params.modal)))
    app.get('/api/tumor/segment/downloadTumor', (req, res) => res.type('application/octet-stream').send(data('result.mha')))
    let job = null
    const jobView = () => {
        const elapsed = Date.now() - job.startedAt
        const stages = job.dicom ? DICOM_STAGES : STAGES
        return { ...job, stage: (stages.find(([, until]) => elapsed < SEGMENT_MS * until) ?? stages.at(-1))[0], elapsed }
    }
    app.post('/api/tumor/segment/:patientId', (req, res) => {
        const patient = patients.find(p => p.id === req.params.patientId)
        if (job && job.status === 'running') return res.json({ code: 50001, msg: `正在分割${job.patientName}的影像，完成后才能开始下一个`, data: null })
        const mine = job = { id: String(Date.now()), patientId: patient.id, patientName: patient.patientName, status: 'running', error: '', dicom: Boolean(patient.dicom), startedAt: Date.now() }
        setTimeout(() => {
            if (patient.patientName === '文件损坏的病例') return Object.assign(mine, { status: 'failed', error: 'T1c 文件读不出来，可能已损坏' })
            Object.assign(patient, { isHandle: 1, slices: sliceBase(patient.id), handleBy: '100001', updateTime: Date.now() })
            mine.status = 'done'
        }, SEGMENT_MS)
        res.json(ok(jobView()))
    })
    app.get('/api/tumor/segment/jobs/current', (req, res) => res.json(ok(job && job.status === 'running' ? jobView() : null)))
    app.get('/api/tumor/segment/jobs/:id', (req, res) => res.json(ok(jobView())))
}
