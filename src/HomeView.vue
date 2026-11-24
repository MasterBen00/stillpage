<script setup lang="ts">
import { computed } from 'vue'
import { FileText, Plus, Search, Table2 } from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import { coverStyle } from './covers'
import { defaultSchema } from './database/db'
import TopBar from './TopBar.vue'
import { allPages, createPage, isRow, isTrashed, pageTitle, recentIds, store } from './store'

const router = useRouter()
const hour = new Date().getHours()
const greeting = hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
const alive = computed(() => allPages.value.filter(p => !isTrashed(p.id)))
const recent = computed(() => recentIds().map(id => store.pages[id]).filter(p => p && !isTrashed(p.id)).slice(0, 8))
const edited = computed(() => [...alive.value].filter(p => !isRow(p)).sort((a, b) => b.updated_at - a.updated_at).slice(0, 8))
const favorites = computed(() => alive.value.filter(p => p.favorite))
const ago = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
function when(time: number) {
  const minutes = Math.round((time - Date.now()) / 60000)
  if (Math.abs(minutes) < 60) return ago.format(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return ago.format(hours, 'hour')
  return ago.format(Math.round(hours / 24), 'day')
}
async function create(kind: 'page' | 'database') {
  const page = await createPage(kind === 'database' ? { kind, schema: defaultSchema() } : {})
  void router.push('/' + page.id)
}
</script>

<template>
  <TopBar><span class="crumb">Home</span></TopBar>
  <div class="home">
    <h1>{{ greeting }}, {{ store.user?.username }}</h1>
    <p class="sub">{{ alive.length }} {{ alive.length === 1 ? 'page' : 'pages' }} in your workspace.</p>
    <div class="home-actions">
      <button class="btn btn-primary" @click="create('page')"><Plus /> New page</button>
      <button class="btn" @click="create('database')"><Table2 /> New database</button>
      <button class="btn" @click="store.searchOpen = true"><Search /> Search</button>
    </div>

    <template v-for="section in [{ label: 'Favourites', pages: favorites }, { label: 'Recently visited', pages: recent }, { label: 'Recently edited', pages: edited }]" :key="section.label">
      <template v-if="section.pages.length">
        <h2>{{ section.label }}</h2>
        <div class="cards">
          <RouterLink v-for="page in section.pages" :key="section.label + page!.id" :to="'/' + page!.id" class="page-card">
            <span class="strip" :style="page!.cover ? coverStyle(page!.cover) : { background: 'var(--layer)' }"></span>
            <span class="page-emoji">{{ page!.icon }}<template v-if="!page!.icon"><Table2 v-if="page!.kind === 'database'" /><FileText v-else /></template></span>
            <strong>{{ pageTitle(page!) }}</strong>
            <small>Edited {{ when(page!.updated_at) }}</small>
          </RouterLink>
        </div>
      </template>
    </template>
  </div>
</template>
