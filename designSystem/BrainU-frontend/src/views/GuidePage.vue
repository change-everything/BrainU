<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppButton from '@/components/ui/AppButton.vue'
import LayerSpectrum from '@/components/LayerSpectrum.vue'
import { REGIONS } from '@/util/caseStats'
import { MODALITIES } from '@/util/modalities'

const router = useRouter()
// 示意用的层谱，不是真实病例
const bump = (center, up, down, height) => Array.from({ length: 155 }, (_, i) => {
  const share = Math.max(0, 1 - Math.abs((i - center) / (i > center ? up : down)) ** 2.2)
  return share * share * height * (1 + 0.1 * Math.sin(i * 0.53) + 0.07 * Math.sin(i * 1.31))
})
const sample = { brain: [40, 142], edema: bump(95, 31, 30, 30), tumor: bump(95, 23, 24, 16), necrosis: bump(95, 13, 15, 5) }
const layer = ref(95)
const area = computed(() => sample.edema[layer.value].toFixed(1))
</script>

<template>
  <main class="sheet solo">
    <header class="bar"><div class="who"><h1 class="h1">使用说明</h1></div></header>
    <ol class="guide">
      <li>
        <div>
          <h2 class="h2">导入影像</h2>
          <p>选一个病例文件夹，填写患者信息。里面要有同一次扫描的四个 mha 文件，尺寸是 240 × 240 × 155，文件名区分大小写。标注可有可无，有的话会在后端日志里记录 Dice。</p>
          <AppButton size="s" @click="router.push('/import')">去导入</AppButton>
        </div>
        <dl><template v-for="item in MODALITIES" :key="item.key"><dt>{{ item.name }}</dt><dd>{{ item.example }}</dd></template></dl>
      </li>
      <li>
        <div><h2 class="h2">开始分割</h2><p>导入后不会自动分割。在“待分割”里选中病例，点“开始分割”。一次只处理一个病例，等待时可以离开页面。</p></div>
        <div class="pic"><LayerSpectrum busy label="正在分割的示意" /><p class="small sub">有 GPU 时约几秒，只用 CPU 时约一两分钟</p></div>
      </li>
      <li>
        <div><h2 class="h2">查看结果</h2><p>拖动影像下面的层谱翻层。色带越高，这一层的肿瘤越大。全屏阅片可以同时看三个方向和 3D 影像，在图上点按让其他方向跳到同一位置，按 S 对比原始影像。</p></div>
        <div class="pic">
          <LayerSpectrum v-model="layer" :layers="sample" scrub label="示意的层" :text="`第 ${layer + 1} 层，${area} 平方厘米`" />
          <p class="small sub keys"><span v-for="region in REGIONS" :key="region.key"><i class="dot" :style="{ '--c': region.color }"></i>{{ region.name }}</span></p>
        </div>
      </li>
      <li>
        <div><h2 class="h2">下载</h2><p>病例页可以下载完整的 mha 分割文件。全屏阅片里可以下载正在看的这一层，或者 GLB 格式的 3D 模型。</p></div>
      </li>
    </ol>
    <p class="sub guide__fine">BrainU 用于教学和科研，未经医疗器械认证，分割结果不能作为诊断或治疗的依据。</p>
  </main>
</template>
