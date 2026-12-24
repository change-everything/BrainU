<script setup>
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import AppButton from './ui/AppButton.vue'
import { demo } from '@/util/demo'

const open = defineModel('open', { type: Boolean, required: true })
const KEYS = [['翻层', '滚轮、↑ ↓'], ['定位', '点按影像'], ['放大某个方向', '点按小图'], ['显示或隐藏标注', 'S'], ['切换序列', '1 2 3 4']]
const FILES = [['DICOM', '整个文件夹'], ['mha', '4 个文件，名称分别包含 T1、T1c、T2、Flair，区分大小写'], ['mha 尺寸', '240 × 240 × 155']]
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="scrim">
        <DialogContent class="dlg wide" :aria-describedby="undefined" @open-auto-focus.prevent="$event.target.focus()">
          <header><DialogTitle class="t2">帮助</DialogTitle><DialogClose as-child><AppButton kind="ghost" icon="x" aria-label="关闭" /></DialogClose></header>
          <h3>阅片操作</h3>
          <dl class="pairs"><template v-for="[name, keys] in KEYS" :key="name"><dt>{{ name }}</dt><dd>{{ keys }}</dd></template></dl>
          <template v-if="!demo">
            <h3>支持的影像</h3>
            <dl class="pairs"><template v-for="[name, text] in FILES" :key="name"><dt>{{ name }}</dt><dd>{{ text }}</dd></template></dl>
          </template>
          <template v-else>
            <h3>演示影像</h3>
            <dl class="pairs">
              <dt>来源</dt><dd><a class="lk" href="https://doi.org/10.7937/TCIA.709X-DN49" target="_blank" rel="noopener">UPENN-GBM</a>，Bakas 等，病例 00002</dd>
              <dt>许可</dt><dd><a class="lk" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a></dd>
              <dt>处理</dt><dd>已对齐、去颅骨，肿瘤由模型分割</dd>
              <template v-if="demo.offline"><dt>分割</dt><dd>播放预先算好的结果</dd></template>
            </dl>
          </template>
        </DialogContent>
      </DialogOverlay>
    </DialogPortal>
  </DialogRoot>
</template>
