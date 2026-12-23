<script setup>
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import AppButton from './AppButton.vue'

defineProps({
  title: { type: String, required: true },
  action: { type: String, required: true },
  busy: Boolean
})
const open = defineModel('open', { type: Boolean, required: true })
const emit = defineEmits(['submit'])

// 默认会聚焦关闭按钮，这时按回车就把弹窗关了。触屏上只聚焦弹窗，免得一打开就弹出键盘
function focusFirst(event) {
  event.preventDefault()
  const box = event.target
  const field = matchMedia('(pointer: coarse)').matches ? null : box.querySelector('input, textarea')
  ;(field || box).focus()
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="scrim">
        <!-- 表单填到一半时，点到外面不关闭 -->
        <DialogContent class="dlg" :aria-describedby="undefined" @pointer-down-outside.prevent @interact-outside.prevent @open-auto-focus="focusFirst">
          <form novalidate @submit.prevent="emit('submit')">
            <header>
              <DialogTitle class="h2">{{ title }}</DialogTitle>
              <DialogClose as-child><AppButton kind="ghost" size="s" icon="x" aria-label="关闭" /></DialogClose>
            </header>
            <slot />
            <footer>
              <DialogClose as-child><AppButton>取消</AppButton></DialogClose>
              <AppButton type="submit" kind="primary" :busy="busy">{{ action }}</AppButton>
            </footer>
          </form>
        </DialogContent>
      </DialogOverlay>
    </DialogPortal>
  </DialogRoot>
</template>
