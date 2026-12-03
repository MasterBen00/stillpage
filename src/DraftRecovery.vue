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
      <div class="draft-actions">
        <button v-for="(draft, index) in drafts" :key="draft.id" class="btn" :disabled="copying !== null" @click="emit('copy', draft)">
          <Copy /> {{ copying === draft.id ? 'Saving copy…' : drafts.length === 1 ? 'Keep as a copy' : 'Keep draft ' + (index + 1) + ' as a copy' }}
        </button>
        <button class="btn btn-ghost" :disabled="copying !== null" @click="emit('toggle')">Dismiss</button>
      </div>
      <p v-if="error" class="auth-error" role="alert">{{ error }}</p>
    </template>
  </section>
  <p v-if="volatile" class="auth-error" role="status">Browser storage is unavailable. Keep this tab open to preserve your latest draft.</p>
</template>
