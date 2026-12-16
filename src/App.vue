<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { api } from './api'
import AuthScreen from './AuthScreen.vue'
import Workspace from './Workspace.vue'
import { allPages, errorMessage, loadPages, setUser, store } from './store'
import type { User } from './types'
import { seedWelcome } from './welcome'

const route = useRoute()
const checking = ref(true)
const bootError = ref('')
const isPublic = computed(() => route.meta.public === true)

async function enter(user: User, fresh = false) {
  setUser(user)
  await loadPages()
  if (store.loaded && !allPages.value.length) await seedWelcome(fresh)
}

async function boot() {
  checking.value = true
  bootError.value = ''
  try {
    const user = await api.me()
    if (user) await enter(user)
  } catch (error) {
    bootError.value = errorMessage(error)
  } finally {
    checking.value = false
  }
}

watch(isPublic, (isPublicPage) => {
  if (!isPublicPage && checking.value) void boot()
}, { immediate: true })
</script>

<template>
  <RouterView v-if="isPublic" />
  <div v-else-if="checking" class="loading-screen" role="status"><img src="/icon.svg" alt="" /> Opening Stillpage…</div>
  <div v-else-if="bootError" class="loading-screen" role="alert">
    <img src="/icon.svg" alt="" />
    <p>{{ bootError }}</p>
    <button class="btn" @click="boot">Try again</button>
  </div>
  <AuthScreen v-else-if="!store.user" @signed-in="(user, fresh) => enter(user, fresh)" />
  <Workspace v-else />
  <div v-if="store.toast" class="toast" role="status">{{ store.toast }}</div>
</template>
