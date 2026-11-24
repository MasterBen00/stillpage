<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { FileText, Search, Table2 } from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import { api } from './api'
import { allPages, ancestors, isTrashed, pageTitle, recentIds, store } from './store'

const emit = defineEmits<{ close: [] }>()
const router = useRouter()
const query = ref('')
const input = ref<HTMLInputElement>()
const active = ref(0)
const remote = ref<{ id: string; snippet: string }[]>([])
let timer: ReturnType<typeof setTimeout> | undefined
let request = 0

interface Result { id: string; title: string; icon: string; kind: string; detail: string }

const results = computed<Result[]>(() => {
  const q = query.value.trim().toLowerCase()
  const describe = (id: string) => ancestors(id).map(a => pageTitle(a)).join(' / ')
  if (!q) {
    return recentIds().map(id => store.pages[id]).filter(p => p && !isTrashed(p.id)).slice(0, 8)
      .map(p => ({ id: p!.id, title: pageTitle(p!), icon: p!.icon, kind: p!.kind, detail: describe(p!.id) || 'Recent' }))
  }
  const local = allPages.value.filter(p => !isTrashed(p.id) && pageTitle(p).toLowerCase().includes(q))
    .sort((a, b) => Number(pageTitle(b).toLowerCase().startsWith(q)) - Number(pageTitle(a).toLowerCase().startsWith(q)) || b.updated_at - a.updated_at)
  const seen = new Set(local.map(p => p.id))
  const list: Result[] = local.slice(0, 12).map(p => ({ id: p.id, title: pageTitle(p), icon: p.icon, kind: p.kind, detail: describe(p.id) }))
  for (const hit of remote.value) {
    const page = store.pages[hit.id]
    if (!page || seen.has(hit.id)) continue
    list.push({ id: page.id, title: pageTitle(page), icon: page.icon, kind: page.kind, detail: '…' + hit.snippet.trim() + '…' })
  }
  return list
})

watch(query, value => {
  active.value = 0
  clearTimeout(timer)
  remote.value = []
  if (!value.trim()) return
  const ticket = ++request
  timer = setTimeout(async () => {
    try {
      const hits = await api.search(value.trim())
      if (ticket === request) remote.value = hits
    } catch { /* title matches still show */ }
  }, 220)
})

function go(result: Result | undefined) {
  if (!result) return
  emit('close')
  void router.push('/' + result.id)
}
function keys(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') { event.preventDefault(); active.value = Math.min(active.value + 1, results.value.length - 1) }
  else if (event.key === 'ArrowUp') { event.preventDefault(); active.value = Math.max(active.value - 1, 0) }
  else if (event.key === 'Enter') { event.preventDefault(); go(results.value[active.value]) }
  else if (event.key === 'Escape') { event.preventDefault(); emit('close') }
}
onMounted(() => void nextTick(() => input.value?.focus()))
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="emit('close')">
    <div class="dialog" role="dialog" aria-modal="true" aria-label="Search">
      <div class="search-input">
        <Search />
        <input ref="input" v-model="query" placeholder="Search pages and text…" aria-label="Search" @keydown="keys" />
        <span class="kbd">Esc</span>
      </div>
      <div class="search-results" role="listbox">
        <div class="menu-label">{{ query.trim() ? 'Results' : 'Recent' }}</div>
        <button v-for="(result, index) in results" :key="result.id" class="search-result" :class="{ active: index === active }" role="option"
          :aria-selected="index === active" @mouseenter="active = index" @click="go(result)">
          <span class="page-emoji">{{ result.icon }}<template v-if="!result.icon"><Table2 v-if="result.kind === 'database'" /><FileText v-else /></template></span>
          <strong>{{ result.title }}</strong>
          <small v-if="result.detail">{{ result.detail }}</small>
        </button>
        <p v-if="!results.length" class="side-empty">{{ query.trim() ? 'No pages match.' : 'Pages you open will show up here.' }}</p>
      </div>
      <div class="search-foot"><span>↑↓ to move</span><span>↵ to open</span><span>Esc to close</span></div>
    </div>
  </div>
</template>
