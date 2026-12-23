<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger, RadioGroupItem, RadioGroupRoot } from 'reka-ui'
import AppButton from '@/components/ui/AppButton.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import AppSegment from '@/components/ui/AppSegment.vue'
import LayerSpectrum from '@/components/LayerSpectrum.vue'
import RegionList from '@/components/RegionList.vue'
import SliceImage from '@/components/SliceImage.vue'
import { deletePatient } from '@/api/patient'
import { downloadTumorFile } from '@/api/segment'
import { allRegions, formatVolume, useStats } from '@/util/caseStats'
import { confirm, toast } from '@/util/feedback'
import { formatAge, formatDate, formatElapsed, formatGender, maskIdcard, saveBlob } from '@/util/format'
import { frames, PLANES } from '@/util/geometry'
import { segmentJob, segmentProgress, startSegment } from '@/util/segmentJob'
import { wheelSteps } from '@/util/wheel'

// 用到 Three.js 的部分，打开时才下载
const BrainView = defineAsyncComponent(() => import('@/components/BrainView.vue'))
const CaseViewer = defineAsyncComponent(() => import('@/views/viewer/CaseViewer.vue'))

const props = defineProps({
  patient: { type: Object, required: true },
  models: { type: Array, required: true },
  modelsError: { type: String, default: '' }
})
const emit = defineEmits(['back', 'edit', 'deleted'])

// ---------- 影像 ----------
const { stats, statsError, retryStats } = useStats(() => props.patient.slices)
const position = ref(null) // { se, seSide, seFont }，三个方向各在第几层，从 0 开始
const show = ref(allRegions())
const view = ref('slice')
const viewing = ref(false)
const frame = computed(() => frames(stats.value).se)
// 打开时停在肿瘤最大的一层。面积没有算出来时从中间开始
watch([stats, statsError], () => {
  if (position.value || (!stats.value && !statsError.value)) return
  const { se, seSide, seFont } = stats.value?.layers ?? {}
  position.value = { se: se?.peak ?? 77, seSide: seSide?.peak ?? 120, seFont: seFont?.peak ?? 120 }
}, { immediate: true })

const layer = computed({
  get: () => position.value.se,
  set: value => { position.value = { ...position.value, se: Math.max(0, Math.min(PLANES.se.count - 1, value)) } }
})
const wheel = wheelSteps(steps => { if (position.value) layer.value += steps })

// ---------- 分割 ----------
const modelId = ref('')
const mine = computed(() => segmentJob.patientId === props.patient.id)
const busy = computed(() => segmentJob.status === 'running')
const running = computed(() => busy.value && mine.value)
const failed = computed(() => segmentJob.status === 'failed' && mine.value)
const progress = computed(() => segmentProgress(segmentJob))
const now = ref(Date.now())
const timer = setInterval(() => { now.value = Date.now() }, 1000)
onBeforeUnmount(() => clearInterval(timer))

// 只有一个模型时直接选中；失败后保留上次用的模型，方便重试
function pickModel() {
  if (modelId.value) return
  const last = failed.value && props.models.find(model => model.id === segmentJob.modelId)
  const only = props.models.length === 1 && props.models[0]
  if (last || only) modelId.value = (last || only).id
}
watch([() => props.models, failed], pickModel)
onMounted(pickModel)

function start() {
  now.value = Date.now()
  startSegment(props.patient, modelId.value)
}

// ---------- 病例 ----------
const showId = ref(false)
const downloading = ref(false)

async function download() {
  downloading.value = true
  try {
    const file = await downloadTumorFile(props.patient.id)
    if (!file.size) throw new Error('服务器上找不到这个病例的分割文件')
    saveBlob(file, `brainTumor-${props.patient.id}.mha`)
  } catch (error) {
    toast('没有下载：' + error.message, true)
  } finally {
    downloading.value = false
  }
}

async function remove() {
  const { id, patientName } = props.patient
  if (!await confirm({ title: '删除病例？', text: `将删除${patientName}的病例信息，删除后无法恢复。`, action: '删除病例', danger: true })) return
  try {
    await deletePatient(id)
    toast('病例已删除')
    emit('deleted')
  } catch (error) {
    toast('没有删除：' + error.message, true)
  }
}
</script>

