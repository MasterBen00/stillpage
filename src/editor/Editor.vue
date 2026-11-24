<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import { BubbleMenu } from '@tiptap/vue-3/menus'
import type { Editor, Range } from '@tiptap/core'
import { Bold, Code, Copy, Highlighter, Italic, Link2, Strikethrough, Trash2, Underline, Unlink } from 'lucide-vue-next'
import { api } from '../api'
import { allPages, createPage, errorMessage, isRow, isTrashed, notify, pageTitle } from '../store'
import type { JSONContent } from '../types'
import { defaultSchema } from '../database/db'
import { editorExtensions, turnInto } from './extensions'
import type { CommandItem } from './suggest'

const props = defineProps<{ content: JSONContent; editable: boolean; pageId?: string; placeholder?: string }>()
const emit = defineEmits<{ change: [payload: { content: JSONContent; plain: string; links: string[] }] }>()

const fileInput = ref<HTMLInputElement>()
const blockMenu = ref<{ pos: number; x: number; y: number } | null>(null)
const linkInput = ref('')
const linkMode = ref(false)
const colorMenu = ref(false)

const textColors = [
  { name: 'Default', value: '' }, { name: 'Gray', value: '#8b90a5' }, { name: 'Orange', value: '#f97316' }, { name: 'Yellow', value: '#eab308' },
  { name: 'Green', value: '#22c55e' }, { name: 'Blue', value: '#3b82f6' }, { name: 'Purple', value: '#8b5cf6' }, { name: 'Pink', value: '#ec4899' }, { name: 'Red', value: '#ef4444' },
]
const highlights = [
  { name: 'None', value: '' }, { name: 'Yellow', value: '#eab30840' }, { name: 'Green', value: '#22c55e38' }, { name: 'Blue', value: '#3b82f63d' },
  { name: 'Purple', value: '#8b5cf640' }, { name: 'Pink', value: '#ec489938' }, { name: 'Red', value: '#ef444438' },
]

function collectLinks(node: JSONContent, out = new Set<string>()) {
  if (node.type === 'pageLink' && typeof node.attrs?.id === 'string') out.add(node.attrs.id)
  node.content?.forEach(child => collectLinks(child, out))
  return out
}

function pageItems(query: string): CommandItem[] {
  const q = query.toLowerCase().trim()
  const matches = allPages.value
    .filter(page => page.id !== props.pageId && !isTrashed(page.id) && !isRow(page) && pageTitle(page).toLowerCase().includes(q))
    .sort((a, b) => b.updated_at - a.updated_at)
    .slice(0, 8)
    .map<CommandItem>(page => ({
      title: pageTitle(page), icon: page.icon || '📄', description: page.kind === 'database' ? 'Database' : 'Page',
      run: (editor, range) => editor.chain().focus().deleteRange(range)
        .insertContent([{ type: 'pageLink', attrs: { id: page.id, label: pageTitle(page) } }, { type: 'text', text: ' ' }]).run(),
    }))
  if (q && props.pageId) {
    matches.push({
      title: `New page “${query.trim()}”`, icon: '+', description: 'Create it inside this page',
      run: (editor, range) => void subpage(editor, range, 'page', query.trim()),
    })
  }
  return matches
}

async function subpage(editor: Editor, range: Range, kind: 'page' | 'database', title = '') {
  if (!props.pageId) return
  editor.chain().focus().deleteRange(range).run()
  try {
    const page = await createPage({ parent_id: props.pageId, kind, title, ...(kind === 'database' ? { schema: defaultSchema() } : {}) })
    editor.chain().focus().insertContent([{ type: 'pageLink', attrs: { id: page.id, label: title || (kind === 'database' ? 'Untitled database' : 'Untitled') } }, { type: 'text', text: ' ' }]).run()
  } catch { /* createPage already reported it */ }
}

async function uploadFiles(files: File[], at?: number) {
  const images = files.filter(file => file.type.startsWith('image/'))
  if (!images.length || !editor.value) return false
  notify(images.length > 1 ? `Uploading ${images.length} images…` : 'Uploading image…')
  for (const file of images) {
    try {
      const src = await api.upload(file)
      const chain = editor.value.chain().focus()
      if (at !== undefined) chain.insertContentAt(at, { type: 'image', attrs: { src, alt: file.name } }).run()
      else chain.setImage({ src, alt: file.name }).run()
    } catch (error) {
      notify(errorMessage(error))
    }
  }
  return true
}

