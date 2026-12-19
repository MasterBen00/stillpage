<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from './api'
import { coverStyle } from './covers'
import Editor from './editor/Editor.vue'
import PrintButton from './PrintButton.vue'
import { errorMessage } from './store'
import type { JSONContent } from './types'

const route = useRoute()
const page = ref<{ title: string; icon: string; cover: string; content: JSONContent; updated_at: number } | null>(null)
const error = ref('')

onMounted(async () => {
  try {
    page.value = await api.publicPage(String(route.params.publicId))
    document.title = (page.value.title || 'Untitled') + ' · Stillpage'
  } catch (caught) {
    error.value = errorMessage(caught)
  }
})
</script>

<template>
  <div v-if="error" class="loading-screen" role="alert">
    <img src="/icon.svg" alt="" />
    <p>{{ error }}</p>
    <a class="btn" href="/">Go to Stillpage</a>
  </div>
  <div v-else-if="!page" class="loading-screen" role="status">Loading…</div>
  <article v-else class="page public-document" :class="{ 'has-cover': page.cover }">
    <div v-if="page.cover" class="cover" :style="coverStyle(page.cover)"></div>
    <div class="page-inner">
      <header class="page-head">
        <span v-if="page.icon" class="page-icon">{{ page.icon }}</span>
        <h1 class="page-title">{{ page.title || 'Untitled' }}</h1>
      </header>
      <div class="public-actions print-hidden"><PrintButton /></div>
      <Editor :content="page.content" :editable="false" />
      <p class="public-foot">Published with <a href="/">Stillpage</a> · Updated {{ new Date(page.updated_at).toLocaleDateString() }}</p>
    </div>
  </article>
</template>
