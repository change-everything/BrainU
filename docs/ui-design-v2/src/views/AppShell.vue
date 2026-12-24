<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import AccountMenu from '@/components/AccountMenu.vue'
import AppButton from '@/components/ui/AppButton.vue'
import BrandMark from '@/components/BrandMark.vue'
import HelpDialog from '@/components/HelpDialog.vue'
import { cases } from '@/proto/db'
import { toast } from '@/util/feedback'

const router = useRouter()
const help = ref(false)
const working = computed(() => cases.find(one => one.state === 'running'))
watch(working, (now, last) => {
  if (now || !last) return
  if (last.state === 'failed') toast(`${last.name}分割失败`, true)
  else toast(`${last.name}分割完成`)
})
</script>

<template>
  <div class="shell">
    <header class="top t-dark">
      <RouterLink to="/cases" class="brand"><BrandMark />BrainU</RouterLink>
      <nav aria-label="主导航"><RouterLink to="/cases">病例</RouterLink><RouterLink to="/doctors">医生</RouterLink></nav>
      <span class="gap"></span>
      <button v-if="working" type="button" class="working" @click="router.push('/cases?tab=pending')"><i class="spin"></i>{{ working.name }}分割中</button>
      <AppButton kind="ghost" icon="help" aria-label="帮助" title="帮助" @click="help = true" />
      <AccountMenu />
    </header>
    <RouterView />
    <HelpDialog v-model:open="help" />
  </div>
</template>
