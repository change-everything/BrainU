<script setup>
import { PaginationEllipsis, PaginationList, PaginationListItem, PaginationNext, PaginationPrev, PaginationRoot } from 'reka-ui'
import AppIcon from './AppIcon.vue'

defineProps({ total: { type: Number, required: true }, pageSize: { type: Number, required: true } })
const page = defineModel('page', { type: Number, required: true })
</script>

<template>
  <PaginationRoot v-if="total > pageSize" v-model:page="page" :total="total" :items-per-page="pageSize" :sibling-count="1" show-edges aria-label="翻页">
    <PaginationList v-slot="{ items }" class="pager">
      <PaginationPrev aria-label="上一页"><AppIcon name="left" /></PaginationPrev>
      <template v-for="(item, i) in items" :key="i">
        <PaginationListItem v-if="item.type === 'page'" :value="item.value" :aria-label="`第 ${item.value} 页`">{{ item.value }}</PaginationListItem>
        <PaginationEllipsis v-else class="pager__gap">…</PaginationEllipsis>
      </template>
      <PaginationNext aria-label="下一页"><AppIcon name="right" /></PaginationNext>
    </PaginationList>
  </PaginationRoot>
</template>
