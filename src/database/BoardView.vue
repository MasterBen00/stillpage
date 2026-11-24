<script setup lang="ts">
import { computed, ref } from 'vue'
import { Plus } from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import { pageTitle } from '../store'
import type { DbView, PageMeta } from '../types'
import { formatDate, option } from './db'
import type { DatabaseApi } from './useDatabase'

const props = defineProps<{ rows: PageMeta[]; db: DatabaseApi; view: DbView }>()
const router = useRouter()
const dragging = ref<string | null>(null)
const over = ref<string | null>(null)

const group = computed(() => props.db.schema.value.properties.find(p => p.id === props.view.groupBy && p.type === 'select'))
const selectProps = computed(() => props.db.schema.value.properties.filter(p => p.type === 'select'))
const cardProps = computed(() => props.db.schema.value.properties.filter(p => p.id !== group.value?.id && ['select', 'multi_select', 'date', 'checkbox'].includes(p.type)))

const columns = computed(() => {
  const property = group.value
  if (!property) return []
  const known = new Set(property.options?.map(o => o.id))
  const lanes = [
    { id: '', name: 'No ' + property.name, color: 'gray' as const, rows: props.rows.filter(r => !r.props[property.id] || !known.has(r.props[property.id] as string)) },
    ...(property.options ?? []).map(o => ({ ...o, rows: props.rows.filter(r => r.props[property.id] === o.id) })),
  ]
  // The "No value" lane only shows while something is in it (or while dragging, so cards can be cleared).
  return lanes.filter((lane, index) => index > 0 || lane.rows.length || dragging.value)
})

function drop(lane: string) {
  const id = dragging.value
  dragging.value = null
  over.value = null
  const row = props.rows.find(r => r.id === id)
  const property = group.value
  if (!row || !property || (row.props[property.id] ?? '') === lane) return
  props.db.setValue(row, property.id, lane || null)
}

function tagsFor(row: PageMeta) {
  const out: { key: string; name: string; color: string }[] = []
  for (const property of cardProps.value) {
    const value = row.props[property.id]
    if (property.type === 'date' && typeof value === 'string' && value) out.push({ key: property.id, name: formatDate(value), color: 'date' })
    else if (property.type === 'checkbox' && value === true) out.push({ key: property.id, name: '✓ ' + property.name, color: 'gray' })
    else {
      const ids = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
      for (const id of ids) {
        const o = property.options?.find(item => item.id === id)
        if (o) out.push({ key: property.id + id, name: o.name, color: o.color })
      }
    }
  }
  return out
}

function groupBy(id: string) { props.db.updateView({ ...props.view, groupBy: id }) }
function addStatus() {
  const property = props.db.addProperty('select')
  props.db.updateProperty({ ...property, name: 'Status', options: [option('To do', 'gray'), option('Doing', 'blue'), option('Done', 'green')] })
  groupBy(property.id)
}
</script>

<template>
  <div v-if="!group" class="board-empty">
    <p>A board groups rows by a <strong>Select</strong> property.</p>
    <div class="board-empty-actions">
      <button v-for="property in selectProps" :key="property.id" class="btn" @click="groupBy(property.id)">Group by {{ property.name }}</button>
      <button v-if="!selectProps.length" class="btn" @click="addStatus">Add a Select property</button>
    </div>
  </div>
  <div v-else class="board">
    <section v-for="lane in columns" :key="lane.id" class="lane" :class="{ over: over === lane.id }"
      @dragover.prevent="over = lane.id" @dragleave.self="over = null" @drop.prevent="drop(lane.id)">
      <header class="lane-head">
        <span class="tag" :class="'tag-' + lane.color">{{ lane.name }}</span>
        <span class="lane-count">{{ lane.rows.length }}</span>
      </header>
      <article v-for="row in lane.rows" :key="row.id" class="card" :class="{ ghost: dragging === row.id }" draggable="true" tabindex="0"
        @dragstart="dragging = row.id" @dragend="dragging = null; over = null" @click="router.push('/' + row.id)" @keydown.enter="router.push('/' + row.id)">
        <strong><span v-if="row.icon" class="page-emoji">{{ row.icon }}</span>{{ pageTitle(row) }}</strong>
        <div v-if="tagsFor(row).length" class="card-tags">
          <span v-for="tag in tagsFor(row)" :key="tag.key" class="tag" :class="tag.color === 'date' ? 'card-date' : 'tag-' + tag.color">{{ tag.name }}</span>
        </div>
      </article>
      <button class="add-row" @click="db.addRow(lane.id ? { [group.id]: lane.id } : {})"><Plus /> New</button>
    </section>
  </div>
</template>
