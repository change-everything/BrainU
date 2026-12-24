export function formatDate(value, withTime = false) {
    if (value === null || value === undefined || value === '') return ''
    const date = Array.isArray(value)
        ? new Date(value[0], value[1] - 1, value[2], value[3] || 0, value[4] || 0)
        : new Date(value)
    if (isNaN(date)) return String(value)
    const pad = n => String(n).padStart(2, '0')
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    return withTime ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}` : day
}

export function formatGender(value) {
    return { 0: '女', 1: '男' }[value] || '性别未填'
}

export function formatAge(value) {
    return value === null || value === undefined || value === '' ? '年龄未填' : value + ' 岁'
}

export function maskIdcard(value) {
    return value && value.length > 10 ? value.slice(0, 6) + '*'.repeat(value.length - 10) + value.slice(-4) : value
}

export function formatElapsed(ms) {
    const seconds = Math.max(0, Math.floor(ms / 1000))
    return `${Math.floor(seconds / 60)} 分 ${String(seconds % 60).padStart(2, '0')} 秒`
}

export function saveBlob(blob, fileName) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    link.click()
    URL.revokeObjectURL(url)
}