const editor = useEditor({
  content: props.content,
  editable: props.editable,
  extensions: editorExtensions({
    editable: props.editable,
    placeholder: props.placeholder,
    actions: props.editable ? {
      pickImage: () => fileInput.value?.click(),
      createSubpage: (e, r, kind) => void subpage(e, r, kind),
      pageItems,
      onBlockMenu: (pos, anchor) => { blockMenu.value = { pos, x: anchor.right + 6, y: anchor.top } },
    } : undefined,
  }),
  editorProps: {
    attributes: { class: 'prose', spellcheck: 'true' },
    handlePaste(_view, event) {
      const files = Array.from(event.clipboardData?.files ?? [])
      if (!files.some(file => file.type.startsWith('image/'))) return false
      void uploadFiles(files)
      return true
    },
    handleDrop(view, event, _slice, moved) {
      if (moved) return false
      const files = Array.from(event.dataTransfer?.files ?? [])
      if (!files.some(file => file.type.startsWith('image/'))) return false
      const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
      void uploadFiles(files, at)
      return true
    },
  },
  onUpdate({ editor }) {
    const content = editor.getJSON() as JSONContent
    emit('change', { content, plain: editor.getText({ blockSeparator: '\n' }).slice(0, 200_000), links: [...collectLinks(content)] })
  },
})

function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  void uploadFiles(files)
}

const blockNode = computed(() => blockMenu.value && editor.value ? editor.value.state.doc.nodeAt(blockMenu.value.pos) : null)

function blockAction(action: 'delete' | 'duplicate' | CommandItem) {
  const menu = blockMenu.value
  const instance = editor.value
  blockMenu.value = null
  if (!menu || !instance) return
  const node = instance.state.doc.nodeAt(menu.pos)
  if (!node) return
  if (action === 'delete') instance.chain().focus().deleteRange({ from: menu.pos, to: menu.pos + node.nodeSize }).run()
  else if (action === 'duplicate') instance.chain().focus().insertContentAt(menu.pos + node.nodeSize, node.toJSON()).run()
  else {
    instance.chain().focus().setTextSelection(menu.pos + 1).run()
    const at = instance.state.selection.from
    action.run(instance, { from: at, to: at })
  }
}

function startLink() {
  const instance = editor.value
  if (!instance) return
  linkInput.value = instance.getAttributes('link').href ?? ''
  linkMode.value = true
  colorMenu.value = false
  void nextTick(() => document.querySelector<HTMLInputElement>('.bubble-link input')?.focus())
}

function applyLink() {
  const href = linkInput.value.trim()
  const chain = editor.value?.chain().focus().extendMarkRange('link')
  if (!chain) return
  if (!href) chain.unsetLink().run()
  else chain.setLink({ href: /^[a-z][a-z0-9+.-]*:/i.test(href) ? href : 'https://' + href }).run()
  linkMode.value = false
}

function setColor(value: string) {
  const chain = editor.value?.chain().focus()
  if (!chain) return
  if (value) chain.setColor(value).run()
  else chain.unsetColor().run()
}

function setHighlight(value: string) {
  const chain = editor.value?.chain().focus()
  if (!chain) return
  if (value) chain.setHighlight({ color: value }).run()
  else chain.unsetHighlight().run()
}

function shouldShowBubble({ editor: instance, from, to }: { editor: Editor; from: number; to: number }) {
  if (!props.editable || from === to || instance.isActive('codeBlock') || instance.isActive('image')) return false
  const { selection } = instance.state
  return !('node' in selection)
}

// Clicking below the last block puts the cursor on a fresh line, like Notion.
function focusEnd() {
  const instance = editor.value
  if (!instance) return
  const last = instance.state.doc.lastChild
  if (last && last.type.name === 'paragraph' && last.content.size === 0) instance.chain().focus('end').run()
  else instance.chain().insertContentAt(instance.state.doc.content.size, { type: 'paragraph' }).focus('end').run()
}

function onHide() { linkMode.value = false; colorMenu.value = false }

defineExpose({
  setContent(content: JSONContent) { editor.value?.commands.setContent(content, { emitUpdate: false }) },
  focusStart() { editor.value?.chain().focus('start').run() },
})

