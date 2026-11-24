<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { ExternalLink } from 'lucide-vue-next'
import Popover from '../Popover.vue'
import OptionPicker from './OptionPicker.vue'
import type { PropValue, Property } from '../types'
import type { DatabaseApi } from './useDatabase'

const props = defineProps<{ property: Property; value: PropValue; db: DatabaseApi }>()
const emit = defineEmits<{ update: [value: PropValue] }>()
const anchor = ref<HTMLElement>()
const input = ref<HTMLInputElement>()
const open = ref(false)
const draft = ref('')
const editing = ref(false)

const liveProperty = computed(() => props.db.schema.value.properties.find(p => p.id === props.property.id) ?? props.property)
const selectedIds = computed(() => Array.isArray(props.value) ? props.value : typeof props.value === 'string' && props.value ? [props.value] : [])
const selectedOptions = computed(() => selectedIds.value
  .map(id => liveProperty.value.options?.find(o => o.id === id))
  .filter((o): o is NonNullable<typeof o> => o !== undefined))

function startEdit() {
  if (editing.value) return
  draft.value = props.value === null || props.value === undefined ? '' : String(props.value)
  editing.value = true
  void nextTick(() => input.value?.focus())
}
function commit() {
  if (!editing.value) return
  editing.value = false
  const text = draft.value.trim()
  const current = props.value === null || props.value === undefined ? '' : String(props.value)
  if (text === current) return
  if (props.property.type === 'number') {
    const n = Number.parseFloat(text)
    emit('update', text === '' || !Number.isFinite(n) ? null : n)
  } else emit('update', text || null)
}

function toggle(id: string) {
  if (props.property.type === 'multi_select') {
    emit('update', selectedIds.value.includes(id) ? selectedIds.value.filter(v => v !== id) : [...selectedIds.value, id])
  } else {
    emit('update', selectedIds.value[0] === id ? null : id)
    open.value = false
  }
}
function create(name: string) {
  const created = props.db.createOption(liveProperty.value, name)
  if (props.property.type === 'multi_select') emit('update', [...selectedIds.value, created.id])
  else { emit('update', created.id); open.value = false }
}
function safeUrl(value: PropValue) {
  const text = String(value ?? '')
  return /^https?:\/\//i.test(text) ? text : 'https://' + text
}
</script>

<template>
  <div class="cell" :class="'cell-' + property.type">
    <label v-if="property.type === 'checkbox'" class="cell-check">
      <input type="checkbox" :checked="value === true" :aria-label="property.name" @change="emit('update', ($event.target as HTMLInputElement).checked)" />
    </label>

    <input v-else-if="property.type === 'date'" class="cell-input" type="date" :value="typeof value === 'string' ? value : ''"
      :aria-label="property.name" @change="emit('update', ($event.target as HTMLInputElement).value || null)" />

    <template v-else-if="property.type === 'select' || property.type === 'multi_select'">
      <button ref="anchor" class="cell-button" :aria-label="'Edit ' + property.name" @click="open = !open">
        <span v-for="o in selectedOptions" :key="o.id" class="tag" :class="'tag-' + o.color">{{ o.name }}</span>
        <span v-if="!selectedOptions.length" class="cell-empty">Empty</span>
      </button>
      <Popover v-if="open" :anchor="anchor" width="260px" @close="open = false">
        <OptionPicker :property="liveProperty" :selected="selectedIds" :multiple="property.type === 'multi_select'"
          @toggle="toggle" @create="create" @remove="id => db.removeOption(liveProperty, id)"
          @recolor="(id, color) => db.recolor(liveProperty, id, color)" />
      </Popover>
    </template>

    <template v-else>
      <input v-if="editing" ref="input" v-model="draft" class="cell-input" :type="property.type === 'number' ? 'number' : 'text'"
        :aria-label="property.name" @blur="commit" @keydown.enter.prevent="commit" @keydown.esc.prevent="editing = false" />
      <button v-else class="cell-button" :aria-label="'Edit ' + property.name" @click="startEdit">
        <span v-if="value === null || value === undefined || value === ''" class="cell-empty">Empty</span>
        <span v-else class="cell-text" :class="{ 'cell-number': property.type === 'number' }">{{ value }}</span>
      </button>
      <a v-if="property.type === 'url' && value && !editing" class="icon-btn cell-open" :href="safeUrl(value)" target="_blank"
        rel="noopener noreferrer" aria-label="Open link"><ExternalLink /></a>
    </template>
  </div>
</template>
