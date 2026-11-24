<script setup lang="ts">
import { computed, ref } from 'vue'
import { FileText, RotateCcw, Table2, Trash2 } from 'lucide-vue-next'
import TopBar from './TopBar.vue'
import { allPages, destroyPage, errorMessage, notify, pageTitle, restorePage, store } from './store'

const query = ref('')
// Only the pages trashed directly; their children come back with them.
const items = computed(() => allPages.value
  .filter(p => p.deleted_at !== null && pageTitle(p).toLowerCase().includes(query.value.trim().toLowerCase()))
  .sort((a, b) => (b.deleted_at ?? 0) - (a.deleted_at ?? 0)))
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function parentName(id: string | null) { return id && store.pages[id] ? 'in ' + pageTitle(store.pages[id]) : '' }
async function remove(id: string) {
  if (!confirm('Delete this page and everything inside it permanently? This cannot be undone.')) return
  try { await destroyPage(id); notify('Page deleted') } catch (error) { notify(errorMessage(error)) }
}
</script>

<template>
  <TopBar><span class="crumb">Trash</span></TopBar>
  <div class="home">
    <h1>Trash</h1>
    <p class="sub">Restore pages you moved here, or delete them permanently.</p>
    <input v-model="query" class="field" style="margin-top:20px" placeholder="Filter by title…" aria-label="Filter trash" />
    <div class="trash-list">
      <div v-for="page in items" :key="page.id" class="trash-item">
        <span class="page-emoji">{{ page.icon }}<template v-if="!page.icon"><Table2 v-if="page.kind === 'database'" /><FileText v-else /></template></span>
        <RouterLink :to="'/' + page.id" class="label" style="text-decoration:none">{{ pageTitle(page) }}</RouterLink>
        <small>{{ parentName(page.parent_id) }} · {{ date.format(page.deleted_at!) }}</small>
        <button class="icon-btn" aria-label="Restore" title="Restore" @click="restorePage(page.id)"><RotateCcw /></button>
        <button class="icon-btn" aria-label="Delete permanently" title="Delete permanently" @click="remove(page.id)"><Trash2 /></button>
      </div>
      <p v-if="!items.length" class="side-empty">{{ query ? 'No matches.' : 'Trash is empty.' }}</p>
    </div>
  </div>
</template>
