<script setup>
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import { useRouter } from 'vue-router'
import AppIcon from './ui/AppIcon.vue'
import { removeToken } from '@/util/auth'
import { doctorId, myName } from '@/util/doctors'
import { theme, toggleTheme } from '@/util/theme'

const router = useRouter()

function logout() {
  removeToken()
  router.push('/login')
}
</script>

<template>
  <DropdownMenuRoot :modal="false">
    <DropdownMenuTrigger class="me">{{ myName || doctorId }}<AppIcon name="down" /></DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="pop" side="bottom" align="end" :side-offset="8" :collision-padding="12">
        <DropdownMenuItem class="opt" @select="toggleTheme"><AppIcon :name="theme === 'dark' ? 'sun' : 'moon'" />{{ theme === 'dark' ? '浅色界面' : '深色界面' }}</DropdownMenuItem>
        <DropdownMenuItem class="opt" @select="logout"><AppIcon name="out" />退出登录</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
