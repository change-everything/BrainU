import { ref } from 'vue'
import { getConfig } from '@/api/config'

// 演示模式的默认账号，没有开启时是 null。开启时只能查看和分割，页面不显示导入、修改和删除。
// offline 表示静态演示，没有后端，见 src/demo/backend.js
export const demo = ref(null)

export function loadDemo() {
    return getConfig().then(config => { demo.value = config.demo }).catch(() => {
        // 连不上后端时，页面自己会提示
    })
}
