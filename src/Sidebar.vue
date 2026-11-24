<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronsLeft, ExternalLink, Home, KeyRound, LogOut, Moon, Plus, Search, Sun, Table2, Trash2 } from 'lucide-vue-next'
import { useRoute, useRouter } from 'vue-router'
import { api } from './api'
import Popover from './Popover.vue'
import TreeItem from './TreeItem.vue'
import { defaultSchema } from './database/db'
import { allPages, childPages, createPage, errorMessage, isTrashed, movePage, notify, setUser, sorted, store } from './store'
import { setTheme, theme } from './theme'
import { dragState } from './tree'

const emit = defineEmits<{ close: [] }>()
const route = useRoute()
const router = useRouter()
const accountAnchor = ref<HTMLElement | null>(null)
const rootDrop = ref(false)
const roots = computed(() => childPages(null))
const favorites = computed(() => sorted(allPages.value.filter(p => p.favorite && !isTrashed(p.id))))
const isMac = /Mac|iPhone|iPad/.test(navigator.platform)

async function newPage(kind: 'page' | 'database' = 'page') {
  const page = await createPage(kind === 'database' ? { kind, schema: defaultSchema() } : {})
  void router.push('/' + page.id)
}

function dropOnRoot(event: DragEvent) {
  rootDrop.value = false
  const id = dragState.id
  dragState.id = null
  if (!id) return
  event.preventDefault()
  movePage(id, null, Math.max(0, ...roots.value.map(p => p.position)) + 1)
}

async function signOut() {
  accountAnchor.value = null
  if (store.saving > 0) { notify('Still saving — try again in a moment.'); return }
  try {
    await api.logout()
    setUser(null)
    void router.push('/')
  } catch (error) {
    notify(errorMessage(error))
  }
}
</script>

<template>
  <aside class="sidebar" aria-label="Workspace">
    <div class="sidebar-head">
      <button class="workspace-switch" @click="accountAnchor = accountAnchor ? null : ($event.currentTarget as HTMLElement)">
        <img src="/icon.svg" alt="" />
        <span class="name">Stillpage<em>.</em></span>
      </button>
      <button class="icon-btn desktop-only" aria-label="Collapse sidebar" title="Collapse sidebar (Ctrl+\)" @click="store.sidebarOpen = false"><ChevronsLeft /></button>
      <button class="icon-btn mobile-only" aria-label="Close navigation" @click="emit('close')"><ChevronsLeft /></button>
    </div>

    <div class="sidebar-actions">
      <button class="side-item" @click="store.searchOpen = true"><Search /> Search <span class="kbd">{{ isMac ? '⌘' : 'Ctrl' }} K</span></button>
      <RouterLink to="/" class="side-item" :class="{ active: route.name === 'home' }" style="text-decoration:none"><Home /> Home</RouterLink>
      <button class="side-item" @click="newPage()"><Plus /> New page</button>
    </div>

    <div class="sidebar-scroll">
      <section v-if="favorites.length" class="side-section" aria-label="Favourites">
        <div class="side-section-head"><span>Favourites</span></div>
        <TreeItem v-for="page in favorites" :key="'fav' + page.id" :id="page.id" :depth="0" context="fav:" />
      </section>

      <section class="side-section" aria-label="Pages">
        <div class="side-section-head" :class="{ 'drop-target': rootDrop }" @dragover.prevent="rootDrop = !!dragState.id" @dragleave="rootDrop = false" @drop="dropOnRoot">
          <span>Pages</span>
          <span>
            <button class="icon-btn" aria-label="New database" title="New database" @click="newPage('database')"><Table2 /></button>
            <button class="icon-btn" aria-label="New page" title="New page" @click="newPage()"><Plus /></button>
          </span>
        </div>
        <TreeItem v-for="page in roots" :key="page.id" :id="page.id" :depth="0" />
        <p v-if="!roots.length" class="side-empty">No pages yet.</p>
      </section>
    </div>

    <div class="sidebar-foot">
      <RouterLink to="/trash" class="side-item" :class="{ active: route.name === 'trash' }" style="text-decoration:none"><Trash2 /> Trash</RouterLink>
      <button class="account" @click="accountAnchor = accountAnchor ? null : ($event.currentTarget as HTMLElement)">
        <span class="avatar" aria-hidden="true">{{ store.user?.username.slice(0, 1).toUpperCase() }}</span>
        <span class="account-name">{{ store.user?.username }}</span>
      </button>
    </div>

    <Popover v-if="accountAnchor" :anchor="accountAnchor" width="280px" @close="accountAnchor = null">
      <div class="account-menu-head">
        <strong>{{ store.user?.username }}</strong>
        <p><KeyRound style="vertical-align:-2px;color:var(--accent)" /> This account works in Stillpage and Stillnote — same username and password.</p>
      </div>
      <a class="menu-item" href="https://stillnote.baniamin.com" target="_blank" rel="noopener" style="text-decoration:none"><ExternalLink /> Open Stillnote</a>
      <button class="menu-item" @click="setTheme(theme === 'dark' ? 'light' : 'dark')">
        <Sun v-if="theme === 'dark'" /><Moon v-else /> {{ theme === 'dark' ? 'Light mode' : 'Dark mode' }}
      </button>
      <div class="menu-sep"></div>
      <button class="menu-item" @click="signOut"><LogOut /> Sign out</button>
    </Popover>
  </aside>
</template>