<template>
  <header class="bar">
    <AppButton class="back" kind="ghost" icon="left" aria-label="返回列表" @click="emit('back')" />
    <div class="who"><h2 class="h1">{{ patient.patientName }}</h2><span class="sub">{{ formatGender(patient.patientGender) }}，{{ formatAge(patient.patientAge) }}</span></div>
    <template v-if="patient.slices">
      <AppButton class="wide" icon="download" :busy="downloading" aria-label="下载分割文件" @click="download">下载分割文件</AppButton>
      <AppButton kind="primary" icon="full" :disabled="!position" aria-label="全屏阅片" @click="viewing = true">全屏阅片</AppButton>
    </template>
    <DropdownMenuRoot :modal="false">
      <DropdownMenuTrigger as-child><AppButton kind="ghost" icon="more" aria-label="更多" /></DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="pop" align="end" :side-offset="6" :collision-padding="10">
          <DropdownMenuItem class="opt" @select="emit('edit')"><AppIcon name="edit" />修改患者信息</DropdownMenuItem>
          <DropdownMenuItem v-if="patient.isHandle" class="opt danger" @select="remove"><AppIcon name="trash" />删除病例</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
  </header>

  <div class="body">
    <div class="left">
      <template v-if="patient.slices">
        <div class="film t-dark" @wheel.prevent="wheel">
          <template v-if="position">
            <SliceImage v-if="view === 'slice'" :base="patient.slices" :index="layer" :frame="frame" :show="show" :alt="`${patient.patientName}的轴位切片，第 ${layer + 1} 层`" ahead />
            <BrainView v-else :base="patient.slices" :index="layer" :show="show" />
          </template>
          <div v-else class="slice__message" role="status"><i class="spin"></i>正在读取影像</div>
          <AppSegment v-model="view" class="onfilm" label="显示方式" :options="[{ value: 'slice', label: '切片' }, { value: '3d', label: '3D' }]" />
          <template v-if="view === 'slice'"><span class="or r">右</span><span class="or l">左</span></template>
        </div>
        <div v-if="position" class="scrub">
          <div class="scrub__sp"><LayerSpectrum v-model="layer" :layers="stats?.layers.se" :show="show" scrub label="轴位的层" :text="`第 ${layer + 1} 层，共 155 层`" /></div>
          <p class="small sub"><span>{{ PLANES.se.ends[0] }}</span><b>第 {{ layer + 1 }} 层，共 {{ PLANES.se.count }} 层</b><span>{{ PLANES.se.ends[1] }}</span></p>
        </div>
      </template>

      <div v-else-if="running" class="wait" role="status">
        <div class="wait__sp"><LayerSpectrum :progress="progress.layers" label="分割进度" /></div>
        <h3 class="h1">{{ progress.text }}</h3>
        <p class="sub">已用 {{ formatElapsed(now - segmentJob.startedAt) }}。可以离开这个页面，完成后会提示。</p>
      </div>

      <form v-else class="wait" @submit.prevent="start">
        <div class="wait__sp"><LayerSpectrum :progress="0" label="还没有分割" /></div>
        <p v-if="failed" class="note-bar bad" role="alert"><AppIcon name="warn" />分割没有完成：{{ segmentJob.error }}</p>
        <h3 v-else-if="models.length" class="h1">选一个模型开始分割</h3>
        <p v-if="modelsError" class="note-bar bad"><AppIcon name="warn" />模型没有读取出来：{{ modelsError }}</p>
        <p v-else-if="!models.length" class="sub">还没有模型，先到<RouterLink class="lk" to="/models">模型</RouterLink>页添加</p>
        <RadioGroupRoot v-model="modelId" class="choose" aria-label="分割模型">
          <RadioGroupItem v-for="model in models" :key="model.id" :value="model.id">
            <span class="rad"></span><span><b>{{ model.modelName }}</b><span class="sub small">{{ model.modelDescribe || '没有填写说明' }}</span></span>
          </RadioGroupItem>
        </RadioGroupRoot>
        <AppButton type="submit" kind="primary" size="l" :disabled="!modelId || busy">{{ failed ? '重新分割' : '开始分割' }}</AppButton>
        <p v-if="busy" class="small sub">{{ segmentJob.patientName }}正在分割，完成后才能开始下一个</p>
      </form>
    </div>

    <aside class="info">
      <section v-if="patient.slices">
        <h3>肿瘤体积</h3>
        <p v-if="stats" class="big">{{ formatVolume(stats.total) }}<small>ml</small></p>
        <p v-else-if="statsError" class="sub mb-2">没有算出来：{{ statsError }}<button type="button" class="lk" @click="retryStats">重试</button></p>
        <p v-else class="sub mb-2" role="status">正在计算</p>
        <RegionList v-model="show" :volumes="stats?.volumes" />
      </section>
      <section>
        <h3>患者</h3>
        <dl>
          <dt>电话</dt><dd>{{ patient.patientPhone || '未填' }}</dd>
          <dt>身份证号</dt>
          <dd>{{ (showId ? patient.patientIdcard : maskIdcard(patient.patientIdcard)) || '未填' }}<button v-if="patient.patientIdcard" type="button" class="lk" @click="showId = !showId">{{ showId ? '隐藏' : '显示' }}</button></dd>
          <dt>病例号</dt><dd>{{ patient.id }}</dd>
        </dl>
      </section>
      <section>
        <h3>记录</h3>
        <dl>
          <template v-if="patient.createTime"><dt>导入</dt><dd>{{ formatDate(patient.createTime, true) }}</dd></template>
          <template v-if="patient.isHandle && patient.updateTime"><dt>分割</dt><dd>{{ formatDate(patient.updateTime, true) }}</dd></template>
          <template v-if="patient.handleByName"><dt>医生</dt><dd>{{ patient.handleByName }}</dd></template>
        </dl>
      </section>
    </aside>
  </div>

  <CaseViewer v-if="viewing" v-model:open="viewing" v-model:position="position" v-model:show="show" :patient="patient" :stats="stats" />
</template>
