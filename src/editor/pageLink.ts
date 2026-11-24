import { Node, mergeAttributes } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import Suggestion from '@tiptap/suggestion'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import PageLinkView from './PageLinkView.vue'
import { floatingRenderer, type CommandItem } from './suggest'
import CommandList from './CommandList.vue'

export interface PageLinkOptions {
  /** Items for the picker; empty in read-only views. */
  items: (query: string) => CommandItem[]
}

// An inline link to another page. It stores the page id plus the title at insert time,
// so read-only (published) views can still show a label.
export const PageLink = Node.create<PageLinkOptions>({
  name: 'pageLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addOptions() { return { items: () => [] } },
  addAttributes() {
    return {
      id: { default: null, parseHTML: el => el.getAttribute('data-page-id'), renderHTML: attrs => ({ 'data-page-id': attrs.id }) },
      label: { default: '', parseHTML: el => el.textContent ?? '', renderHTML: () => ({}) },
    }
  },
  parseHTML() { return [{ tag: 'a[data-type="page-link"]' }] },
  renderHTML({ node, HTMLAttributes }) {
    return ['a', mergeAttributes(HTMLAttributes, { 'data-type': 'page-link', href: '/' + node.attrs.id }), String(node.attrs.label || 'Untitled')]
  },
  renderText({ node }) { return String(node.attrs.label || 'Untitled') },
  addNodeView() { return VueNodeViewRenderer(PageLinkView) },
  addProseMirrorPlugins() {
    const make = (char: string, key: string) => Suggestion<CommandItem>({
      editor: this.editor,
      char,
      pluginKey: new PluginKey(key),
      allowSpaces: true,
      items: ({ query }) => this.options.items(query),
      command: ({ editor, range, props }) => props.run(editor, range),
      render: floatingRenderer<CommandItem>(CommandList),
    })
    return [make('@', 'pageMention'), make('[[', 'pageBrackets')]
  },
})
