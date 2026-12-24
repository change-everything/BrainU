import axios from 'axios'
import router from '@/router'
import { getToken, removeToken } from '@/util/auth'

const AUTH_EXPIRED = 40001

const service = axios.create({
    baseURL: '/api',
    timeout: 15000,
    withCredentials: true // 允许携带cookie
})

// 静态演示没有后端，由浏览器自己应答。其他构建里不包含这部分
if (import.meta.env.MODE === 'demo') {
    service.defaults.adapter = async config => (await import('@/demo/backend')).answer(config)
}

service.interceptors.request.use(config => {
    const token = getToken()
    if (token) {
        config.headers.Authorization = 'Bearer ' + token
    }
    return config
})

function toLogin() {
    removeToken()
    const { path, fullPath } = router.currentRoute.value
    if (path !== '/login') router.push({ path: '/login', query: { redirect: fullPath } })
    return new Error('登录已过期，请重新登录')
}

function describe(error) {
    if (error.code === 'ECONNABORTED') return '服务器响应超时，请稍后重试'
    if (!error.response) return '连不上服务器，请检查网络或后端服务是否启动'
    const { status } = error.response
    if (status === 413) return '文件太大，服务器拒绝接收'
    if (status >= 500) return `服务器处理失败（${status}），请查看后端日志`
    return `请求失败（${status}）`
}

// 成功时直接返回业务数据；失败时统一抛出带中文说明的 Error，由页面决定怎么展示
service.interceptors.response.use(async response => {
    let body = response.data
    if (body instanceof Blob) {
        if (!body.type.includes('json')) return body
        body = JSON.parse(await body.text())
    }
    if (body && body.code === AUTH_EXPIRED) throw toLogin()
    if (body && body.code !== undefined && body.code !== 0) throw new Error(body.msg || '操作失败')
    return body && body.code === 0 ? body.data : body
}, error => Promise.reject(new Error(describe(error))))

export default service
