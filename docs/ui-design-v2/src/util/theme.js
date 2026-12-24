import { ref, watch } from 'vue'

const KEY = 'brainu-theme'

// index.html 已经按上次的选择或系统设置定好了，这里接着用
export const theme = ref(document.documentElement.classList.contains('t-dark') ? 'dark' : 'light')

watch(theme, value => {
    document.documentElement.className = 't-' + value
}, { flush: 'sync' })

export function toggleTheme() {
    theme.value = theme.value === 'dark' ? 'light' : 'dark'
    try {
        localStorage.setItem(KEY, theme.value)
    } catch {
        // 浏览器禁用了存储，只在这次打开时有效
    }
}
