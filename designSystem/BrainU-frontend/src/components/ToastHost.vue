<script setup>
import { ToastDescription, ToastProvider, ToastRoot, ToastViewport } from 'reka-ui'
import AppIcon from './ui/AppIcon.vue'
import { toasts } from '@/util/feedback'

function remove(id) {
  const at = toasts.findIndex(item => item.id === id)
  if (at >= 0) toasts.splice(at, 1)
}
</script>

<template>
  <ToastProvider label="提示" swipe-direction="up">
    <!-- 出错的提示多留一会儿 -->
    <ToastRoot v-for="item in toasts" :key="item.id" class="toast" :class="{ bad: item.bad }" :duration="item.bad ? 6000 : 3000" @update:open="$event || remove(item.id)">
      <AppIcon :name="item.bad ? 'warn' : 'check'" /><ToastDescription>{{ item.text }}</ToastDescription>
    </ToastRoot>
    <ToastViewport class="toasts" label="提示（{hotkey}）" />
  </ToastProvider>
</template>
