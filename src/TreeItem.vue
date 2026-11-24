<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronRight, Copy, FileText, MoreHorizontal, Plus, Star, StarOff, Table2, Trash2 } from 'lucide-vue-next'
import { useRoute, useRouter } from 'vue-router'
import Popover from './Popover.vue'
import { childPages, createPage, duplicatePage, movePage, pageTitle, patchPage, store, trashPage } from './store'
import { dragState, expanded, toggleExpanded } from './tree'

const props = defineProps<{ id: string; depth: number; context?: string }>()
const route = useRoute()
const router = useRouter()
const page = computed(() => store.pages[props.id]!)
const children = computed(() => childPages(props.id))
const open = computed(() => expanded.value.has((props.context ?? '') + props.id))
const active = computed(() => route.params.id === props.id)
const menuAnchor = ref<HTMLElement | null>(null)
const drop = ref<'before' | 'inside' | 'after' | null>(null)

async function addChild() {
  const child = await createPage({ parent_id: props.id })
  if (!open.value) toggleExpanded((props.context ?? '') + props.id)
  void router.push('/' + child.id)
}

function zone(event: DragEvent): 'before' | 'inside' | 'after' {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const y = (event.clientY - box.top) / box.height
  if (page.value.kind === 'database') return y < 0.5 ? 'before' : 'after'
  return y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'inside'
}

function isDescendant(candidate: string, of: string) {
  let current: string | null = candidate
  const seen = new Set<string>()
  while (current && !seen.has(current)) {
    if (current === of) return true
    seen.add(current)
    current = store.pages[current]?.parent_id ?? null
  }
  return false
}

function onDragOver(event: DragEvent) {
  const dragged = dragState.id
  if (!dragged || dragged === props.id || isDescendant(props.id, dragged)) return
  event.preventDefault()
  drop.value = zone(event)
}

function onDrop(event: DragEvent) {
  const dragged = dragState.id
  const where = drop.value
  drop.value = null
  dragState.id = null
  if (!dragged || !where || dragged === props.id || isDescendant(props.id, dragged)) return
  event.preventDefault()
  if (where === 'inside') {
    const last = children.value.at(-1)
    movePage(dragged, props.id, (last?.position ?? 0) + 1)
    if (!open.value) toggleExpanded((props.context ?? '') + props.id)
    return
  }
  const siblings = childPages(page.value.parent_id).filter(p => p.id !== dragged)
  const index = siblings.findIndex(p => p.id === props.id)
  const neighbour = where === 'before' ? siblings[index - 1] : siblings[index + 1]
  const here = page.value.position
  const position = neighbour ? (here + neighbour.position) / 2 : where === 'before' ? here - 1 : here + 1
  movePage(dragged, page.value.parent_id, position)
}

async function duplicate() {
  menuAnchor.value = null
  const copy = await duplicatePage(props.id).catch(() => undefined)
  if (copy) void router.push('/' + copy.id)
}
function trash() {
  menuAnchor.value = null
  trashPage(props.id)
  if (active.value) void router.push('/')
}
</script>

<template>
  <div>
    <div class="tree-row" :class="{ active, ['drop-' + drop]: drop }" :style="{ paddingLeft: 4 + depth * 14 + 'px' }"
      draggable="true" @dragstart="dragState.id = id" @dragend="dragState.id = null; drop = null"
      @dragover="onDragOver" @dragleave="drop = null" @drop="onDrop">
      <button class="tree-toggle" :class="{ open }" :aria-label="open ? 'Collapse' : 'Expand'" :aria-expanded="open"
        @click="toggleExpanded((context ?? '') + id)">
        <ChevronRight />
      </button>
      <RouterLink :to="'/' + id" class="tree-link" :aria-current="active ? 'page' : undefined">
        <span class="page-emoji">{{ page.icon }}<template v-if="!page.icon"><Table2 v-if="page.kind === 'database'" /><FileText v-else /></template></span>
        <span class="label">{{ pageTitle(page) }}</span>
      </RouterLink>
      <div class="tree-actions" :class="{ open: menuAnchor }">
        <button class="icon-btn" aria-label="Page options" title="Delete, duplicate, and more" @click="menuAnchor = menuAnchor ? null : ($event.currentTarget as HTMLElement)"><MoreHorizontal /></button>
        <button v-if="page.kind === 'page'" class="icon-btn" aria-label="Add a page inside" title="Add a page inside" @click="addChild"><Plus /></button>
      </div>
    </div>
    <template v-if="open">
      <TreeItem v-for="child in children" :key="child.id" :id="child.id" :depth="depth + 1" :context="context" />
      <div v-if="!children.length && page.kind === 'page'" class="tree-empty" :style="{ paddingLeft: 30 + (depth + 1) * 14 + 'px' }">No pages inside</div>
    </template>
    <Popover v-if="menuAnchor" :anchor="menuAnchor" @close="menuAnchor = null">
      <button class="menu-item" @click="patchPage(id, { favorite: !page.favorite }); menuAnchor = null">
        <StarOff v-if="page.favorite" /><Star v-else /> {{ page.favorite ? 'Remove from favourites' : 'Add to favourites' }}
      </button>
      <button class="menu-item" @click="duplicate"><Copy /> Duplicate</button>
      <div class="menu-sep"></div>
      <button class="menu-item danger" @click="trash"><Trash2 /> Move to Trash</button>
    </Popover>
  </div>
</template>
