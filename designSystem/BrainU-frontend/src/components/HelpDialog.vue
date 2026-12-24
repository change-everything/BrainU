<script setup>
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import AppButton from './ui/AppButton.vue'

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
          <h3>支持的影像</h3>
          <dl class="pairs"><template v-for="[name, text] in FILES" :key="name"><dt>{{ name }}</dt><dd>{{ text }}</dd></template></dl>
        </DialogContent>
      </DialogOverlay>
    </DialogPortal>
  </DialogRoot>
</template>
