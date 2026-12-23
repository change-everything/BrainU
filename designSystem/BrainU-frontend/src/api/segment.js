import request from '@/util/request'

export function uploadFile(files, onProgress) {
    return request({
        url: 'tumor/segment/upload',
        method: 'POST',
        data: files,
        timeout: 0, // 影像文件较大，不限制上传时间
        onUploadProgress: event => onProgress && event.total && onProgress(Math.round(event.loaded / event.total * 100))
    })
}

// 一张切片的地址，base 是病例的 slices 字段。<img> 不能带请求头，后端对这类地址改看登录 cookie
export function sliceUrl(base, view, index, original) {
    return `${base}/${original ? 'original' : 'result'}/${view}/${index}`
}

export function downloadSlice(url) {
    return request({
        url,
        baseURL: '', // 地址里已经有 /api
        method: 'GET',
        timeout: 0,
        responseType: 'blob'
    })
}

// 脑和肿瘤的 3D 模型（GLB）。后端在第一次读取时生成
export function getSurfaces(base) {
    return downloadSlice(`${base}/surfaces`)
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
export function startSegmentJob(modelId, patientId) {
    return request({
        url: 'tumor/segment/' + modelId + '/' + patientId,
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
