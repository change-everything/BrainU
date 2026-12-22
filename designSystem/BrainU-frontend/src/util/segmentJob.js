import Vue from 'vue'
import { segment } from '@/api/segment'

// 分割要跑几分钟，状态放在页面之外，切换页面后仍能看到进行中的任务。
// 后端同一时间只接受一个任务，所以这里也只保留一个。
export const segmentJob = Vue.observable({
    status: 'idle', // idle | running | failed
    patientId: null,
    patientName: '',
    modelId: '',
    startedAt: 0,
    error: '',
    finished: 0 // 每完成一次加一，页面据此刷新列表
})

export async function startSegment(patient, modelId) {
    if (segmentJob.status === 'running') return false
    Object.assign(segmentJob, {
        status: 'running', patientId: patient.id, patientName: patient.patientName, modelId, startedAt: Date.now(), error: ''
    })
    try {
        await segment(modelId, patient.id)
        segmentJob.status = 'idle'
        segmentJob.finished++
        return true
    } catch (error) {
        segmentJob.status = 'failed'
        segmentJob.error = error.message
        return false
    }
}
