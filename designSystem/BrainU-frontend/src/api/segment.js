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

export function getPicUrl(path) {
    return request({
        url: 'tumor/segment/previewPicUrl',
        method: 'GET',
        params: {
            'rootPath': path
        }
    })
}

export function changePicUrl(path, key) {
    return request({
        url: 'tumor/segment/changePicUrl/' + key,
        method: 'GET',
        params: {
            'rootPath': path
        }
    })
}

export function downloadPic(bucketFileName, originalFilename) {
    return request({
        url: 'tumor/segment/downloadFile',
        method: 'GET',
        params: {
            'bucketFileName': bucketFileName,
            'originalFilename': originalFilename
        },
        timeout: 0,
        responseType: 'blob'
    })
}

export function segment(modelId, patientId) {
    return request({
        url: 'tumor/segment/' + modelId + '/' + patientId,
        method: 'GET',
        timeout: 1800000 // 与后端 brainu.ai.read-timeout 一致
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
