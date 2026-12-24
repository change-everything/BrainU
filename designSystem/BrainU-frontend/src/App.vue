<script setup>
import { ConfigProvider } from 'reka-ui'
import ConfirmHost from '@/components/ConfirmHost.vue'
import DemoMark from '@/components/DemoMark.vue'
import ToastHost from '@/components/ToastHost.vue'
import { demo, loadDemo } from '@/util/demo'

loadDemo()
</script>

<template>
  <ConfigProvider locale="zh-CN" :scroll-body="false">
    <RouterView />
    <ConfirmHost />
    <ToastHost />
    <DemoMark v-if="demo" />
  </ConfigProvider>
</template>
