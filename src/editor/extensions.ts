import { Extension, type AnyExtension, type Editor, type Range } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import Image from '@tiptap/extension-image'
import Highlight from '@tiptap/extension-highlight'
import { Color, TextStyle } from '@tiptap/extension-text-style'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import Suggestion from '@tiptap/suggestion'
import { common, createLowlight } from 'lowlight'
import { Callout } from './callout'
import CommandList from './CommandList.vue'
import { DragHandle } from './dragHandle'
import { PageLink } from './pageLink'
import { floatingRenderer, type CommandItem } from './suggest'

export const lowlight = createLowlight(common)

export interface EditorActions {
  pickImage: (editor: Editor) => void
  createSubpage: (editor: Editor, range: Range, kind: 'page' | 'database') => void
  pageItems: (query: string) => CommandItem[]
  onBlockMenu: (pos: number, anchor: DOMRect) => void
}

const blocks: CommandItem[] = [
  { title: 'Text', description: 'Plain paragraph', icon: 'Aa', keywords: 'paragraph p', run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
  { title: 'Heading 1', description: 'Big section heading', icon: 'H1', keywords: 'h1 title', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
  { title: 'Heading 2', description: 'Medium section heading', icon: 'H2', keywords: 'h2 subtitle', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
  { title: 'Heading 3', description: 'Small section heading', icon: 'H3', keywords: 'h3', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
  { title: 'To-do list', description: 'Track tasks with checkboxes', icon: '☑', keywords: 'todo task checkbox check', run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
  { title: 'Bulleted list', description: 'Simple bulleted list', icon: '•', keywords: 'ul unordered bullet', run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
  { title: 'Numbered list', description: 'List with numbering', icon: '1.', keywords: 'ol ordered number', run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
  { title: 'Toggle', description: 'Collapsible section', icon: '▸', keywords: 'details collapse accordion', run: (e, r) => e.chain().focus().deleteRange(r).setDetails().run() },
  { title: 'Quote', description: 'Capture a quote', icon: '❝', keywords: 'blockquote citation', run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
  { title: 'Callout', description: 'Make writing stand out', icon: '💡', keywords: 'note info tip warning', run: (e, r) => e.chain().focus().deleteRange(r).setCallout().run() },
  { title: 'Code', description: 'Code with syntax highlighting', icon: '</>', keywords: 'code snippet pre', run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
  { title: 'Divider', description: 'Separate sections', icon: '—', keywords: 'hr rule line separator', run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
]

export function editorExtensions(options: { editable: boolean; actions?: EditorActions; placeholder?: string }): AnyExtension[] {
  const { actions } = options
  const extensions: AnyExtension[] = [
    StarterKit.configure({
      codeBlock: false,
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: !options.editable, autolink: true, defaultProtocol: 'https', HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } },
      dropcursor: { color: '#7c6cff', width: 3 },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Image.configure({ allowBase64: false }),
    Highlight.configure({ multicolor: true }),
    TextStyle,
    Color,
    CodeBlockLowlight.configure({ lowlight, defaultLanguage: 'plaintext' }),
    Details.configure({ persist: true, HTMLAttributes: { class: 'toggle' } }),
    DetailsSummary,
    DetailsContent,
    Callout,
    PageLink.configure({ items: actions?.pageItems ?? (() => []) }),
  ]
  if (!options.editable || !actions) return extensions

  const media: CommandItem[] = [
    { title: 'Image', description: 'Upload from your device', icon: '🖼', keywords: 'picture photo upload img', run: (e, r) => { e.chain().focus().deleteRange(r).run(); actions.pickImage(e) } },
    { title: 'Page', description: 'Embed a sub-page inside this page', icon: '📄', keywords: 'subpage new child', run: (e, r) => actions.createSubpage(e, r, 'page') },
    { title: 'Database', description: 'Table and board views', icon: '▦', keywords: 'table board kanban db', run: (e, r) => actions.createSubpage(e, r, 'database') },
    { title: 'Link to page', description: 'Mention another page', icon: '↗', keywords: 'mention link reference', run: (e, r) => e.chain().focus().deleteRange(r).insertContent('@').run() },
  ]
  const all = [...blocks, ...media]

  extensions.push(
    Placeholder.configure({
      includeChildren: true,
      placeholder: ({ node }) => {
        if (node.type.name === 'heading') return 'Heading ' + node.attrs.level
        if (node.type.name === 'detailsSummary') return 'Toggle'
        return options.placeholder ?? "Write, or press '/' for commands…"
      },
    }),
    Extension.create({
      name: 'slashCommand',
      addProseMirrorPlugins() {
        return [Suggestion<CommandItem>({
          editor: this.editor,
          char: '/',
          pluginKey: new PluginKey('slashCommand'),
          startOfLine: false,
          items: ({ query }) => {
            const q = query.toLowerCase().trim()
            return q ? all.filter(item => (item.title + ' ' + (item.keywords ?? '')).toLowerCase().includes(q)) : all
          },
          command: ({ editor, range, props }) => props.run(editor, range),
          render: floatingRenderer<CommandItem>(CommandList),
        })]
      },
    }),
    DragHandle.configure({ onMenu: actions.onBlockMenu }),
  )
  return extensions
}

/** Block types offered in "Turn into". */
export const turnInto = blocks.filter(item => !['Divider'].includes(item.title))