const closeBlockMenu = (event: MouseEvent) => {
  if (!(event.target as HTMLElement).closest('.block-menu, .block-grip')) blockMenu.value = null
}
window.addEventListener('mousedown', closeBlockMenu)
onBeforeUnmount(() => {
  window.removeEventListener('mousedown', closeBlockMenu)
  editor.value?.destroy()
})
</script>

<template>
  <div class="editor-host" :class="{ readonly: !editable }">
    <BubbleMenu v-if="editor && editable" :editor="editor" :should-show="shouldShowBubble" :options="{ placement: 'top', onHide }">
      <div class="bubble" @mousedown.self.prevent>
        <form v-if="linkMode" class="bubble-link" @submit.prevent="applyLink">
          <input v-model="linkInput" placeholder="Paste a link…" @keydown.esc.prevent="linkMode = false" />
          <button class="icon-btn" type="submit" aria-label="Apply link"><Link2 /></button>
          <button class="icon-btn" type="button" aria-label="Remove link" @click="linkInput = ''; applyLink()"><Unlink /></button>
        </form>
        <template v-else>
          <button class="icon-btn" :class="{ active: editor.isActive('bold') }" aria-label="Bold" title="Bold (Ctrl+B)" @click="editor.chain().focus().toggleBold().run()"><Bold /></button>
          <button class="icon-btn" :class="{ active: editor.isActive('italic') }" aria-label="Italic" title="Italic (Ctrl+I)" @click="editor.chain().focus().toggleItalic().run()"><Italic /></button>
          <button class="icon-btn" :class="{ active: editor.isActive('underline') }" aria-label="Underline" title="Underline (Ctrl+U)" @click="editor.chain().focus().toggleUnderline().run()"><Underline /></button>
          <button class="icon-btn" :class="{ active: editor.isActive('strike') }" aria-label="Strikethrough" title="Strikethrough" @click="editor.chain().focus().toggleStrike().run()"><Strikethrough /></button>
          <button class="icon-btn" :class="{ active: editor.isActive('code') }" aria-label="Inline code" title="Inline code (Ctrl+E)" @click="editor.chain().focus().toggleCode().run()"><Code /></button>
          <span class="bubble-sep"></span>
          <button class="icon-btn" :class="{ active: editor.isActive('link') }" aria-label="Link" title="Link" @click="startLink"><Link2 /></button>
          <button class="icon-btn" :class="{ active: colorMenu }" aria-label="Text colour" title="Colour" @click="colorMenu = !colorMenu"><Highlighter /></button>
        </template>
        <div v-if="colorMenu && !linkMode" class="bubble-colors">
          <div class="menu-label">Text</div>
          <div class="swatches">
            <button v-for="c in textColors" :key="c.name" class="swatch" :title="c.name" :aria-label="c.name + ' text'" @click="setColor(c.value)">
              <span :style="{ color: c.value || 'var(--text)' }">A</span>
            </button>
          </div>
          <div class="menu-label">Background</div>
          <div class="swatches">
            <button v-for="c in highlights" :key="c.name" class="swatch" :title="c.name" :aria-label="c.name + ' background'" @click="setHighlight(c.value)">
              <span :style="{ background: c.value || 'transparent' }">A</span>
            </button>
          </div>
        </div>
      </div>
    </BubbleMenu>

    <EditorContent :editor="editor" />
    <div v-if="editable" class="editor-tail" aria-hidden="true" @mousedown.prevent="focusEnd"></div>
    <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" multiple hidden @change="onFile" />

    <Teleport to="body">
      <div v-if="blockMenu && blockNode" class="menu block-menu" :style="{ left: Math.min(blockMenu.x, 9999) + 'px', top: blockMenu.y + 'px' }" role="menu">
        <button class="menu-item danger" role="menuitem" @click="blockAction('delete')"><Trash2 /> Delete <span class="hint">Del</span></button>
        <button class="menu-item" role="menuitem" @click="blockAction('duplicate')"><Copy /> Duplicate</button>
        <template v-if="blockNode.isTextblock || ['bulletList', 'orderedList', 'taskList', 'blockquote'].includes(blockNode.type.name)">
          <div class="menu-sep"></div>
          <div class="menu-label">Turn into</div>
          <button v-for="item in turnInto" :key="item.title" class="menu-item" role="menuitem" @click="blockAction(item)">
            <span class="menu-icon" style="width:24px;height:24px;font-size:.7rem">{{ item.icon }}</span>{{ item.title }}
          </button>
        </template>
      </div>
    </Teleport>
  </div>
</template>
