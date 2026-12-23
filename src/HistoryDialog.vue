<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { RotateCcw, X } from 'lucide-vue-next'
import { api } from './api'
import Editor from './editor/Editor.vue'
import { errorMessage } from './store'
import type { JSONContent, PageVersion } from './types'

const props = defineProps<{ pageId: string; restoring: boolean; unsaved: boolean }>()
const emit = defineEmits<{ close: []; restore: [versionId: number] }>()

const dialog = ref<HTMLElement>()
const versions = ref<PageVersion[] | null>(null)
const selected = ref<number | null>(null)
const preview = ref<{ id: number; content: JSONContent } | null>(null)
const error = ref('')
const date = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const opener = document.activeElement as HTMLElement | null

async function load() {
  error.value = ''
  try {
    versions.value = await api.versions(props.pageId)
    if (versions.value[0]) void select(versions.value[0].id)
  } catch (caught) { error.value = errorMessage(caught) }
}

async function select(id: number) {
  selected.value = id
  preview.value = null
  error.value = ''
  try {
    const version = await api.version(props.pageId, id)
    if (selected.value === id) preview.value = version
  } catch (caught) {
    if (selected.value === id) error.value = errorMessage(caught)
  }
}

function retry() { void (selected.value === null ? load() : select(selected.value)) }

function keys(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.stopPropagation(); emit('close'); return }
  if (event.key !== 'Tab') return
  // Keep focus inside while the page behind is covered.
  const items = [...dialog.value?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex="0"]') ?? []]
  const edge = event.shiftKey ? items[0] : items.at(-1)
  if (document.activeElement === edge || (event.shiftKey && document.activeElement === dialog.value)) {
    event.preventDefault()
    items.at(event.shiftKey ? -1 : 0)?.focus()
  }
}

onMounted(() => {
  void nextTick(() => dialog.value?.focus())
  void load()
})
onBeforeUnmount(() => { if (opener?.isConnected) opener.focus() })
</script>

<template>
  <Teleport to="body">
    <div class="dialog-backdrop history-backdrop" @mousedown.self="emit('close')">
      <div ref="dialog" class="dialog history" role="dialog" aria-modal="true" aria-labelledby="history-title" tabindex="-1" @keydown="keys">
        <header class="history-head">
          <h2 id="history-title">Version history</h2>
          <button class="icon-btn" aria-label="Close" title="Close" @click="emit('close')"><X /></button>
        </header>
        <div v-if="versions?.length" class="history-body">
          <ul class="history-list" aria-label="Versions">
            <li v-for="version in versions" :key="version.id">
              <button class="menu-item" :class="{ active: version.id === selected }" :aria-current="version.id === selected" @click="select(version.id)">
                {{ date.format(version.saved_at) }}
              </button>
            </li>
          </ul>
          <div class="history-preview" role="region" aria-label="Preview" tabindex="0">
            <Editor v-if="preview" :key="preview.id" :content="preview.content" :editable="false" />
            <p v-else-if="!error" class="side-empty" role="status">Loading…</p>
          </div>
        </div>
        <p v-else-if="versions" class="history-note">No earlier versions yet. Stillpage saves one about every 10 minutes while you edit.</p>
        <p v-else-if="!error" class="history-note" role="status">Loading…</p>
        <p v-if="error" class="auth-error history-note" role="alert">{{ error }} <button class="btn" @click="retry">Retry</button></p>
        <footer v-if="versions?.length" class="history-foot">
          <span>{{ unsaved ? 'Waiting for your latest edits to save.' : 'Your current text is kept as a version.' }}</span>
          <button class="btn btn-primary" :disabled="!preview || restoring || unsaved" @click="preview && emit('restore', preview.id)">
            <RotateCcw /> {{ restoring ? 'Restoring…' : 'Restore' }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
