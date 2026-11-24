<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ChevronRight, Copy, Download, FileText, Globe2, ImagePlus, Link2, MoreHorizontal, RotateCcw, Smile, Star, Table2, Trash2 } from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import { api } from './api'
import { coverStyle, emojis, gradients } from './covers'
import DatabaseView from './database/DatabaseView.vue'
import PropertyCell from './database/PropertyCell.vue'
import TypeIcon from './database/TypeIcon.vue'
import { normalize } from './database/db'
import { useDatabase } from './database/useDatabase'
import Editor from './editor/Editor.vue'
import { download, toMarkdown } from './markdown'
import Popover from './Popover.vue'
import TopBar from './TopBar.vue'
import {
  allPages, ancestors, destroyPage, duplicatePage, errorMessage, isTrashed, notify, pageTitle, patchPage,
  rememberVisit, restorePage, saveContent, store, trashPage,
} from './store'
import { expand } from './tree'
import type { JSONContent } from './types'

const props = defineProps<{ id: string }>()
const router = useRouter()
const meta = computed(() => store.pages[props.id])
const content = ref<JSONContent | null>(null)
const loadError = ref('')
const editor = ref<InstanceType<typeof Editor>>()
const titleEl = ref<HTMLTextAreaElement>()
const title = ref(meta.value?.title ?? '')
const popover = ref<{ kind: 'icon' | 'cover' | 'share' | 'more'; anchor: HTMLElement } | null>(null)
const coverInput = ref<HTMLInputElement>()

const trashed = computed(() => isTrashed(props.id))
const editable = computed(() => !trashed.value)
const crumbs = computed(() => meta.value ? [...ancestors(props.id), meta.value] : [])
const parent = computed(() => meta.value?.parent_id ? store.pages[meta.value.parent_id] : undefined)
const isRow = computed(() => parent.value?.kind === 'database')
const rowDb = useDatabase(() => meta.value?.parent_id ?? '')
const rowProperties = computed(() => isRow.value ? normalize(parent.value?.schema).properties : [])
const backlinks = computed(() => allPages.value.filter(p => p.id !== props.id && p.links.includes(props.id) && !isTrashed(p.id)))
const dirty = ref(false)
const saveLabel = computed(() => store.saving > 0 || dirty.value ? 'Saving…' : 'Saved')
const publicUrl = computed(() => meta.value?.public_id ? location.origin + '/p/' + meta.value.public_id : '')

// ---------- loading ----------
let base = '' // the body as the server last confirmed it
async function load() {
  loadError.value = ''
  try {
    const page = await api.page(props.id)
    content.value = page.content
    base = JSON.stringify(page.content)
    const { content: _c, ...rest } = page
    store.pages[props.id] = { ...rest, title: store.pages[props.id]?.title ?? rest.title }
    title.value = store.pages[props.id]!.title
    rememberVisit(props.id)
    expand(ancestors(props.id).map(a => a.id))
    if (!page.title && page.kind === 'page') void nextTick(() => titleEl.value?.focus())
  } catch (error) {
    loadError.value = errorMessage(error)
  }
}
onMounted(() => { if (meta.value) void load() })
watch(() => meta.value?.title, value => { if (value !== undefined && document.activeElement !== titleEl.value) title.value = value })
watch(title, () => void nextTick(resizeTitle))
onMounted(() => void nextTick(resizeTitle))

function resizeTitle() {
  const el = titleEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = el.scrollHeight + 'px'
}

// ---------- saving ----------
let titleTimer: ReturnType<typeof setTimeout> | undefined
function onTitle() {
  if (meta.value) meta.value.title = title.value
  clearTimeout(titleTimer)
  titleTimer = setTimeout(saveTitle, 400)
}
function saveTitle() {
  clearTimeout(titleTimer)
  titleTimer = undefined
  void patchPage(props.id, { title: title.value }, { quiet: true }).catch(() => notify('Could not save the title.'))
}

let pending: { content: JSONContent; plain: string; links: string[] } | null = null
let bodyTimer: ReturnType<typeof setTimeout> | undefined
function onChange(payload: { content: JSONContent; plain: string; links: string[] }) {
  pending = payload
  dirty.value = true
  if (meta.value) meta.value.links = payload.links
  clearTimeout(bodyTimer)
  bodyTimer = setTimeout(() => void saveBody(), 700)
}
async function saveBody(retry = true): Promise<void> {
  clearTimeout(bodyTimer)
  const payload = pending
  if (!payload) return
  pending = null
  dirty.value = false
  try {
    const result = await saveContent(props.id, payload)
    if (result.status === 'saved') { base = JSON.stringify(payload.content); return }
    // Someone changed page metadata elsewhere but not the body: our text is still current, so resend.
    if (retry && JSON.stringify(result.page.content) === base) {
      pending = pending ?? payload
      return saveBody(false)
    }
    base = JSON.stringify(result.page.content)
    content.value = result.page.content
    editor.value?.setContent(result.page.content)
    notify('This page was edited somewhere else. Showing the latest version.')
  } catch (error) {
    pending = pending ?? payload
    notify(errorMessage(error))
    bodyTimer = setTimeout(() => void saveBody(), 5000)
  }
}
function flush() {
  if (titleTimer) saveTitle()
  if (pending) void saveBody()
}
onBeforeUnmount(flush)
window.addEventListener('pagehide', flush)
onBeforeUnmount(() => window.removeEventListener('pagehide', flush))

