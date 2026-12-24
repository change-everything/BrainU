import { reactive } from 'vue'
import { getCurrentJob, getSegmentJob, startSegmentJob } from '@/api/segment'
import { toast } from './feedback'

const POLL_MS = 1000
const MAX_MISSES = 5

// 模型一次算完整个影像，没有逐层进度，所以只显示做到第几步。前三步只有医院导出的 DICOM 才有
const STEPS = [
    { stage: 'converting', name: '转换', dicom: true },
    { stage: 'aligning', name: '对齐', dicom: true },
    { stage: 'stripping', name: '去颅骨', dicom: true },
    { stage: 'loading', name: '读取' },
    { stage: 'predicting', name: '分割' }
]
export const stepsOf = job => STEPS.filter(step => job.dicom || !step.dicom)

// 任务在后端运行，这里只跟踪进度。状态放在页面之外，切换页面后仍能看到进行中的任务。
// 后端同一时间只接受一个任务，所以这里也只保留一个。
export const segmentJob = reactive({
    status: 'idle', // idle | running | failed
    patientId: null,
    patientName: '',
    stage: 'starting',
    dicom: false,
    startedAt: 0,
    error: '',
    finished: 0 // 每完成一次加一，页面据此刷新列表
})

function show({ patientId, patientName, stage, dicom, elapsed }) {
    Object.assign(segmentJob, { status: 'running', error: '', patientId, patientName, stage, dicom, startedAt: Date.now() - elapsed })
}

function failed(message) {
    Object.assign(segmentJob, { status: 'failed', error: message })
    toast(`${segmentJob.patientName}分割失败`, true)
}

async function follow(job) {
    show(job)
    for (let misses = 0; ;) {
        await new Promise(resolve => setTimeout(resolve, POLL_MS))
        try {
            job = await getSegmentJob(job.id)
            misses = 0
        } catch (error) {
            // 网络偶尔断开不影响后端的任务，连续几次查不到才停止跟踪
            if (++misses < MAX_MISSES) continue
            return failed(error.message)
        }
        if (job.status === 'failed') return failed(job.error)
        if (job.status === 'done') {
            segmentJob.status = 'idle'
            segmentJob.finished++
            toast(`${segmentJob.patientName}分割完成`)
            return
        }
        show(job)
    }
}

export async function startSegment(patient) {
    if (segmentJob.status === 'running') return
    show({ patientId: patient.id, patientName: patient.patientName, stage: 'starting', dicom: false, elapsed: 0 })
    let job
    try {
        job = await startSegmentJob(patient.id)
    } catch (error) {
        return failed(error.message)
    }
    return follow(job)
}

// 刷新页面或重新登录后，接着显示后端正在进行的任务
export async function resumeSegment() {
    if (segmentJob.status === 'running') return
    const job = await getCurrentJob().catch(() => null)
    if (job && segmentJob.status !== 'running') follow(job)
}
