import request from '@/util/request'

function upload(url, files, onProgress) {
    return request({
        url,
        method: 'POST',
        data: files,
        timeout: 0, // 影像文件较大，不限制上传时间
        onUploadProgress: event => onProgress && event.total && onProgress(Math.round(event.loaded / event.total * 100))
    })
}

export function uploadFile(files, onProgress) {
    return upload('tumor/segment/upload', files, onProgress)
}

// 判断每个 DICOM 序列是哪种模态，返回 { chosen: { T1c: 位置 }, others: { T1c: [位置] } }
export function identifySeries(series) {
    return request({
        url: 'tumor/segment/dicom/identify',
        method: 'POST',
        data: series
    })
}

export function uploadDicom(files, onProgress) {
    return upload('tumor/segment/dicom', files, onProgress)
}

// 一个病例的影像，url 以病例的 slices 字段开头
function getFile(url) {
    return request({
        url,
        baseURL: '', // 地址里已经有 /api
        method: 'GET',
        timeout: 0,
        responseType: 'blob'
    })
}

// Flair 影像和分割结果。以前分割的病例，后端在第一次读取时生成
export function getScan(base) {
    return getFile(`${base}/scan`)
}

// 一种序列的影像和 3D 用的区域范围，modal 是 Flair、T1、T1c 或 T2。后端在第一次读取时生成
export function getVolume(base, modal) {
    return getFile(`${base}/volume/${modal}`)
}

// 供下载的 3D 模型（GLB）。后端在第一次读取时生成
export function getSurfaces(base) {
    return getFile(`${base}/surfaces`)
}

// 每个区域的体积和各层的面积。后端在第一次读取时计算
export function getStats(base) {
    return request({
        url: `${base}/stats`,
        baseURL: '',
        method: 'GET',
        timeout: 60000
    })
}

// 开始分割后立即返回任务，再用任务 id 查询进度
export function startSegmentJob(patientId) {
    return request({
        url: 'tumor/segment/' + patientId,
        method: 'POST'
    })
}

export function getSegmentJob(jobId) {
    return request({
        url: 'tumor/segment/jobs/' + jobId,
        method: 'GET'
    })
}

// 正在进行的任务，没有时为 null
export function getCurrentJob() {
    return request({
        url: 'tumor/segment/jobs/current',
        method: 'GET'
    })
}

export function downloadTumorFile(patientId) {
    return request({
        url: 'tumor/segment/downloadTumor',
        method: 'GET',
        params: {
            'patientId': patientId,
        },
        timeout: 0,
        responseType: 'blob'
    })
}

export function getAllNotify() {
    return request({
        url: '/tumor/notify-info',
        method: 'GET'
    })
}
