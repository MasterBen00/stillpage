<script setup lang="ts">
import { Copy } from 'lucide-vue-next'
import type { Draft } from './draft-recovery'

defineProps<{ drafts: Draft[]; dismissed: boolean; copying: string | null; error: string; volatile: boolean; showingSaved?: boolean }>()
const emit = defineEmits<{ copy: [draft: Draft]; toggle: [] }>()
</script>

<template>
  <section v-if="drafts.length" class="draft-recovery" aria-label="Draft recovery">
    <button v-if="dismissed" class="btn" @click="emit('toggle')">Show unsaved drafts</button>
    <template v-else>
      <p role="status">{{ showingSaved ? 'This page shows the saved version. ' : '' }}You can keep your unsaved edits as a private copy.</p>
      <ul class="draft-list">
        <li v-for="draft in drafts" :key="draft.id">
          <details>
            <summary>{{ draft.title.trim() || 'Untitled draft' }}</summary>
            <p class="draft-preview">{{ draft.body.plain || 'This draft has no plain-text content.' }}</p>
            <button class="btn" :disabled="copying !== null" @click="emit('copy', draft)">
              <Copy /> {{ copying === draft.id ? 'Saving copy…' : 'Save private copy' }}
            </button>
          </details>
        </li>
      </ul>
      <button class="btn btn-ghost" :disabled="copying !== null" @click="emit('toggle')">Dismiss</button>
      <p v-if="error" class="auth-error" role="alert">{{ error }}</p>
    </template>
  </section>
  <p v-if="volatile" class="auth-error" role="status">Browser storage is unavailable. Keep this tab open to preserve your latest draft.</p>
</template>
