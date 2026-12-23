<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppButton from '@/components/ui/AppButton.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import BrandMark from '@/components/BrandMark.vue'
import { login } from '@/api/auth'
import { setToken } from '@/util/auth'
import { theme } from '@/util/theme'

const route = useRoute()
const router = useRouter()
const form = reactive({ username: '', password: '' })
const visible = ref(false)
const busy = ref(false)
const error = ref('')
const wrong = ref('') // 哪一栏有问题
const inputs = { username: ref(null), password: ref(null) }
const { username: usernameInput, password: passwordInput } = inputs

function clear() {
  error.value = wrong.value = ''
}
function reject(field, text) {
  wrong.value = field
  error.value = text
  inputs[field].value.focus()
}

async function submit() {
  if (busy.value) return
  clear()
  const username = form.username.trim()
  if (!username) return reject('username', '请输入医生工号')
  if (!/^\d+$/.test(username)) return reject('username', '工号只包含数字')
  if (!form.password) return reject('password', '请输入密码')
  busy.value = true
  try {
    const user = await login({ username, password: form.password })
    setToken(user.token)
    const redirect = String(route.query.redirect || '/')
    // 只接受站内路径，避免登录后被带到外部网站
    await router.push(/^\/(?![/\\])/.test(redirect) ? redirect : '/')
  } catch (reason) {
    error.value = reason.message === '登录失败' ? '工号或密码不正确' : reason.message
  } finally {
    busy.value = false
  }
}

// ---------- 背景的大脑 ----------
const art = ref(null)
const colors = computed(() => (theme.value === 'dark'
  ? { dark: true, ink: '#d3d8e2', tip: '#8aa9ff', edema: '#5b82f7', core: '#7598ff', weight: { ink: [0.3, 1.75], edema: [0.4, 1.7], core: [0.8, 2.3] } }
  : { dark: false, ink: '#14171e', tip: '#2759e6', edema: '#2759e6', core: '#2759e6', weight: { ink: [0.3, 1.9], edema: [0.45, 2.1], core: [1.1, 2.7] } }))
let engraving = null
let left = false

function place(width, height) {
  if (width <= 720) {
    const unit = Math.min(width * 0.94 / 166, height * 0.36 / 129)
    return { x: width * 0.5, y: 70 + unit * 62, unit }
  }
  const unit = Math.max(3.7, Math.min(width * 0.59 / 166, height * 0.8 / 129))
  return { x: Math.max(width * 0.665, 480 + unit * 84), y: height * 0.5, unit }
}

const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
function look(event) {
  if (!engraving || calm || event.pointerType === 'touch') return
  engraving.look(-(event.clientX / window.innerWidth - 0.5) * 0.34, (event.clientY / window.innerHeight - 0.5) * 0.1)
}

watch(colors, value => engraving?.paint(value))
onMounted(async () => {
  try {
    // 先让表单能用，再读取 Three.js 和模型
    const { createEngraving } = await import('@/scene/engraving')
    if (left) return
    const created = await createEngraving(art.value, { still: calm, colors: colors.value, place })
    if (left) return created.dispose()
    engraving = created
    engraving.paint(colors.value)
  } catch {
    // 只是装饰。浏览器没有开启 WebGL 时不显示，不影响登录
  }
})
onBeforeUnmount(() => {
  left = true
  engraving?.dispose()
})
</script>

<template>
  <div class="login" @pointermove="look">
    <div ref="art" class="login__art" role="img" aria-label="由扫描层组成的大脑，蓝色部分是肿瘤"></div>
    <div class="login__brand"><BrandMark />BrainU</div>
    <main class="login__main">
      <h1>脑肿瘤<br>分割平台</h1>
      <form novalidate @submit.prevent="submit">
        <div class="pair" :class="{ bad: error }">
          <label :class="{ bad: wrong === 'username' }">
            <span>工号</span>
            <input ref="usernameInput" v-model="form.username" name="username" inputmode="numeric" autocomplete="username" :aria-invalid="wrong === 'username'" @input="clear">
          </label>
          <label :class="{ bad: wrong === 'password' }">
            <span>密码</span>
            <input ref="passwordInput" v-model="form.password" name="password" :type="visible ? 'text' : 'password'" autocomplete="current-password"
              :aria-invalid="wrong === 'password'" @input="clear">
            <button type="button" :aria-label="visible ? '隐藏密码' : '显示密码'" :aria-pressed="visible" @click="visible = !visible"><AppIcon :name="visible ? 'eye' : 'eyeoff'" /></button>
          </label>
        </div>
        <p class="login__err" role="alert">{{ error }}</p>
        <AppButton type="submit" kind="primary" :busy="busy">{{ busy ? '正在登录' : '登录' }}</AppButton>
      </form>
    </main>
    <p class="login__fine small">用于教学和科研，未经医疗器械认证，不能作为诊断依据。</p>
    <p class="login__cap small">一条线是一层扫描，蓝色是分割出的肿瘤</p>
  </div>
</template>
