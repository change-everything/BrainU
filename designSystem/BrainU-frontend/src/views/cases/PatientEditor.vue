<script setup>
import { ref, watch } from 'vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import PatientForm from '@/components/PatientForm.vue'
import { savePatient } from '@/api/patient'
import { toast } from '@/util/feedback'

const props = defineProps({ patient: { type: Object, required: true } })
const open = defineModel('open', { type: Boolean, required: true })
const emit = defineEmits(['saved'])

const draft = ref({})
const form = ref(null)
const saving = ref(false)

watch(open, value => { if (value) draft.value = { ...props.patient } }, { immediate: true })

async function save() {
  const patient = form.value.validate()
  if (!patient || saving.value) return
  saving.value = true
  try {
    await savePatient(patient)
    toast('修改已保存')
    open.value = false
    emit('saved')
  } catch (error) {
    toast('没有保存：' + error.message, true)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppDialog v-model:open="open" title="修改患者信息" action="保存修改" :busy="saving" @submit="save"><PatientForm ref="form" v-model="draft" /></AppDialog>
</template>
