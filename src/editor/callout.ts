import { Node, mergeAttributes } from '@tiptap/core'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: { setCallout: (emoji?: string) => ReturnType }
  }
}

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'paragraph+',
  defining: true,
  addAttributes() {
    return {
      emoji: { default: '💡', parseHTML: el => el.getAttribute('data-emoji') ?? '💡', renderHTML: attrs => ({ 'data-emoji': attrs.emoji }) },
    }
  },
  parseHTML() { return [{ tag: 'div[data-type="callout"]' }] },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'callout', class: 'callout' }), ['div', { class: 'callout-body' }, 0]]
  },
  addCommands() {
    return {
      setCallout: (emoji = '💡') => ({ commands }) => commands.wrapIn(this.name, { emoji }),
    }
  },
})
