<script setup lang="ts">
import { onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import SearchDialog from './SearchDialog.vue'
import Sidebar from './Sidebar.vue'
import { store } from './store'

const route = useRoute()
const mobileOpen = ref(false)
provide('openNav', () => { mobileOpen.value = true })
watch(() => route.fullPath, () => { mobileOpen.value = false })

function keys(event: KeyboardEvent) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return
  const key = event.key.toLowerCase()
  if (key === 'k') {
    event.preventDefault()
    store.searchOpen = !store.searchOpen
  } else if (event.key === '\\') {
    event.preventDefault()
    store.sidebarOpen = !store.sidebarOpen
  }
}

// Leaving with writes in flight would drop them.
function guard(event: BeforeUnloadEvent) { if (store.saving > 0) event.preventDefault() }

onMounted(() => {
  window.addEventListener('keydown', keys)
  window.addEventListener('beforeunload', guard)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', keys)
  window.removeEventListener('beforeunload', guard)
})
</script>

<template>
  <div class="shell" :class="{ collapsed: !store.sidebarOpen, 'mobile-open': mobileOpen }">
    <Sidebar @close="mobileOpen = false" />
    <button class="scrim" aria-label="Close navigation" @click="mobileOpen = false"></button>
    <main class="main">
      <div v-if="store.loadError" class="loading-screen" role="alert">
        <p>{{ store.loadError }}</p>
      </div>
      <RouterView v-else-if="store.loaded" :key="route.fullPath" />
      <div v-else class="loading-screen" role="status">Loading your pages…</div>
    </main>
    <SearchDialog v-if="store.searchOpen" @close="store.searchOpen = false" />
  </div>
</template>
