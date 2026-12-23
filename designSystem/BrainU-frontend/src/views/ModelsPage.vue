<script setup>
import { nextTick, onMounted, reactive, ref } from 'vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppInput from '@/components/ui/AppInput.vue'
import AppPager from '@/components/ui/AppPager.vue'
import NetworkArt from '@/components/NetworkArt.vue'
import { deleteModel, listModelPage, saveModel } from '@/api/modelInfo'
import { confirm, toast } from '@/util/feedback'

const PAGE_SIZE = 12
const SINGLE = 'U-Net模型' // 后端按这个名字决定网络结构

const rows = ref([])
const total = ref(0)
const page = ref(1)
const loading = ref(true)
const error = ref('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await listModelPage(page.value, PAGE_SIZE)
    rows.value = result.records
    total.value = result.total
  } catch (reason) {
    error.value = reason.message
  } finally {
    loading.value = false
  }
}
onMounted(load)

const editing = ref(false)
const saving = ref(false)
const draft = ref({})
const errors = reactive({ modelName: '', modelPath: '' })

function edit(model) {
  draft.value = { modelName: '', modelPath: '', ...model, modelDescribe: model.modelDescribe || '' }
  Object.assign(errors, { modelName: '', modelPath: '' })
  editing.value = true
}

async function save() {
  const model = { ...draft.value, modelName: draft.value.modelName.trim(), modelPath: draft.value.modelPath.trim() }
  errors.modelName = model.modelName ? '' : '请输入模型名称'
  errors.modelPath = !model.modelPath ? '请输入权重文件路径' : /^(\/|[A-Za-z]:[\\/])/.test(model.modelPath) ? '' : '请填写服务器上的绝对路径'
  if (errors.modelName || errors.modelPath) return nextTick(() => document.querySelector('.dlg [aria-invalid]')?.focus())
  if (saving.value) return
  saving.value = true
  try {
    await saveModel(model)
    toast(model.id ? '修改已保存' : '模型已添加')
    editing.value = false
    load()
  } catch (reason) {
    toast('没有保存：' + reason.message, true)
  } finally {
    saving.value = false
  }
}

async function remove(model) {
  if (!await confirm({ title: '删除模型？', text: `“${model.modelName}”将不再出现在分割选项里，服务器上的权重文件不受影响。`, action: '删除模型', danger: true })) return
  try {
    await deleteModel(model.id)
    toast('模型已删除')
    load()
  } catch (reason) {
    toast('没有删除：' + reason.message, true)
  }
}
</script>

<template>
  <main class="sheet solo mod">
    <header class="bar">
      <div class="who"><h1 class="h1">模型</h1><span class="sub">这里登记权重文件在服务器上的位置，不上传文件</span></div>
      <AppButton kind="primary" icon="plus" @click="edit({})">添加模型</AppButton>
    </header>
    <div v-if="error" class="empty fill"><b>模型没有读取出来</b>{{ error }}<AppButton size="s" @click="load">重新读取</AppButton></div>
    <div v-else-if="loading && !rows.length" class="empty fill" role="status"><i class="spin"></i>正在读取</div>
    <div v-else-if="!rows.length" class="empty fill"><b>还没有模型</b>添加一个模型后才能开始分割</div>
    <div v-else class="models">
      <article v-for="model in rows" :key="model.id">
        <NetworkArt :multi="model.modelName !== SINGLE" />
        <h2 class="h2">{{ model.modelName }}</h2>
        <p class="sub">{{ model.modelDescribe || '没有填写说明' }}</p>
        <p class="path small">{{ model.modelPath }}</p>
        <div class="ops"><AppButton size="s" icon="edit" @click="edit(model)">修改</AppButton><AppButton size="s" kind="ghost danger" icon="trash" @click="remove(model)">删除</AppButton></div>
      </article>
    </div>
    <AppPager v-model:page="page" class="pb-6" :total="total" :page-size="PAGE_SIZE" @update:page="load" />

    <AppDialog v-model:open="editing" :title="draft.id ? '修改模型' : '添加模型'" :action="draft.id ? '保存修改' : '添加模型'" :busy="saving" @submit="save">
      <div class="form">
        <AppInput v-model="draft.modelName" class="w" label="名称" required maxlength="100" :error="errors.modelName" :note="`MONAI 的权重会自动识别。其他权重在名称正好是“${SINGLE}”时按普通 U-Net 加载，否则按多模态 U-Net 加载。`" />
        <AppInput v-model="draft.modelPath" class="w" label="权重文件路径" required maxlength="512" placeholder="/opt/brainu/models/best_epoch.pth" :error="errors.modelPath" />
        <AppInput v-model="draft.modelDescribe" class="w" label="说明" area maxlength="1000" />
      </div>
    </AppDialog>
  </main>
</template>
