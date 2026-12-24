import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// 后端不在本机时：BRAINU_API=https://主机/api npm run serve
const api = process.env.BRAINU_API || 'http://127.0.0.1:8000/api'

// npm run mock：由 mock/ 应答，不会访问真正的后端
const mockServer = () => ({
    name: 'brainu-mock',
    async configureServer(server) {
        const [{ default: express }, { default: mock }] = await Promise.all([import('express'), import('./mock/index.js')])
        const app = express()
        mock(app)
        server.middlewares.use(app)
    }
})

// 静态演示放到 Cloudflare 时，文件名带哈希的内容可以一直缓存
const cacheRules = () => ({
    name: 'brainu-cache-rules',
    generateBundle() {
        this.emitFile({ type: 'asset', fileName: '_headers', source: '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n' })
    }
})

export default defineConfig(({ mode }) => {
    const useMock = mode === 'mock'
    const isDemo = mode === 'demo' // 不需要后端的静态演示，见 src/demo/backend.js
    return {
        plugins: [vue(), tailwindcss(), useMock && mockServer(), isDemo && cacheRules()],
        resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
        assetsInclude: ['**/*.bin'],
        server: {
            host: '0.0.0.0',
            port: 28088,
            strictPort: true,
            proxy: useMock ? undefined : { '/api': { target: api, changeOrigin: true, rewrite: path => path.replace(/^\/api/, '') } }
        },
        build: {
            outDir: isDemo ? 'dist-demo' : 'dist',
            chunkSizeWarningLimit: 700, // Three.js 单独成块，只在登录页的背景和 3D 模型里用到
            rolldownOptions: {
                output: {
                    codeSplitting: {
                        groups: [
                            { name: 'three', test: /node_modules[\\/]three/ },
                            { name: 'dicom-parser', test: /node_modules[\\/]dicom-parser/ }, // 选了 DICOM 文件夹才下载
                            { name: 'vendor', test: /node_modules/ }
                        ]
                    }
                }
            }
        }
    }
})
