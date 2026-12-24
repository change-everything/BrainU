<script setup>
import { onMounted, ref } from 'vue'
import AccountMenu from '@/components/AccountMenu.vue'
import AppButton from '@/components/ui/AppButton.vue'
import BrandMark from '@/components/BrandMark.vue'
import HelpDialog from '@/components/HelpDialog.vue'
import { loadDoctors } from '@/util/doctors'
import { resumeSegment, segmentJob } from '@/util/segmentJob'

const help = ref(false)
onMounted(() => {
  loadDoctors()
  resumeSegment()
})
</script>

<template>
  <div class="shell">
    <header class="top t-dark">
      <RouterLink to="/cases" class="brand"><BrandMark />BrainU</RouterLink>
      <nav aria-label="主导航"><RouterLink to="/cases">病例</RouterLink><RouterLink to="/doctors">医生</RouterLink></nav>
      <span class="gap"></span>
      <RouterLink v-if="segmentJob.status === 'running'" class="working" :to="{ path: '/cases', query: { tab: 'pending' } }" :aria-label="segmentJob.patientName + '分割中'"><i class="spin"></i><span>{{ segmentJob.patientName }}分割中</span></RouterLink>
      <AppButton kind="ghost" icon="help" aria-label="帮助" title="帮助" @click="help = true" />
      <AccountMenu />
    </header>
    <RouterView />
    <HelpDialog v-model:open="help" />
  </div>
</template>
