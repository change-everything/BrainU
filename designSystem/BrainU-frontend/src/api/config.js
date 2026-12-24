import request from '@/util/request'

// 不需要登录。{ demo: { username, password } }，没有开启演示模式时 demo 是 null
export function getConfig() {
    return request({
        url: '/config',
        method: 'GET'
    })
}
