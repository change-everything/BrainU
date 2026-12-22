<template>
  <section class="detail" aria-label="病例详情">
    <div class="detail__stage">
      <film-sheet :blank="!patient.slices" class="detail__film">
        <img v-if="patient.slices && !imageFailed" :src="preview" :alt="patient.patientName + '的轴位切片，叠加肿瘤分割结果'" @error="imageFailed = true">
        <div v-else class="detail__message" role="status">
          <template v-if="imageFailed"><strong>切片没有加载出来</strong>服务器上可能没有这个病例的切片，请联系管理员重新生成</template>
          <template v-else-if="running"><strong>{{ progress.text }}</strong>已用 {{ elapsed }}
            <i class="detail__scan" :class="{ 'is-measured': progress.percent }" :style="{ '--done': progress.percent + '%' }"></i>
            可以离开或刷新这个页面，完成后会提示</template>
          <template v-else>
            <template v-if="failed"><strong>分割没有完成</strong>{{ job.error }}</template>
            <template v-else><strong>尚未分割</strong>完成后这里会显示影像</template>
            <form class="detail__start" @submit.prevent="start">
              <el-select v-model="modelId" placeholder="选择分割模型" aria-label="分割模型" :disabled="busy" no-data-text="还没有模型，请先到“模型”页添加">
                <el-option v-for="model in models" :key="model.id" :label="model.modelName" :value="model.id" />
              </el-select>
              <el-button type="primary" native-type="submit" :disabled="!modelId || busy">{{ failed ? '重新分割' : '开始分割' }}</el-button>
            </form>
            <span v-if="modelsError" class="detail__error">模型列表没有读取出来：{{ modelsError }}</span>
            <span v-else-if="busy">{{ job.patientName }}正在分割，完成后才能开始下一个</span>
          </template>
        </div>
        <template #topLeft>{{ patient.patientName }}<br>{{ gender }}，{{ age }}</template>
        <template #topRight><template v-if="patient.slices">Flair 轴位<br>第 81 层，共 155 层</template><template v-else>未分割</template></template>
        <template #bottomLeft>病例号 {{ patient.id }}</template>
      </film-sheet>
    </div>

    <aside class="detail__side">
      <div v-if="patient.slices" class="detail__actions">
        <el-button type="primary" @click="$emit('view')">打开影像工作站</el-button>
        <el-button :loading="downloading" @click="download">下载分割文件</el-button>
      </div>

      <dl>
        <div><dt>电话</dt><dd>{{ patient.patientPhone || '未填' }}</dd></div>
        <div><dt>身份证号</dt><dd>
          {{ (showId ? patient.patientIdcard : maskedId) || '未填' }}
          <el-button v-if="patient.patientIdcard" type="text" @click="showId = !showId">{{ showId ? '隐藏' : '显示' }}</el-button>
        </dd></div>
        <div v-if="patient.createTime"><dt>导入时间</dt><dd>{{ time(patient.createTime) }}</dd></div>
        <div v-if="patient.isHandle && patient.updateTime"><dt>分割时间</dt><dd>{{ time(patient.updateTime) }}</dd></div>
        <div v-if="patient.handleByName"><dt>处理医生</dt><dd>{{ patient.handleByName }}</dd></div>
      </dl>
      <div class="detail__manage">
        <el-button type="text" @click="$emit('edit')">修改患者信息</el-button>
        <el-button v-if="patient.isHandle" type="text" class="is-danger" @click="remove">删除病例</el-button>
      </div>
    </aside>
  </section>
</template>

<script>
import { deletePatient } from '@/api/patient'
import { downloadTumorFile, sliceUrl } from '@/api/segment'
import { segmentJob, segmentProgress, startSegment } from '@/util/segmentJob'
import { formatAge, formatDate, formatElapsed, formatGender, maskIdcard, saveBlob } from '@/util/format'
import FilmSheet from '@/components/FilmSheet'

