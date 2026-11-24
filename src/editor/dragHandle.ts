import { Extension } from '@tiptap/core'
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

export interface DragHandleOptions {
  onMenu: (pos: number, anchor: DOMRect) => void
}

const grip = '<svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="2.5" cy="3" r="1.4"/><circle cx="7.5" cy="3" r="1.4"/><circle cx="2.5" cy="8" r="1.4"/><circle cx="7.5" cy="8" r="1.4"/><circle cx="2.5" cy="13" r="1.4"/><circle cx="7.5" cy="13" r="1.4"/></g></svg>'
const plus = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'

/** Finds the top-level block under a vertical coordinate. */
function blockAt(view: EditorView, y: number): { pos: number; dom: HTMLElement } | null {
  const box = view.dom.getBoundingClientRect()
  const hit = view.posAtCoords({ left: box.left + Math.min(60, box.width / 2), top: y })
  if (!hit) return null
  const pos = hit.inside >= 0 ? hit.inside : hit.pos
  const $pos = view.state.doc.resolve(Math.min(pos, view.state.doc.content.size))
  if ($pos.depth === 0) {
    const node = view.state.doc.nodeAt(pos)
    const dom = node ? view.nodeDOM(pos) : null
    return dom instanceof HTMLElement ? { pos, dom } : null
  }
  const start = $pos.before(1)
  const dom = view.nodeDOM(start)
  return dom instanceof HTMLElement ? { pos: start, dom } : null
}

// A Notion-style handle beside each block: "+" inserts a block below, the grip drags or opens the block menu.
export const DragHandle = Extension.create<DragHandleOptions>({
  name: 'dragHandle',
  addOptions() { return { onMenu: () => {} } },
  addProseMirrorPlugins() {
    const options = this.options
    return [new Plugin({
      key: new PluginKey('dragHandle'),
      view(view) {
        const handle = document.createElement('div')
        handle.className = 'block-handle'
        handle.innerHTML = `<button type="button" class="block-add" aria-label="Add block below" title="Add block below">${plus}</button><button type="button" class="block-grip" draggable="true" aria-label="Drag to move, click for options" title="Drag to move · click for options">${grip}</button>`
        const add = handle.querySelector<HTMLButtonElement>('.block-add')!
        const gripButton = handle.querySelector<HTMLButtonElement>('.block-grip')!
        let current: { pos: number; dom: HTMLElement } | null = null
        const host = view.dom.parentElement!
        host.style.position = 'relative'
        host.appendChild(handle)

        const hide = () => { handle.classList.remove('visible'); current = null }
        const show = (block: { pos: number; dom: HTMLElement }) => {
          current = block
          const hostBox = host.getBoundingClientRect()
          const box = block.dom.getBoundingClientRect()
          const line = Number.parseFloat(getComputedStyle(block.dom).lineHeight) || 24
          const top = box.top - hostBox.top + Math.min(line, box.height) / 2 - 12
          handle.style.top = top + 'px'
          handle.classList.add('visible')
        }

        const onMove = (event: MouseEvent) => {
          if (!view.editable || view.dragging) return
          const box = view.dom.getBoundingClientRect()
          if (event.clientY < box.top || event.clientY > box.bottom) return hide()
          const block = blockAt(view, event.clientY)
          if (block) show(block)
        }
        const onLeave = (event: MouseEvent) => {
          if (!host.contains(event.relatedTarget as globalThis.Node | null)) hide()
        }

        add.addEventListener('mousedown', event => event.preventDefault())
        add.addEventListener('click', () => {
          if (!current) return
          const node = view.state.doc.nodeAt(current.pos)
          if (!node) return
          const after = current.pos + node.nodeSize
          const empty = node.type.name === 'paragraph' && node.content.size === 0
          let tr = view.state.tr
          let cursor = current.pos + 1
          if (!empty) {
            tr = tr.insert(after, view.state.schema.nodes.paragraph!.create())
            cursor = after + 1
          }
          tr = tr.setSelection(TextSelection.create(tr.doc, cursor)).insertText('/')
          view.dispatch(tr.scrollIntoView())
          view.focus()
        })

        gripButton.addEventListener('click', () => {
          if (!current) return
          view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, current.pos)))
          options.onMenu(current.pos, gripButton.getBoundingClientRect())
        })
        gripButton.addEventListener('dragstart', event => {
          if (!current || !event.dataTransfer) return
          const selection = NodeSelection.create(view.state.doc, current.pos)
          view.dispatch(view.state.tr.setSelection(selection))
          const slice = selection.content()
          const { dom, text } = view.serializeForClipboard(slice)
          event.dataTransfer.clearData()
          event.dataTransfer.setData('text/html', dom.innerHTML)
          event.dataTransfer.setData('text/plain', text)
          event.dataTransfer.effectAllowed = 'copyMove'
          event.dataTransfer.setDragImage(current.dom, 0, 0)
          view.dragging = { slice, move: true }
          handle.classList.add('dragging')
        })
        gripButton.addEventListener('dragend', () => handle.classList.remove('dragging'))

        host.addEventListener('mousemove', onMove)
        host.addEventListener('mouseleave', onLeave)
        return {
          update(_view, previous) { if (!previous.doc.eq(view.state.doc)) hide() },
          destroy() {
            host.removeEventListener('mousemove', onMove)
            host.removeEventListener('mouseleave', onLeave)
            handle.remove()
          },
        }
      },
    })]
  },
})