// ---------- header actions ----------
function toggle(kind: 'icon' | 'cover' | 'share' | 'more', event: MouseEvent) {
  popover.value = popover.value?.kind === kind ? null : { kind, anchor: event.currentTarget as HTMLElement }
}
function setIcon(icon: string) { void patchPage(props.id, { icon }).catch(() => {}); popover.value = null }
function setCover(cover: string) { void patchPage(props.id, { cover }).catch(() => {}); popover.value = null }
function randomCover() { setCover('gradient:' + Math.floor(Math.random() * gradients.length)) }
function randomIcon() { setIcon(emojis[Math.floor(Math.random() * emojis.length)]!) }

async function uploadCover(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  notify('Uploading cover…')
  try { setCover(await api.upload(file)) } catch (error) { notify(errorMessage(error)) }
}

async function setPublished(published: boolean) {
  try {
    store.pages[props.id] = await api.publish(props.id, published)
    notify(published ? 'Published — anyone with the link can view it' : 'Page unpublished')
  } catch (error) { notify(errorMessage(error)) }
}
async function copyLink() {
  try { await navigator.clipboard.writeText(publicUrl.value); notify('Link copied') } catch { notify(publicUrl.value) }
}
async function copyPrivateLink() {
  try { await navigator.clipboard.writeText(location.href); notify('Link copied — only you can open it') } catch { /* ignore */ }
  popover.value = null
}

async function exportMarkdown() {
  popover.value = null
  flush()
  const page = meta.value
  if (!page) return
  const body = content.value ?? { type: 'doc', content: [] }
  const titleOf = (id: string) => store.pages[id] ? pageTitle(store.pages[id]) : ''
  download((pageTitle(page).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'page') + '.md', toMarkdown(page, body, titleOf))
}
async function duplicate() {
  popover.value = null
  flush()
  const copy = await duplicatePage(props.id).catch(() => undefined)
  if (copy) void router.push('/' + copy.id)
}
function trash() {
  popover.value = null
  flush()
  trashPage(props.id)
}
async function deleteForever() {
  if (!confirm('Delete this page and everything inside it permanently? This cannot be undone.')) return
  try {
    await destroyPage(props.id)
    notify('Page deleted')
    void router.push('/trash')
  } catch (error) { notify(errorMessage(error)) }
}
</script>