export default {
  name: 'CaseDetail',
  components: { FilmSheet },
  props: {
    patient: { type: Object, required: true },
    models: { type: Array, default: () => [] },
    modelsError: { type: String, default: '' }
  },
  data() {
    return { modelId: '', showId: false, imageFailed: false, downloading: false, job: segmentJob, now: Date.now() }
  },
  computed: {
    gender() { return formatGender(this.patient.patientGender) },
    age() { return formatAge(this.patient.patientAge) },
    maskedId() { return maskIdcard(this.patient.patientIdcard) },
    preview() { return sliceUrl(this.patient.slices, 'se', 80) },
    busy() { return this.job.status === 'running' },
    mine() { return this.job.patientId === this.patient.id },
    running() { return this.busy && this.mine },
    failed() { return this.job.status === 'failed' && this.mine },
    elapsed() { return formatElapsed(this.now - this.job.startedAt) },
    progress() { return segmentProgress(this.job) }
  },
  watch: {
    models: { immediate: true, handler: 'pickModel' },
    failed: 'pickModel',
    'patient.slices'() { this.imageFailed = false }
  },
  created() { this.timer = setInterval(() => { this.now = Date.now() }, 1000) },
  beforeDestroy() { clearInterval(this.timer) },
  methods: {
    // 只有一个模型时直接选中；失败后保留上次用的模型，方便重试
    pickModel() {
      if (this.modelId) return
      const last = this.failed && this.models.find(model => model.id === this.job.modelId)
      const only = this.models.length === 1 && this.models[0]
      if (last || only) this.modelId = (last || only).id
    },
    time: value => formatDate(value, true),
    start() {
      this.now = Date.now()
      startSegment(this.patient, this.modelId)
    },
    async download() {
      this.downloading = true
      try {
        const file = await downloadTumorFile(this.patient.id)
        if (!file.size) throw new Error('服务器上找不到这个病例的分割文件')
        saveBlob(file, `brainTumor-${this.patient.id}.mha`)
      } catch (error) {
        this.$message.error('没有下载：' + error.message)
      } finally {
        this.downloading = false
      }
    },
    async remove() {
      try {
        await this.$confirm(`将删除${this.patient.patientName}的病例信息，删除后无法恢复。`, '删除病例？', {
          confirmButtonText: '删除病例', cancelButtonText: '取消', confirmButtonClass: 'is-danger'
        })
      } catch (cancelled) {
        return
      }
      try {
        await deletePatient(this.patient.id)
        this.$message.success('病例已删除')
        this.$emit('deleted')
      } catch (error) {
        this.$message.error('没有删除：' + error.message)
      }
    }
  }
}
</script>

<style lang="scss" scoped>
.detail { min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 296px; }
/* 胶片始终是正方形，取可用宽高中较小的一边 */
.detail__stage { min-width: 0; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 24px; container-type: size; }
.detail__film { width: min(100cqw, 100cqh); height: min(100cqw, 100cqh); }
.detail__message {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 80px 32px; text-align: center;
  > strong { margin-bottom: 4px; font-size: 20px; }
}
.detail__start { width: 100%; max-width: 380px; display: flex; gap: 8px; margin: 20px 0 10px; .el-select { flex: 1; min-width: 0; } }
.detail__error { color: var(--danger); }
.detail__scan {
  position: relative; width: 200px; height: 3px; margin: 16px 0; overflow: hidden; background: rgba(23, 33, 43, .16);
  &::after { content: ""; position: absolute; inset: 0 60% 0 0; background: var(--action); animation: scan 1.6s ease-in-out infinite alternate; }
  &.is-measured::after { inset: 0 auto 0 0; width: var(--done); animation: none; }
}
@keyframes scan { from { transform: translateX(0); } to { transform: translateX(150%); } }

.detail__side { overflow-y: auto; padding: 24px 24px 24px 0; }
.detail__actions {
  display: flex; flex-direction: column; gap: 10px; margin-bottom: 24px;
  .el-button { width: 100%; height: 42px; margin: 0; }
}
.detail__side dl > div { padding: 10px 0; border-top: 1px solid #cdd9e4; }
.detail__side dt { color: var(--ink-soft); font-size: 13px; }
.detail__side dd { overflow-wrap: anywhere; .el-button { margin-left: 6px; padding: 0; } }
.detail__manage { display: flex; justify-content: space-between; padding-top: 8px; border-top: 1px solid #cdd9e4; .el-button { margin: 0; } }

@media (max-width: 480px) { .detail__start { flex-direction: column; } }
@media (max-width: 1140px) {
  .detail { overflow-y: auto; grid-template-columns: 1fr; align-content: start; }
  .detail__stage { height: min(60vh, 92vw); }
  .detail__side { overflow: visible; padding: 0 24px 24px; }
}
</style>
