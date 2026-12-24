<script setup>
import { computed, useAttrs, useId } from 'vue'
import AppIcon from './AppIcon.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps({
  label: { type: String, default: '' },
  icon: { type: String, default: '' },
  error: { type: String, default: '' },
  note: { type: String, default: '' },
  area: Boolean,
  required: Boolean
})
const model = defineModel({ type: [String, Number], default: '' })
const attrs = useAttrs()
const id = useId()
// class 留给外层，其余（placeholder、inputmode 等）都给输入框
const control = computed(() => {
  return { id, 'aria-invalid': props.error ? true : null, 'aria-describedby': props.error || props.note ? id + '-note' : null, ...attrs, class: null }
})
</script>

<template>
  <div class="field" :class="$attrs.class">
    <label v-if="label" class="lab" :for="id">{{ label }}<em v-if="required" aria-hidden="true">*</em></label>
    <label class="inp" :class="{ bad: error, area }">
      <AppIcon v-if="icon" :name="icon" />
      <textarea v-if="area" v-bind="control" v-model="model"></textarea>
      <input v-else v-bind="control" v-model="model">
    </label>
    <p v-if="error" :id="id + '-note'" class="err">{{ error }}</p>
    <p v-else-if="note" :id="id + '-note'" class="note">{{ note }}</p>
  </div>
</template>
