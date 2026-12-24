<script setup>
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import AppButton from './ui/AppButton.vue'

const open = defineModel('open', { type: Boolean, required: true })
const KEYS = [['翻层', '滚轮、↑ ↓'], ['定位', '点按影像'], ['放大某个方向', '点按小图'], ['显示或隐藏标注', 'S'], ['切换序列', '1 2 3 4']]
const FILES = [['DICOM', '整个文件夹'], ['mha', 'T1、T1c、T2、FLAIR 各一个，可以带标注 OT，240 × 240 × 155']]
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="scrim">
        <DialogContent class="dlg wide" :aria-describedby="undefined" @open-auto-focus.prevent="$event.target.focus()">
          <header><DialogTitle class="t2">帮助</DialogTitle><DialogClose as-child><AppButton kind="ghost" icon="x" aria-label="关闭" /></DialogClose></header>
          <h3>阅片操作</h3>
          <dl class="pairs"><template v-for="[name, keys] in KEYS" :key="name"><dt>{{ name }}</dt><dd>{{ keys }}</dd></template></dl>
          <h3>支持的影像</h3>
          <dl class="pairs"><template v-for="[name, text] in FILES" :key="name"><dt>{{ name }}</dt><dd>{{ text }}</dd></template></dl>
          <p class="from">原型影像：UPENN-GBM-00002，<a href="https://doi.org/10.7937/TCIA.709X-DN49" target="_blank" rel="noopener">TCIA</a>，CC BY 4.0</p>
        </DialogContent>
      </DialogOverlay>
    </DialogPortal>
  </DialogRoot>
</template>
