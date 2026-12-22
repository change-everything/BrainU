<template>
  <div class="shell">
    <header class="shell__bar">
      <router-link to="/cases" class="shell__brand"><brand-mark /><span>BrainU</span></router-link>
      <nav class="shell__nav" aria-label="主导航">
        <router-link v-for="item in nav" :key="item.path" :to="item.path">{{ item.name }}</router-link>
      </nav>

      <router-link v-if="job.status === 'running'" class="shell__job" to="/cases">
        正在分割 {{ job.patientName }} <span>{{ elapsed }}</span>
      </router-link>

      <el-popover placement="bottom-end" width="320" trigger="click" v-model="noticeOpen" @show="loadNotices">
        <p v-if="!notices.length" class="notice-empty">没有待处理的病例</p>
        <ul v-else class="notice-list">
          <li v-for="item in notices" :key="item.id">
            <button type="button" @click="openNotice(item)"><span>{{ item.context }}</span><time>{{ item.createTime }}</time></button>
          </li>
        </ul>
        <button slot="reference" type="button" class="shell__action">
          通知<b v-if="notices.length">{{ notices.length }}</b>
        </button>
      </el-popover>

      <el-dropdown trigger="click" @command="logout">
        <button type="button" class="shell__action">{{ doctorId ? '工号 ' + doctorId : '账号' }}</button>
        <el-dropdown-menu slot="dropdown">
          <el-dropdown-item>退出登录</el-dropdown-item>
        </el-dropdown-menu>
      </el-dropdown>
    </header>
    <main class="shell__main"><router-view /></main>
  </div>
</template>

<script>
import { getDoctorId, removeToken } from '@/util/auth'
import { formatDate, formatElapsed } from '@/util/format'
import { resumeSegment, segmentJob } from '@/util/segmentJob'
import { getAllNotify } from '@/api/segment'
import BrandMark from '@/components/BrandMark'

export default {
  name: 'Index',
  components: { BrandMark },
  data() {
    return {
      nav: [
        { path: '/cases', name: '病例' },
        { path: '/import', name: '导入影像' },
        { path: '/models', name: '模型' },
        { path: '/doctors', name: '医生' },
        { path: '/guide', name: '使用说明' }
      ],
      doctorId: getDoctorId(),
      notices: [],
      noticeOpen: false,
      job: segmentJob,
      now: Date.now()
    }
  },
  computed: {
    elapsed() { return formatElapsed(this.now - this.job.startedAt) }
  },
  watch: {
    'job.finished'() {
      this.loadNotices()
      this.$message.success(`${this.job.patientName}的影像已分割完成`)
    },
    '$route'() { this.loadNotices() }
  },
  created() {
    this.loadNotices()
    resumeSegment()
    this.timer = setInterval(() => { this.now = Date.now() }, 1000)
  },
  beforeDestroy() { clearInterval(this.timer) },
  methods: {
    async loadNotices() {
      try {
        const list = await getAllNotify() || []
        this.notices = list.map(item => ({ ...item, createTime: formatDate(item.createTime) }))
      } catch (error) {
        this.notices = [] // 通知不是主要内容，读取失败时不打断当前操作
      }
    },
    openNotice(item) {
      this.noticeOpen = false
      this.$router.push({ path: '/cases', query: { tab: 'pending', id: String(item.patientId) } }).catch(() => {})
    },
    logout() {
      this.$confirm('退出后需要重新输入工号和密码。', '退出登录？', {
        confirmButtonText: '退出登录', cancelButtonText: '取消'
      }).then(() => {
        removeToken()
        this.$router.push('/login')
      }).catch(() => {})
    }
  }
}
</script>

<style lang="scss" scoped>
.shell { min-height: 100%; display: flex; flex-direction: column; }
.shell__bar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 8px; height: 56px; padding: 0 20px; background: var(--sheet); border-bottom: 1px solid var(--line); }
.shell__brand { display: flex; align-items: center; gap: 8px; margin-right: 20px; color: var(--ink); font-size: 17px; font-weight: 700; text-decoration: none; .brand-mark { width: 30px; } }
.shell__nav {
  display: flex; align-self: stretch; margin-right: auto;
  a { display: flex; align-items: center; padding: 0 14px; color: var(--ink-soft); text-decoration: none; box-shadow: inset 0 -3px transparent; white-space: nowrap; }
  a:hover { color: var(--ink); }
  a.router-link-active { color: var(--ink); font-weight: 700; box-shadow: inset 0 -3px var(--action); }
  a:focus-visible { outline-offset: -3px; }
}
.shell__job { padding: 5px 12px; color: var(--action-deep); background: var(--action-wash); border-radius: 4px; text-decoration: none; white-space: nowrap; span { margin-left: 6px; } }
.shell__action {
  height: 36px; padding: 0 12px; color: var(--ink); background: none; border: 0; border-radius: 4px; cursor: pointer; white-space: nowrap;
  &:hover { background: var(--action-wash); }
  b { display: inline-block; min-width: 20px; margin-left: 6px; padding: 0 5px; color: #fff; background: var(--action); border-radius: 10px; font-size: 12px; line-height: 20px; }
}
.shell__main { flex: 1; min-width: 0; }

.notice-empty { padding: 12px 4px; color: var(--ink-soft); }
.notice-list {
  max-height: 360px; overflow-y: auto;
  button { width: 100%; padding: 10px 8px; color: var(--ink); background: none; border: 0; border-radius: 4px; text-align: left; cursor: pointer; }
  button:hover { background: var(--action-wash); }
  span, time { display: block; }
  time { color: var(--ink-soft); font-size: 13px; }
}

@media (max-width: 860px) {
  .shell__bar { flex-wrap: wrap; height: auto; padding: 8px 12px 0; }
  .shell__brand { margin-right: auto; }
  .shell__nav { order: 9; width: 100%; height: 42px; margin: 0; overflow-x: auto; a { padding: 0 12px; } }
}
</style>
