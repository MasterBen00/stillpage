<script setup lang="ts">
import { Calendar, CheckSquare, ChevronDownCircle, Hash, Link, List, Text, Type } from 'lucide-vue-next'
import type { PropType } from '../types'

defineProps<{ type: PropType | 'title' }>()
</script>

<template>
  <Type v-if="type === 'title'" class="type-icon" aria-hidden="true" />
  <Text v-else-if="type === 'text'" class="type-icon" aria-hidden="true" />
  <Hash v-else-if="type === 'number'" class="type-icon" aria-hidden="true" />
  <ChevronDownCircle v-else-if="type === 'select'" class="type-icon" aria-hidden="true" />
  <List v-else-if="type === 'multi_select'" class="type-icon" aria-hidden="true" />
  <Calendar v-else-if="type === 'date'" class="type-icon" aria-hidden="true" />
  <CheckSquare v-else-if="type === 'checkbox'" class="type-icon" aria-hidden="true" />
  <Link v-else class="type-icon" aria-hidden="true" />
</template>
