<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { Check, Trash2 } from 'lucide-vue-next'
import type { Property, SelectOption } from '../types'
import { colors } from './db'

const props = defineProps<{ property: Property; selected: string[]; multiple: boolean }>()
const emit = defineEmits<{ toggle: [id: string]; create: [name: string]; remove: [id: string]; recolor: [id: string, color: SelectOption['color']] }>()
const query = ref('')
const input = ref<HTMLInputElement>()
const editing = ref<string | null>(null)
const options = computed(() => props.property.options ?? [])
const visible = computed(() => options.value.filter(o => o.name.toLowerCase().includes(query.value.trim().toLowerCase())))
const exact = computed(() => options.value.some(o => o.name.toLowerCase() === query.value.trim().toLowerCase()))

function submit() {
  const name = query.value.trim()
  if (!name) return
  const match = options.value.find(o => o.name.toLowerCase() === name.toLowerCase())
  if (match) emit('toggle', match.id)
  else emit('create', name)
  query.value = ''
}
onMounted(() => void nextTick(() => input.value?.focus()))
</script>

<template>
  <div class="option-picker">
    <input ref="input" v-model="query" class="field" :placeholder="multiple ? 'Search or create tags…' : 'Search or create an option…'" @keydown.enter.prevent="submit" />
    <div class="menu-label">{{ query && !exact ? 'Press Enter to create' : 'Select an option' }}</div>
    <div v-for="item in visible" :key="item.id" class="option-row">
      <button class="menu-item" @click="emit('toggle', item.id)">
        <span class="tag" :class="'tag-' + item.color">{{ item.name }}</span>
        <Check v-if="selected.includes(item.id)" class="hint" />
      </button>
      <button class="icon-btn" :aria-label="'Edit ' + item.name" @click="editing = editing === item.id ? null : item.id">⋯</button>
      <div v-if="editing === item.id" class="option-edit">
        <div class="swatches">
          <button v-for="color in colors" :key="color" class="swatch" :aria-label="color" :title="color" @click="emit('recolor', item.id, color)">
            <span class="tag" :class="'tag-' + color">&nbsp;</span>
          </button>
        </div>
        <button class="menu-item danger" @click="emit('remove', item.id); editing = null"><Trash2 /> Delete option</button>
      </div>
    </div>
    <button v-if="query.trim() && !exact" class="menu-item" @click="submit">Create <span class="tag tag-gray">{{ query.trim() }}</span></button>
  </div>
</template>
