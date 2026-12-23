<script setup>
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import { useRouter } from 'vue-router'
import AppIcon from './ui/AppIcon.vue'
import { removeToken } from '@/util/auth'
import { doctorId, myName } from '@/util/doctors'
import { confirm } from '@/util/feedback'
import { theme, toggleTheme } from '@/util/theme'

defineProps({ side: { type: String, default: 'right' }, align: { type: String, default: 'end' } })
const router = useRouter()

async function logout() {
  if (!await confirm({ title: '退出登录？', text: '退出后需要重新输入工号和密码。', action: '退出登录' })) return
  removeToken()
  router.push('/login')
}
</script>

<template>
  <DropdownMenuRoot :modal="false">
    <DropdownMenuTrigger class="ava" :aria-label="(myName || '我') + '的账号'">{{ myName ? myName[0] : '我' }}</DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="pop side" :side="side" :align="align" :side-offset="10" :collision-padding="10">
        <DropdownMenuLabel class="cap">{{ myName ? `${myName}，工号 ${doctorId}` : `工号 ${doctorId}` }}</DropdownMenuLabel>
        <DropdownMenuItem class="opt" @select="toggleTheme"><AppIcon :name="theme === 'dark' ? 'sun' : 'moon'" />{{ theme === 'dark' ? '用浅色界面' : '用深色界面' }}</DropdownMenuItem>
        <DropdownMenuItem class="opt" @select="logout"><AppIcon name="out" />退出登录</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
