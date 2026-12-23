<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { useRoute, useRouter } from 'vue-router'
import AccountMenu from '@/components/AccountMenu.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import BrandMark from '@/components/BrandMark.vue'
import { getAllNotify } from '@/api/segment'
import { loadDoctors } from '@/util/doctors'
import { toast } from '@/util/feedback'
import { resumeSegment, segmentJob, segmentProgress } from '@/util/segmentJob'

const NAV = [
  { path: '/cases', icon: 'cases', name: '病例' },
  { path: '/import', icon: 'upload', name: '导入' },
  { path: '/models', icon: 'model', name: '模型' },
  { path: '/doctors', icon: 'doctor', name: '医生' },
  { path: '/guide', icon: 'guide', name: '说明' }
]
const route = useRoute()
const router = useRouter()
const notices = ref([])
const noticeOpen = ref(false)
const percent = computed(() => segmentProgress(segmentJob).percent)

async function loadNotices() {
  const list = await getAllNotify().catch(() => null) // 通知不是主要内容，读取失败时不打断当前操作
  if (list) {
    notices.value = list.map(item => ({
      id: item.id, patientId: String(item.patientId), name: /【(.+)】/.exec(item.context)?.[1] || item.context, day: String(item.createTime || '').slice(5, 10)
    }))
  }
}

function openCase(id) {
  noticeOpen.value = false
  router.push({ path: '/cases', query: { tab: 'pending', id } })
}

watch(() => route.path, loadNotices)
watch(() => segmentJob.finished, () => {
  loadNotices()
  toast(`${segmentJob.patientName}的影像已分割完成`)
})
watch(() => segmentJob.status, status => {
  if (status === 'failed') toast(`${segmentJob.patientName}的影像分割没有完成`, true)
})
onMounted(() => {
  loadNotices()
  loadDoctors()
  resumeSegment()
})
</script>

<template>
  <div class="shell">
    <nav class="rail" aria-label="主导航">
      <BrandMark class="logo" />
      <RouterLink v-for="item in NAV" :key="item.path" class="nav" :to="item.path"><AppIcon :name="item.icon" />{{ item.name }}</RouterLink>
      <span class="gap"></span>
      <button v-if="segmentJob.status === 'running'" type="button" class="progress-ring" :aria-label="`正在分割${segmentJob.patientName}，${percent}%`"
        :title="'正在分割' + segmentJob.patientName" @click="openCase(segmentJob.patientId)">
        <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" /><circle cx="20" cy="20" r="16" class="on" pathLength="100" :stroke-dasharray="percent + ' 100'" /></svg>
        <b>{{ percent }}</b>
      </button>
      <PopoverRoot v-model:open="noticeOpen">
        <PopoverTrigger class="nav bell" :class="{ lit: noticeOpen }" :aria-label="`待处理 ${notices.length} 个`" @click="loadNotices">
          <AppIcon name="bell" /><i v-if="notices.length">{{ notices.length }}</i>
        </PopoverTrigger>
        <PopoverPortal>
          <PopoverContent class="pop side notices" side="right" align="end" :side-offset="10" :collision-padding="10" aria-label="等待分割的病例">
            <p class="cap">{{ notices.length ? '等待分割' : '没有等待分割的病例' }}</p>
            <button v-for="item in notices" :key="item.id" type="button" class="opt two" @click="openCase(item.patientId)"><span>{{ item.name }}</span><time>{{ item.day }}</time></button>
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>
      <AccountMenu />
    </nav>
    <RouterView />
  </div>
</template>
