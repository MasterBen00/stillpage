<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowDownUp, Columns3, Filter as FilterIcon, Plus, Table2, Trash2, X } from 'lucide-vue-next'
import Popover from '../Popover.vue'
import type { DbView, Filter, FilterOp } from '../types'
import BoardView from './BoardView.vue'
import TableView from './TableView.vue'
import { applyView, newId, opLabels, opsFor, TITLE } from './db'
import { useDatabase } from './useDatabase'

const props = defineProps<{ databaseId: string }>()
const db = useDatabase(() => props.databaseId)
function storedView() { try { return localStorage.getItem('stillpage-view-' + props.databaseId) ?? '' } catch { return '' } }
const activeId = ref<string>(storedView())
const view = computed(() => db.schema.value.views.find(v => v.id === activeId.value) ?? db.schema.value.views[0]!)
const rows = computed(() => applyView([...db.rows.value], view.value, db.schema.value.properties))
watch(activeId, id => { try { localStorage.setItem('stillpage-view-' + props.databaseId, id) } catch { /* optional */ } })

const popover = ref<{ kind: 'filter' | 'sort' | 'view' | 'add-view'; anchor: HTMLElement } | null>(null)
const renaming = ref('')
function open(kind: 'filter' | 'sort' | 'view' | 'add-view', event: MouseEvent) {
  renaming.value = view.value.name
  popover.value = popover.value?.kind === kind ? null : { kind, anchor: event.currentTarget as HTMLElement }
}

const fields = computed(() => [{ id: TITLE, name: 'Name', type: 'title' as const }, ...db.schema.value.properties])
const fieldType = (prop: string) => fields.value.find(f => f.id === prop)?.type ?? 'text'
const fieldOptions = (prop: string) => db.schema.value.properties.find(p => p.id === prop)?.options ?? []

function update(patch: Partial<DbView>) { db.updateView({ ...view.value, ...patch }) }
function addFilter() {
  const prop = fields.value[0]!.id
  update({ filters: [...view.value.filters, { id: newId(), prop, op: opsFor('title')[0]!, value: '' }] })
}
function setFilter(index: number, patch: Partial<Filter>) {
  const filters = view.value.filters.map((f, i) => {
    if (i !== index) return f
    const next = { ...f, ...patch }
    if (patch.prop) { next.op = opsFor(fieldType(patch.prop))[0]!; next.value = '' }
    return next
  })
  update({ filters })
}
function addSort() {
  const used = new Set(view.value.sorts.map(s => s.prop))
  const prop = fields.value.find(f => !used.has(f.id))?.id
  if (prop) update({ sorts: [...view.value.sorts, { prop, dir: 'asc' }] })
}
function addView(type: DbView['type']) {
  activeId.value = db.addView(type).id
  popover.value = null
}
function renameView() {
  const name = renaming.value.trim()
  if (name && name !== view.value.name) update({ name })
}
function deleteView() {
  db.removeView(view.value.id)
  activeId.value = db.schema.value.views[0]?.id ?? ''
  popover.value = null
}
const needsValue = (op: FilterOp) => !['is_empty', 'not_empty', 'checked', 'unchecked'].includes(op)
</script>

