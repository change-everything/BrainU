<script setup>
import { computed } from 'vue'
import { SelectContent, SelectItem, SelectItemIndicator, SelectItemText, SelectPortal, SelectRoot, SelectTrigger, SelectViewport } from 'reka-ui'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  options: { type: Array, required: true }, // [{ value, label, detail }]，detail 只在展开后显示
  label: { type: String, default: '' },
  placeholder: { type: String, default: '请选择' },
  clearable: Boolean // 第一项是 placeholder，选它表示不限
})
const model = defineModel({ type: [String, Number, null], default: null })

// 组件库不接受空值作为选项，用一个不会和真实数据重复的值代替
const NONE = '\u0000'
const items = computed(() => (props.clearable ? [{ value: NONE, label: props.placeholder }, ...props.options] : props.options))
const isEmpty = value => value === null || value === undefined || value === ''
const value = computed({
  get: () => (isEmpty(model.value) ? (props.clearable ? NONE : undefined) : model.value),
  set: picked => { model.value = picked === NONE ? null : picked }
})
const shown = computed(() => props.options.find(option => option.value === model.value)?.label)
</script>

<template>
  <div class="field">
    <span v-if="label" class="lab">{{ label }}</span>
    <SelectRoot v-model="value">
      <SelectTrigger class="inp pick" :aria-label="label || $attrs['aria-label'] || placeholder"><span :class="{ none: !shown }">{{ shown || placeholder }}</span><AppIcon name="down" /></SelectTrigger>
      <SelectPortal>
        <SelectContent class="pop" position="popper" :side-offset="6" :collision-padding="10" :body-lock="false">
          <SelectViewport>
            <SelectItem v-for="item in items" :key="item.value" class="opt" :value="item.value">
              <div class="tx"><SelectItemText>{{ item.label }}</SelectItemText><small v-if="item.detail">{{ item.detail }}</small></div><SelectItemIndicator as-child><AppIcon name="check" /></SelectItemIndicator>
            </SelectItem>
          </SelectViewport>
        </SelectContent>
      </SelectPortal>
    </SelectRoot>
  </div>
</template>
