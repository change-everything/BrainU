// 界面预览用的模拟后端，接口路径和返回格式与 BrainU-backend 一致。数据都是编造的，重启后还原。
const slicePng = require('./phantom')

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
let patients = [
    ['沈佳宁', 47, 0, 0], ['罗建国', 63, 1, 0], ['唐雨欣', 35, 0, 0], ['何志强', 58, 1, 0],
    ['苏婉清', 52, 0, 1], ['韩冬', 41, 1, 1], ['叶文静', 66, 0, 1], ['邵振华', 59, 1, 1], ['梁思远', 29, 1, 1], ['冯玉兰', 71, 0, 1],
    ['曹磊', 44, 1, 1], ['秦雪', 38, 0, 1], ['段海涛', 55, 1, 1], ['孟晓彤', 33, 0, 1], ['潘卫东', 62, 1, 1], ['姚丽华', 49, 0, 1]
].map(([patientName, patientAge, patientGender, isHandle], i) => ({
    id: String(1870000000000000100 + i * 1000), patientName, patientAge, patientGender, isHandle,
    patientPhone: '1390000' + String(1000 + i), patientIdcard: '110101' + (2025 - patientAge) + '0101' + String(1000 + i),
    createTime: Date.now() - (i + 1) * DAY * 0.7,
    updateTime: isHandle ? Date.now() - i * DAY * 0.6 : null,
    handleBy: isHandle ? String(100001 + i % 3) : null,
    imgPath: isHandle ? 'resultEnv/demo' + i : null
}))

const ok = data => ({ code: 0, msg: '成功！', data })
const seedOf = path => Number((/demo(\d+)/.exec(path) || [0, 0])[1])
const sliceUrl = (path, key, i) => `/mock-slice/${key}/${i}/${path.includes('/original') ? 0 : 1}/${seedOf(path)}.png`
const slices = (path, key) => Array.from({ length: key === 'se' ? 155 : 240 }, (_, i) => sliceUrl(path, key, i))
const page = (list, req) => {
    const { pageNum, pageSize } = req.params
    return ok({ records: list.slice((pageNum - 1) * pageSize, pageNum * pageSize), total: list.length })
}

module.exports = function mock(app) {
    const json = require('express').json()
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
                handleByName: (doctors.find(d => String(d.doctorId) === p.handleBy) || {}).doctorName,
                url: p.imgPath && sliceUrl(p.imgPath, 'se', 80)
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
    app.get('/api/tumor/segment/previewPicUrl', (req, res) => res.json(ok({
        seList: slices(req.query.rootPath, 'se'), seFontList: slices(req.query.rootPath, 'seFont'), seSideList: slices(req.query.rootPath, 'seSide')
    })))
    app.get('/api/tumor/segment/changePicUrl/:key', (req, res) => res.json(ok(slices(req.query.rootPath, req.params.key))))
    app.get('/api/tumor/segment/downloadFile', (req, res) => {
        const [, path, key, i] = /^(.*)\/(\w+)\/image_(\d+)\.png$/.exec(req.query.bucketFileName)
        res.type('png').send(slicePng(key, Number(i), !path.includes('/original'), seedOf(path)))
    })
    app.get('/api/tumor/segment/downloadTumor', (req, res) => res.type('application/octet-stream').send(Buffer.from('mock mha')))
    // “罗建国”固定失败，用来预览出错时的界面
    app.get('/api/tumor/segment/:modelId/:patientId', (req, res) => setTimeout(() => {
        const patient = patients.find(p => p.id === req.params.patientId)
        if (patient.patientName === '罗建国') return res.status(500).json({ status: 500, error: 'Internal Server Error' })
        Object.assign(patient, { isHandle: 1, imgPath: 'resultEnv/demo' + patients.indexOf(patient), handleBy: '100001', updateTime: Date.now() })
        res.json(ok(patient.imgPath))
    }, SEGMENT_MS))

    app.get('/mock-slice/:key/:i/:overlay/:seed.png', (req, res) => {
        const { key, i, overlay, seed } = req.params
        res.set('Cache-Control', 'max-age=3600').type('png').send(slicePng(key, Number(i), overlay === '1', Number(seed)))
    })
}
