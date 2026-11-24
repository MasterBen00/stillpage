<script setup lang="ts">
import { ref } from 'vue'
import { Maximize2, Plus, Trash2 } from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import Popover from '../Popover.vue'
import type { PageMeta, Property } from '../types'
import PropertyCell from './PropertyCell.vue'
import PropertyMenu from './PropertyMenu.vue'
import TypeIcon from './TypeIcon.vue'
import type { DatabaseApi } from './useDatabase'

defineProps<{ rows: PageMeta[]; db: DatabaseApi; readonlyTitle?: boolean }>()
const router = useRouter()
const menuFor = ref<{ property: Property; anchor: HTMLElement } | null>(null)
const titleDrafts = ref<Record<string, string>>({})

function openMenu(property: Property, event: MouseEvent) {
  menuFor.value = { property, anchor: event.currentTarget as HTMLElement }
}

function commitTitle(row: PageMeta, db: DatabaseApi) {
  const draft = titleDrafts.value[row.id]
  if (draft === undefined) return
  delete titleDrafts.value[row.id]
  if (draft !== row.title) db.setValue(row, 'title', draft)
}

async function addProperty(db: DatabaseApi, event: MouseEvent) {
  const anchor = event.currentTarget as HTMLElement
  const property = db.addProperty('text')
  menuFor.value = { property, anchor }
}
</script>

<template>
  <div class="table-wrap">
    <table class="db-table">
      <thead>
        <tr>
          <th class="col-title"><span class="th"><TypeIcon type="title" /> Name</span></th>
          <th v-for="property in db.schema.value.properties" :key="property.id">
            <button class="th" @click="openMenu(property, $event)"><TypeIcon :type="property.type" /> <span>{{ property.name }}</span></button>
          </th>
          <th class="col-add"><button class="icon-btn" aria-label="Add property" title="Add property" @click="addProperty(db, $event)"><Plus /></button></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <td class="col-title">
            <div class="title-cell">
              <span class="page-emoji">{{ row.icon }}</span>
              <input class="cell-input title-input" :value="titleDrafts[row.id] ?? row.title" placeholder="Untitled" aria-label="Name"
                @input="titleDrafts[row.id] = ($event.target as HTMLInputElement).value" @blur="commitTitle(row, db)"
                @keydown.enter.prevent="($event.target as HTMLInputElement).blur()" />
              <button class="row-open" title="Open as page" @click="router.push('/' + row.id)"><Maximize2 /> Open</button>
              <button class="icon-btn row-delete" aria-label="Delete row" title="Delete row" @click="db.trashRow(row.id)"><Trash2 /></button>
            </div>
          </td>
          <td v-for="property in db.schema.value.properties" :key="property.id">
            <PropertyCell :property="property" :value="row.props[property.id] ?? null" :db="db" @update="value => db.setValue(row, property.id, value)" />
          </td>
          <td></td>
        </tr>
      </tbody>
    </table>
    <button class="add-row" @click="db.addRow()"><Plus /> New</button>
    <Popover v-if="menuFor" :anchor="menuFor.anchor" width="240px" @close="menuFor = null">
      <PropertyMenu :key="menuFor.property.id" :property="db.schema.value.properties.find(p => p.id === menuFor!.property.id) ?? menuFor.property" :db="db" @close="menuFor = null" />
    </Popover>
  </div>
</template>
