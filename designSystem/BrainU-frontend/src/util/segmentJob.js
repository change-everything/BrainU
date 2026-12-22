import Vue from 'vue'
import { getCurrentJob, getSegmentJob, startSegmentJob } from '@/api/segment'

const POLL_MS = 1000
const MAX_MISSES = 5

// 任务在后端运行，这里只跟踪进度。状态放在页面之外，切换页面后仍能看到进行中的任务。
// 后端同一时间只接受一个任务，所以这里也只保留一个。
export const segmentJob = Vue.observable({
    status: 'idle', // idle | running | failed
    patientId: null,
    patientName: '',
    modelId: '',
    stage: 'loading', // loading | predicting | saving
    done: 0,
    total: 0,
    startedAt: 0,
    error: '',
    finished: 0 // 每完成一次加一，页面据此刷新列表
})

function show({ patientId, patientName, modelId, stage, done, total, elapsed }) {
    Object.assign(segmentJob, { status: 'running', error: '', patientId, patientName, modelId, stage, done, total, startedAt: Date.now() - elapsed })
}

function failed(message) {
    Object.assign(segmentJob, { status: 'failed', error: message })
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
            return
        }
        show(job)
    }
}

export async function startSegment(patient, modelId) {
    if (segmentJob.status === 'running') return
    show({ patientId: patient.id, patientName: patient.patientName, modelId, stage: 'loading', done: 0, total: 0, elapsed: 0 })
    let job
    try {
        job = await startSegmentJob(modelId, patient.id)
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

export function segmentProgress({ stage, done, total }) {
    const percent = total ? Math.round(done / total * 100) : 0
    if (stage === 'saving') return { text: `正在保存切片，${percent}%`, percent }
    if (stage === 'predicting') return { text: `正在分割第 ${done} 层，共 ${total} 层`, percent }
    return { text: '正在读取影像和模型', percent: 0 }
}
