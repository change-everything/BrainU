<script setup>
import { ConfigProvider } from 'reka-ui'
import ConfirmHost from '@/components/ConfirmHost.vue'
import ToastHost from '@/components/ToastHost.vue'
</script>

<template>
  <ConfigProvider locale="zh-CN" :scroll-body="false">
    <RouterView />
    <ConfirmHost />
    <ToastHost />
  </ConfigProvider>
</template>
