<script setup>
import { ref, watch } from 'vue'
import { AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogOverlay, AlertDialogPortal, AlertDialogRoot, AlertDialogTitle } from 'reka-ui'
import AppButton from './ui/AppButton.vue'
import { question } from '@/util/feedback'

const open = ref(false)
const shown = ref({}) // 关闭动画期间文字还要在
let resolve = null

watch(question, value => {
  if (!value) return
  resolve?.(false)
  ;({ resolve } = value)
  shown.value = value
  open.value = true
})

function answer(value) {
  open.value = false
  resolve?.(value)
  resolve = question.value = null
}
</script>

<template>
  <AlertDialogRoot :open="open" @update:open="$event || answer(false)">
    <AlertDialogPortal>
      <AlertDialogOverlay class="scrim">
        <AlertDialogContent class="dlg confirm">
          <header><AlertDialogTitle class="t2">{{ shown.title }}</AlertDialogTitle></header>
          <AlertDialogDescription class="quiet">{{ shown.text }}</AlertDialogDescription>
          <footer>
            <AlertDialogCancel as-child><AppButton>取消</AppButton></AlertDialogCancel>
            <AppButton :kind="shown.danger ? 'primary danger' : 'primary'" @click="answer(true)">{{ shown.action }}</AppButton>
          </footer>
        </AlertDialogContent>
      </AlertDialogOverlay>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>
