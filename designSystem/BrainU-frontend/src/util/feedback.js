import { reactive, shallowRef } from 'vue'

// 顶部的提示，由 ToastHost 显示
export const toasts = reactive([])
let count = 0

export function toast(text, bad = false) {
    toasts.push({ id: ++count, text, bad })
    if (toasts.length > 3) toasts.shift()
}

// 需要再确认一次的操作，由 ConfirmHost 显示。返回是否确认
export const question = shallowRef(null)

export function confirm(options) {
    return new Promise(resolve => { question.value = { ...options, resolve } })
}
