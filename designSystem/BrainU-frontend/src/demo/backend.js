// 静态演示（npm run build:demo）用的后端：在浏览器里直接应答，不需要服务器。规则和 python_server/app/demo.py 一致，只能查看和分割。
// 影像和分割结果来自一位真实患者，出处见 mock/data/README.md。这里不会真的运行模型，分割只是播放算好的结果。
// 每位访客各有一份数据，存在 sessionStorage 里，关掉标签页就还原
import stats from '../../mock/data/stats.json'
import imageT1 from '../../mock/data/image-T1.gz?url'
import imageT2 from '../../mock/data/image-T2.gz?url'
import result from '../../mock/data/result.mha?url'
import scan from '../../mock/data/scan.gz?url'
import volumeT1c from '../../mock/data/volume-T1c.gz?url'

const KEY = 'brainu-demo'
const SEGMENT_MS = 5000
const ACCOUNT = { username: '100001', password: 'brainu-demo' }
const PRACTICE = 'UPENN-GBM-00002 练习'
const doctors = [
    { id: '1', doctorName: '周明远', doctorId: 100001, doctorPhone: '13800000001', doctorEmail: 'zhou@example.com', doctorOffice: '影像科', status: 1 },
    { id: '2', doctorName: '林知夏', doctorId: 100002, doctorPhone: '13800000002', doctorEmail: 'lin@example.com', doctorOffice: '影像科', status: 1 },
    { id: '3', doctorName: '陈立', doctorId: 100003, doctorPhone: '13800000003', doctorEmail: 'chen@example.com', doctorOffice: '神经外科', status: 0 }
]

// ---------- 病例和任务 ----------
const newCase = (id, patientName) => ({
    id: String(id), patientName, patientAge: 61, patientGender: 0, patientPhone: null, patientIdcard: null,
    createTime: Date.now(), updateTime: null, isHandle: 0, handleBy: null, handleByName: null, slices: null
})
const finish = patient => Object.assign(patient, {
    isHandle: 1, updateTime: Date.now(), handleBy: ACCOUNT.username, handleByName: doctors[0].doctorName, slices: `/api/tumor/segment/slices/${patient.id}/demo`
})

function restore() {
    try {
        const saved = JSON.parse(sessionStorage.getItem(KEY))
        if (saved) return saved
    } catch {
        // 浏览器禁用了存储，刷新后还原
    }
    return { patients: [newCase(1, PRACTICE), finish(newCase(2, 'UPENN-GBM-00002'))], job: null }
}
const state = restore()
function save() {
    try {
        sessionStorage.setItem(KEY, JSON.stringify(state))
    } catch {
        // 同上
    }
}

// 按开始的时间推算进度，刷新页面后也能接着显示
function settle() {
    const { job, patients } = state
    if (job?.status !== 'running' || Date.now() - job.startedAt < SEGMENT_MS) return
    job.status = 'done'
    finish(patients.find(({ id }) => id === job.patientId))
    patients.push(newCase(patients.length + 1, PRACTICE)) // 换一个新的，还能再试
    save()
}
function viewJob() {
    const elapsed = Date.now() - state.job.startedAt
    return { ...state.job, stage: elapsed < SEGMENT_MS * 0.3 ? 'loading' : 'predicting', elapsed }
}

// ---------- 影像 ----------
async function read(url) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${url} ${response.status}`)
    const content = new Uint8Array(await response.arrayBuffer())
    // 有的服务器会让浏览器自动解压 .gz，所以看内容，不看文件名
    if (content[0] !== 0x1f || content[1] !== 0x8b) return content
    return new Uint8Array(await new Response(new Blob([content]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
const file = (...parts) => new Blob(parts, { type: 'application/octet-stream' })

// T1 和 T2 只存了影像，后面 3D 用的各区域范围补成空的。3D 只用 T1c
async function volume(modal) {
    if (modal === 'T1c') return file(await read(volumeT1c))
    const image = await read({ T1: imageT1, T2: imageT2 }[modal])
    return file(image, new Uint8Array(4 * (image.length - 12)))
}

// ---------- 接口 ----------
class Refused extends Error {}

const page = (rows, number, size) => ({ records: rows.slice((number - 1) * size, number * size), total: rows.length })
const has = (text, part) => !part || text.includes(part)

const routes = [
    ['GET /config', () => ({ demo: { ...ACCOUNT, offline: true } })],
    ['POST /auth/login', (_, { username, password }) => {
        if (username !== ACCOUNT.username || password !== ACCOUNT.password) throw new Refused('登录失败')
        return { doctorId: doctors[0].doctorId, token: `demo.${btoa(JSON.stringify({ sub: username }))}.demo` }
    }],
    ['POST /user/doctor-info/list', () => doctors],
    ['POST /user/doctor-info/list/(\\d+)/(\\d+)', ([number, size], { doctorName, doctorId, doctorOffice }) =>
        page(doctors.filter(doctor => has(doctor.doctorName, doctorName) && (!doctorId || String(doctor.doctorId) === String(doctorId)) &&
            (!doctorOffice || doctor.doctorOffice === doctorOffice)), number, size)],
    ['POST /user/patient/list/(\\d+)/(\\d+)/(\\d)', ([number, size, handled], { patientName, handleBy }) =>
        page(state.patients.filter(patient => patient.isHandle === Number(handled) && has(patient.patientName, patientName) && (!handleBy || patient.handleBy === String(handleBy)))
            .sort((a, b) => b.updateTime - a.updateTime || b.createTime - a.createTime), number, size)],
    ['GET /tumor/segment/jobs/current', () => (state.job?.status === 'running' ? viewJob() : null)],
    ['GET /tumor/segment/jobs/(\\w+)', ([id]) => {
        if (state.job?.id !== id) throw new Refused('这次分割已中断，请重新开始')
        return viewJob()
    }],
    ['POST /tumor/segment/(\\d+)', ([id]) => {
        const patient = state.patients.find(one => one.id === id)
        if (!patient) throw new Refused('没有找到这个病例')
        if (state.job?.status === 'running') throw new Refused(`正在分割${state.job.patientName}的影像，完成后才能开始下一个`)
        state.job = { id: String(Date.now()), patientId: id, patientName: patient.patientName, status: 'running', error: '', dicom: false, startedAt: Date.now() }
        save()
        return viewJob()
    }],
    ['GET /tumor/segment/slices/\\d+/demo/stats', () => stats],
    ['GET /tumor/segment/slices/\\d+/demo/scan', async () => file(await read(scan))],
    ['GET /tumor/segment/slices/\\d+/demo/volume/(T1c?|T2)', ([modal]) => volume(modal)],
    ['GET /tumor/segment/downloadTumor', async () => file(await read(result))]
].map(([pattern, answer]) => [new RegExp(`^${pattern}$`), answer])

/** axios 的 adapter。返回格式和真正的后端一样 */
export async function answer(config) {
    settle()
    const path = '/' + config.url.replace(/^\/api\//, '').replace(/^\//, '')
    const request = `${config.method.toUpperCase()} ${path}`
    let data = { code: 50001, msg: '演示模式只能查看和分割', data: null }
    for (const [pattern, handle] of routes) {
        const found = pattern.exec(request)
        if (!found) continue
        try {
            const content = await handle(found.slice(1), JSON.parse(config.data || '{}'))
            data = content instanceof Blob ? content : { code: 0, msg: '成功！', data: structuredClone(content) }
        } catch (error) {
            if (!(error instanceof Refused)) throw error
            data = { code: 50001, msg: error.message, data: null }
        }
        break
    }
    return { data, status: 200, statusText: 'OK', headers: {}, config }
}
