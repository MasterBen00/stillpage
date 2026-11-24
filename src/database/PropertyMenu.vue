<script setup lang="ts">
import { ref } from 'vue'
import { Trash2 } from 'lucide-vue-next'
import type { PropType, Property } from '../types'
import { typeLabels } from './db'
import TypeIcon from './TypeIcon.vue'
import type { DatabaseApi } from './useDatabase'

const props = defineProps<{ property: Property; db: DatabaseApi }>()
const emit = defineEmits<{ close: [] }>()
const name = ref(props.property.name)

function rename() {
  const next = name.value.trim()
  if (next && next !== props.property.name) props.db.updateProperty({ ...props.property, name: next })
}
function setType(type: PropType) {
  rename()
  props.db.changeType({ ...props.property, name: name.value.trim() || props.property.name }, type)
  emit('close')
}
function remove() {
  props.db.removeProperty(props.property.id)
  emit('close')
}
</script>

<template>
  <div>
    <input v-model="name" class="field" aria-label="Property name" @blur="rename" @keydown.enter.prevent="rename(); emit('close')" />
    <div class="menu-label">Type</div>
    <button v-for="(label, type) in typeLabels" :key="type" class="menu-item" :class="{ active: property.type === type }" @click="setType(type)">
      <TypeIcon :type="type" /> {{ label }}
    </button>
    <div class="menu-sep"></div>
    <button class="menu-item danger" @click="remove"><Trash2 /> Delete property</button>
  </div>
</template>
