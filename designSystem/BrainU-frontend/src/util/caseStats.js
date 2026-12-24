import { ref, watchEffect } from 'vue'
import { getStats } from '@/api/segment'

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

function prepare({ volumes, planes }) {
    const layers = Object.fromEntries(Object.entries(planes).map(([plane, { brain: area, edema, tumor, necrosis }]) => {
        const core = tumor.map((value, i) => value + necrosis[i])
        const whole = core.map((value, i) => value + edema[i])
        // 零星的亮点不算脑
        const brain = range(area, Math.max(...area) * 0.02) ?? [0, area.length - 1]
        // 打开病例时先看强化和坏死合起来最大的一层，没有时看水肿最大的一层
        const widest = [core, whole].find(areas => range(areas))
        const start = widest ? widest.indexOf(Math.max(...widest)) : Math.round((brain[0] + brain[1]) / 2)
        return [plane, { brain, whole: range(whole), core: range(core), start }]
    }))
    return { volumes, total: volumes.edema + volumes.tumor + volumes.necrosis, layers }
}

// 从哪一层开始、到哪一层结束，没有时是 null
function range(areas, limit = 0) {
    const first = areas.findIndex(value => value > limit)
    return first < 0 ? null : [first, areas.findLastIndex(value => value > limit)]
}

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