<template>
  <div class="database">
    <div class="db-bar">
      <div class="db-tabs" role="tablist">
        <button v-for="v in db.schema.value.views" :key="v.id" class="db-tab" role="tab" :aria-selected="v.id === view.id"
          @click="v.id === view.id ? open('view', $event) : (activeId = v.id)">
          <Columns3 v-if="v.type === 'board'" /><Table2 v-else /> {{ v.name }}
        </button>
        <button class="icon-btn" aria-label="Add view" title="Add view" @click="open('add-view', $event)"><Plus /></button>
      </div>
      <div class="db-tools">
        <button class="btn btn-ghost" :class="{ on: view.filters.length }" @click="open('filter', $event)"><FilterIcon /> Filter<span v-if="view.filters.length" class="count">{{ view.filters.length }}</span></button>
        <button class="btn btn-ghost" :class="{ on: view.sorts.length }" @click="open('sort', $event)"><ArrowDownUp /> Sort<span v-if="view.sorts.length" class="count">{{ view.sorts.length }}</span></button>
        <button class="btn btn-primary" @click="db.addRow()"><Plus /> New</button>
      </div>
    </div>

    <TableView v-if="view.type === 'table'" :rows="rows" :db="db" />
    <BoardView v-else :rows="rows" :db="db" :view="view" />

    <Popover v-if="popover?.kind === 'add-view'" :anchor="popover.anchor" @close="popover = null">
      <div class="menu-label">Add a view</div>
      <button class="menu-item" @click="addView('table')"><Table2 /> Table</button>
      <button class="menu-item" @click="addView('board')"><Columns3 /> Board</button>
    </Popover>

    <Popover v-if="popover?.kind === 'view'" :anchor="popover.anchor" width="250px" @close="renameView(); popover = null">
      <input v-model="renaming" class="field" aria-label="View name" @keydown.enter.prevent="renameView(); popover = null" />
      <template v-if="view.type === 'board'">
        <div class="menu-label">Group by</div>
        <button v-for="p in db.schema.value.properties.filter(p => p.type === 'select')" :key="p.id" class="menu-item" :class="{ active: view.groupBy === p.id }" @click="update({ groupBy: p.id })">{{ p.name }}</button>
      </template>
      <div class="menu-sep"></div>
      <button class="menu-item danger" :disabled="db.schema.value.views.length <= 1" @click="deleteView"><Trash2 /> Delete view</button>
    </Popover>

    <Popover v-if="popover?.kind === 'filter'" :anchor="popover.anchor" width="min(460px, 94vw)" @close="popover = null">
      <div class="menu-label">Filters</div>
      <div v-for="(filter, index) in view.filters" :key="filter.id" class="rule">
        <select class="field" :value="filter.prop" aria-label="Property" @change="setFilter(index, { prop: ($event.target as HTMLSelectElement).value })">
          <option v-for="f in fields" :key="f.id" :value="f.id">{{ f.name }}</option>
        </select>
        <select class="field" :value="filter.op" aria-label="Condition" @change="setFilter(index, { op: ($event.target as HTMLSelectElement).value as FilterOp })">
          <option v-for="op in opsFor(fieldType(filter.prop))" :key="op" :value="op">{{ opLabels[op] }}</option>
        </select>
        <template v-if="needsValue(filter.op)">
          <select v-if="['select', 'multi_select'].includes(fieldType(filter.prop))" class="field" :value="filter.value" aria-label="Value"
            @change="setFilter(index, { value: ($event.target as HTMLSelectElement).value })">
            <option value="">Choose…</option>
            <option v-for="o in fieldOptions(filter.prop)" :key="o.id" :value="o.id">{{ o.name }}</option>
          </select>
          <input v-else class="field" :type="fieldType(filter.prop) === 'date' ? 'date' : fieldType(filter.prop) === 'number' ? 'number' : 'text'"
            :value="filter.value" placeholder="Value" aria-label="Value" @change="setFilter(index, { value: ($event.target as HTMLInputElement).value })" />
        </template>
        <button class="icon-btn" aria-label="Remove filter" @click="update({ filters: view.filters.filter((_, i) => i !== index) })"><X /></button>
      </div>
      <button class="menu-item" @click="addFilter"><Plus /> Add a filter</button>
    </Popover>

    <Popover v-if="popover?.kind === 'sort'" :anchor="popover.anchor" width="min(380px, 94vw)" @close="popover = null">
      <div class="menu-label">Sorts</div>
      <div v-for="(sort, index) in view.sorts" :key="sort.prop" class="rule">
        <select class="field" :value="sort.prop" aria-label="Property"
          @change="update({ sorts: view.sorts.map((s, i) => i === index ? { ...s, prop: ($event.target as HTMLSelectElement).value } : s) })">
          <option v-for="f in fields" :key="f.id" :value="f.id">{{ f.name }}</option>
        </select>
        <select class="field" :value="sort.dir" aria-label="Direction"
          @change="update({ sorts: view.sorts.map((s, i) => i === index ? { ...s, dir: ($event.target as HTMLSelectElement).value as 'asc' | 'desc' } : s) })">
          <option value="asc">Ascending</option>
          <option value="desc">Descending</option>
        </select>
        <button class="icon-btn" aria-label="Remove sort" @click="update({ sorts: view.sorts.filter((_, i) => i !== index) })"><X /></button>
      </div>
      <button class="menu-item" :disabled="view.sorts.length >= fields.length" @click="addSort"><Plus /> Add a sort</button>
    </Popover>
  </div>
</template>