<template>
  <div v-if="!meta" class="home">
    <h1>Page not found</h1>
    <p class="sub">It may have been deleted, or it belongs to another account.</p>
    <div class="home-actions"><RouterLink to="/" class="btn">Go home</RouterLink></div>
  </div>

  <article v-else class="page" :class="{ 'has-cover': meta.cover }">
    <TopBar>
      <template v-for="(crumb, index) in crumbs" :key="crumb.id">
        <ChevronRight v-if="index" class="crumb-sep" />
        <RouterLink :to="'/' + crumb.id" class="crumb">
          <span class="page-emoji">{{ crumb.icon }}<template v-if="!crumb.icon"><Table2 v-if="crumb.kind === 'database'" /><FileText v-else /></template></span>
          <span class="label">{{ pageTitle(crumb) }}</span>
        </RouterLink>
      </template>
      <template #actions>
        <span class="save-state" aria-live="polite">{{ saveLabel }}</span>
        <button v-if="!trashed" class="btn btn-ghost" :class="{ on: meta.public_id }" @click="toggle('share', $event)"><Globe2 /> <span class="desktop-only">Share</span></button>
        <button v-if="!trashed" class="icon-btn" :class="{ starred: meta.favorite }" :aria-label="meta.favorite ? 'Remove from favourites' : 'Add to favourites'"
          :title="meta.favorite ? 'Remove from favourites' : 'Add to favourites'" :aria-pressed="meta.favorite" @click="patchPage(id, { favorite: !meta.favorite })"><Star /></button>
        <button class="icon-btn" aria-label="More actions" title="More actions" @click="toggle('more', $event)"><MoreHorizontal /></button>
      </template>
    </TopBar>

    <div v-if="trashed" class="trash-banner" role="status">
      This page is in Trash.
      <button class="btn" @click="restorePage(meta.deleted_at ? id : ancestors(id).find(a => a.deleted_at)?.id ?? id)"><RotateCcw /> Restore</button>
      <button v-if="meta.deleted_at" class="btn btn-danger" @click="deleteForever"><Trash2 /> Delete forever</button>
    </div>

    <div v-if="meta.cover" class="cover" :style="coverStyle(meta.cover)">
      <div v-if="editable" class="cover-actions">
        <button class="btn" @click="toggle('cover', $event)">Change cover</button>
        <button class="btn" @click="setCover('')">Remove</button>
      </div>
    </div>

    <div class="page-inner" :class="{ wide: meta.kind === 'database' }">
      <header class="page-head">
        <button v-if="meta.icon" class="page-icon" :disabled="!editable" aria-label="Change icon" @click="toggle('icon', $event)">{{ meta.icon }}</button>
        <div v-if="editable" class="head-tools">
          <button v-if="!meta.icon" class="btn btn-ghost" @click="randomIcon"><Smile /> Add icon</button>
          <button v-if="!meta.cover" class="btn btn-ghost" @click="randomCover"><ImagePlus /> Add cover</button>
        </div>
        <textarea ref="titleEl" v-model="title" class="page-title" rows="1" :readonly="!editable" aria-label="Page title"
          :placeholder="meta.kind === 'database' ? 'Untitled database' : 'Untitled'" maxlength="500"
          @input="onTitle" @blur="titleTimer && saveTitle()" @keydown.enter.prevent="editor?.focusStart()"></textarea>
      </header>

      <section v-if="isRow && rowProperties.length" class="props" aria-label="Properties">
        <div v-for="property in rowProperties" :key="property.id" class="prop-row">
          <span class="prop-name"><TypeIcon :type="property.type" /> {{ property.name }}</span>
          <PropertyCell :property="property" :value="meta.props[property.id] ?? null" :db="rowDb" @update="value => rowDb.setValue(meta!, property.id, value)" />
        </div>
      </section>

      <DatabaseView v-if="meta.kind === 'database'" :database-id="id" />
      <template v-else>
        <p v-if="loadError" class="auth-error" role="alert">{{ loadError }} <button class="btn" @click="load">Retry</button></p>
        <Editor v-else-if="content" :key="id + String(editable)" ref="editor" :content="content" :editable="editable" :page-id="id" @change="onChange" />
        <p v-else class="side-empty">Loading…</p>
      </template>

      <section v-if="backlinks.length" class="backlinks" aria-label="Backlinks">
        <h3>Linked from {{ backlinks.length }} {{ backlinks.length === 1 ? 'page' : 'pages' }}</h3>
        <RouterLink v-for="link in backlinks" :key="link.id" :to="'/' + link.id" class="backlink">
          <span class="page-emoji">{{ link.icon || '📄' }}</span>{{ pageTitle(link) }}
        </RouterLink>
      </section>
    </div>

    <input ref="coverInput" type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" hidden @change="uploadCover" />

    <Popover v-if="popover?.kind === 'icon'" :anchor="popover.anchor" @close="popover = null">
      <div class="menu-label">Pick an icon</div>
      <div class="emoji-grid">
        <button v-for="emoji in emojis" :key="emoji" :aria-label="emoji" @click="setIcon(emoji)">{{ emoji }}</button>
      </div>
      <div class="menu-sep"></div>
      <button class="menu-item" @click="setIcon('')">Remove icon</button>
    </Popover>

    <Popover v-if="popover?.kind === 'cover'" :anchor="popover.anchor" placement="bottom-end" width="320px" @close="popover = null">
      <div class="menu-label">Gradients</div>
      <div class="cover-grid">
        <button v-for="(g, index) in gradients" :key="index" :style="{ backgroundImage: g }" :aria-label="'Gradient ' + (index + 1)" @click="setCover('gradient:' + index)"></button>
      </div>
      <div class="menu-sep"></div>
      <button class="menu-item" @click="coverInput?.click(); popover = null"><ImagePlus /> Upload an image</button>
    </Popover>

    <Popover v-if="popover?.kind === 'share'" :anchor="popover.anchor" placement="bottom-end" width="330px" @close="popover = null">
      <div class="account-menu-head">
        <strong>Publish to the web</strong>
        <p>{{ meta.public_id ? 'Anyone with the link can view this page. Sub-pages stay private.' : 'Create a read-only link anyone can open, no account needed.' }}</p>
      </div>
      <template v-if="meta.public_id">
        <div class="rule"><input class="field" :value="publicUrl" readonly aria-label="Public link" @focus="($event.target as HTMLInputElement).select()" /></div>
        <button class="menu-item" @click="copyLink"><Link2 /> Copy link</button>
        <a class="menu-item" :href="publicUrl" target="_blank" rel="noopener" style="text-decoration:none"><Globe2 /> Open public page</a>
        <div class="menu-sep"></div>
        <button class="menu-item danger" @click="setPublished(false)">Unpublish</button>
      </template>
      <div v-else class="rule"><button class="btn btn-primary" style="width:100%" @click="setPublished(true)"><Globe2 /> Publish</button></div>
    </Popover>

    <Popover v-if="popover?.kind === 'more'" :anchor="popover.anchor" placement="bottom-end" @close="popover = null">
      <button class="menu-item" @click="copyPrivateLink"><Link2 /> Copy link</button>
      <button v-if="!trashed" class="menu-item" @click="duplicate"><Copy /> Duplicate</button>
      <button v-if="meta.kind === 'page'" class="menu-item" @click="exportMarkdown"><Download /> Export as Markdown</button>
      <template v-if="!trashed">
        <div class="menu-sep"></div>
        <button class="menu-item danger" @click="trash"><Trash2 /> Move to Trash</button>
      </template>
    </Popover>
  </article>
</template>
