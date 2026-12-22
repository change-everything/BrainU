<template>
  <div class="login">
    <section class="login__box" aria-hidden="true">
      <div class="login__film">
        <div v-for="modal in modals" :key="modal.name" class="login__slice">
          <img :src="modal.src" alt="">
          <img :src="tumor" alt="" class="login__tumor">
          <span>{{ modal.name }}</span>
        </div>
      </div>
      <p>同一层脑部 MRI 的四个模态，叠加肿瘤分割结果</p>
    </section>

    <main class="login__panel">
      <div class="login__brand"><brand-mark /><span>BrainU</span></div>
      <h1>登录脑肿瘤分割平台</h1>
      <el-form ref="form" :model="form" :rules="rules" label-position="top" hide-required-asterisk
        @submit.native.prevent="submit">
        <el-form-item label="医生工号" prop="username">
          <el-input v-model.trim="form.username" name="username" autocomplete="username" inputmode="numeric" autofocus />
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input v-model="form.password" name="password" type="password" autocomplete="current-password" show-password />
        </el-form-item>
        <p v-if="error" class="login__error" role="alert">{{ error }}</p>
        <el-button type="primary" native-type="submit" :loading="loading">登录</el-button>
      </el-form>
      <p class="login__notice">用于教学和科研，未经医疗器械认证，不能作为诊断依据。</p>
    </main>
  </div>
</template>

<script>
import { login } from '@/api/auth'
import { setToken } from '@/util/auth'
import BrandMark from '@/components/BrandMark'

export default {
  name: 'Login',
  components: { BrandMark },
  data() {
    return {
      modals: [
        { name: 'Flair', src: require('@/assets/images/film/flair.jpg') },
        { name: 'T1', src: require('@/assets/images/film/t1.jpg') },
        { name: 'T1c', src: require('@/assets/images/film/t1c.jpg') },
        { name: 'T2', src: require('@/assets/images/film/t2.jpg') }
      ],
      tumor: require('@/assets/images/film/tumor.png'),
      form: { username: '', password: '' },
      rules: {
        username: [
          { required: true, message: '请输入医生工号', trigger: 'blur' },
          { pattern: /^\d+$/, message: '工号只包含数字', trigger: 'blur' }
        ],
        password: [{ required: true, message: '请输入密码', trigger: 'blur' }]
      },
      loading: false,
      error: ''
    }
  },
  methods: {
    async submit() {
      const valid = await this.$refs.form.validate().catch(() => false)
      if (!valid || this.loading) return
      this.loading = true
      this.error = ''
      try {
        const user = await login(this.form)
        setToken(user.token)
        const redirect = String(this.$route.query.redirect || '/')
        // 只接受站内路径，避免登录后被带到外部网站
        this.$router.push(/^\/(?![/\\])/.test(redirect) ? redirect : '/').catch(() => {})
      } catch (error) {
        this.error = error.message === '登录失败' ? '工号或密码不正确' : error.message
      } finally {
        this.loading = false
      }
    }
  }
}
</script>

<style lang="scss" scoped>
.login { min-height: 100%; display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(380px, 1fr); background: var(--sheet); }

/* 观片灯：中间亮、四周稍暗的灯箱 */
.login__box {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 20px; padding: 40px;
  background: radial-gradient(ellipse at center, #f3f8fc 0%, #dbe7f1 55%, #bdd0e0 100%);
  p { color: var(--ink-soft); }
}
.login__film {
  width: min(100%, 78vh, 720px); display: grid; grid-template-columns: 1fr 1fr; overflow: hidden;
  background: #000; border-radius: 14px; animation: light-on .7s steps(5) both;
}
.login__slice {
  position: relative; aspect-ratio: 1;
  img { display: block; width: 100%; height: 100%; }
  span { position: absolute; left: 20px; top: 16px; color: #e9eef3; font-size: 14px; }
}
.login__tumor { position: absolute; inset: 0; opacity: .82; animation: segment-in 1.1s .9s ease-out both; }

.login__panel {
  display: flex; flex-direction: column; justify-content: center; width: 100%; max-width: 440px; margin: 0 auto; padding: 40px;
  h1 { margin-bottom: 28px; font-size: 24px; line-height: 1.35; }
  .el-button { width: 100%; height: 44px; margin-top: 8px; font-size: 15px; }
}
.login__brand { display: flex; align-items: center; gap: 10px; margin-bottom: 40px; font-size: 20px; font-weight: 700; .brand-mark { width: 40px; } }
.login__error { margin-bottom: 12px; color: var(--danger); }
.login__notice { margin-top: 32px; color: var(--ink-soft); font-size: 13px; }

@keyframes light-on { 0% { filter: brightness(.1); } 40% { filter: brightness(.7); } 60% { filter: brightness(.3); } 100% { filter: brightness(1); } }
@keyframes segment-in { from { opacity: 0; } }

@media (max-width: 860px) {
  .login { grid-template-columns: 1fr; align-content: start; }
  .login__box { padding: 20px; gap: 12px; p { font-size: 13px; } }
  .login__film { width: min(100%, 300px); }
  .login__slice span { left: 10px; top: 8px; font-size: 12px; }
  .login__panel { padding: 28px 20px 40px; }
  .login__brand { margin-bottom: 20px; }
}
</style>
