<script setup lang="ts">
import { ref, watch } from 'vue'
import type { CommandItem } from './suggest'

const props = defineProps<{ items: CommandItem[]; command: (item: CommandItem) => void; label?: string }>()
const active = ref(0)
const list = ref<HTMLElement>()
watch(() => props.items, () => { active.value = 0 })
watch(active, index => list.value?.querySelectorAll('.menu-item')[index]?.scrollIntoView({ block: 'nearest' }))

function onKeyDown(event: KeyboardEvent) {
  if (!props.items.length) return false
  if (event.key === 'ArrowDown') { active.value = (active.value + 1) % props.items.length; return true }
  if (event.key === 'ArrowUp') { active.value = (active.value + props.items.length - 1) % props.items.length; return true }
  if (event.key === 'Enter' || event.key === 'Tab') { const item = props.items[active.value]; if (item) props.command(item); return true }
  return false
}
defineExpose({ onKeyDown })
</script>

<template>
  <div ref="list" class="menu command-menu" role="listbox" @mousedown.prevent>
    <div class="menu-label">{{ label ?? 'Blocks' }}</div>
    <button v-for="(item, index) in items" :key="item.title" class="menu-item" :class="{ active: index === active }"
      role="option" :aria-selected="index === active" @mouseenter="active = index" @click="command(item)">
      <span class="menu-icon">{{ item.icon }}</span>
      <span class="menu-item-text"><span>{{ item.title }}</span><small v-if="item.description">{{ item.description }}</small></span>
    </button>
    <div v-if="!items.length" class="side-empty">No results</div>
  </div>
</template>
