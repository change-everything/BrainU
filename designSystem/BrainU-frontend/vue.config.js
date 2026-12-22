const useMock = process.env.BRAINU_MOCK === '1'
// 联调本机后端：BRAINU_API=http://127.0.0.1:8000/api npm run serve
const api = process.env.BRAINU_API || 'https://brainu.nexuracloud.cn/api'

module.exports = {
    devServer: {
        host: '0.0.0.0',  // 项目运行的IP
        port: 28088,  // 项目运行的端口
        https: false,
        // npm run mock 时由本地模拟数据应答，不会访问远程后端
        before: useMock ? app => require('./mock')(app) : undefined,
        // 开发环境跨域使用dev server解决
        proxy: useMock ? undefined : {
            '/api': {    // 匹配到/api的接口请求，我们下面将所有api请求全部加上api标识
                target: api,  // 要转发到的我们的api接口地址
                changeOrigin: true,
                pathRewrite: {
                    '^/api': ''
                }
            }
        },
    }
}
