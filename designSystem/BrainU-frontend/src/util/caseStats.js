import { ref, watchEffect } from 'vue'
import { getStats } from '@/api/segment'

// 界面上的肿瘤区域，从外到里。key 与后端 stats.py、surfaces.py 的名称一致
export const REGIONS = [
    { key: 'edema', name: '水肿', color: 'var(--ede)' },
    { key: 'tumor', name: '增强肿瘤', color: 'var(--core)' },
    { key: 'necrosis', name: '坏死/非增强', color: 'var(--nec)' }
]
export const allRegions = () => ({ edema: true, tumor: true, necrosis: true })

const KEEP = 60
const cache = new Map()

function fetchStats(base) {
    let request = cache.get(base)
    if (!request) {
        request = getStats(base).then(prepare)
        request.catch(() => cache.delete(base)) // 失败的不保留，下次重新读取
    }
    cache.delete(base)
    cache.set(base, request)
    if (cache.size > KEEP) cache.delete(cache.keys().next().value)
    return request
}

const sum = list => list.reduce((a, b) => a + b, 0)

function prepare({ volumes, planes }) {
    const layers = {}
    Object.entries(planes).forEach(([plane, { brain, edema, tumor, necrosis }]) => {
        const total = edema.map((value, i) => value + tumor[i] + necrosis[i])
        layers[plane] = {
            brain: extent(brain),
            // 层谱从外到里叠着画：外圈的高度包含里面的区域
            edema: total,
            tumor: tumor.map((value, i) => value + necrosis[i]),
            necrosis,
            // 肿瘤最大的一层，打开病例时先看这里
            peak: sum(total) ? total.indexOf(Math.max(...total)) : middle(extent(brain))
        }
    })
    return { volumes, total: volumes.edema + volumes.tumor + volumes.necrosis, layers }
}

// 脑从哪一层开始、到哪一层结束。零星的亮点不算
function extent(brain) {
    const limit = Math.max(...brain) * 0.02
    const first = brain.findIndex(value => value > limit)
    const last = brain.findLastIndex(value => value > limit)
    return first < 0 ? [0, brain.length - 1] : [first, last]
}

const middle = ([first, last]) => Math.round((first + last) / 2)

// 跟随 base 读取，换病例时只显示当前病例的结果
export function useStats(base) {
    const stats = ref(null)
    const error = ref('')
    const attempt = ref(0)
    watchEffect(onCleanup => {
        void attempt.value
        const url = base()
        let current = true
        onCleanup(() => { current = false })
        stats.value = null
        error.value = ''
        if (!url) return
        fetchStats(url).then(value => { if (current) stats.value = value }, reason => { if (current) error.value = reason.message })
    })
    return { stats, statsError: error, retryStats: () => { attempt.value++ } }
}

export function formatVolume(value) {
    return value > 0 && value < 0.05 ? '<0.1' : value.toFixed(1)
}
