import type { JSONContent, PageMeta } from './types'

function inline(nodes: JSONContent[] = [], titleOf: (id: string) => string): string {
  return nodes.map(node => {
    if (node.type === 'hardBreak') return '  \n'
    if (node.type === 'pageLink') return `[${titleOf(String(node.attrs?.id)) || String(node.attrs?.label ?? 'Untitled')}](${String(node.attrs?.id)})`
    if (node.type !== 'text') return ''
    let text = node.text ?? ''
    const marks = node.marks?.map(m => m.type) ?? []
    if (marks.includes('code')) return '`' + text + '`'
    if (marks.includes('bold')) text = `**${text}**`
    if (marks.includes('italic')) text = `*${text}*`
    if (marks.includes('strike')) text = `~~${text}~~`
    const link = node.marks?.find(m => m.type === 'link')
    if (link) text = `[${text}](${String(link.attrs?.href ?? '')})`
    return text
  }).join('')
}

function block(node: JSONContent, titleOf: (id: string) => string, indent = ''): string {
  const kids = node.content ?? []
  const text = () => inline(kids, titleOf)
  const children = (prefix: (index: number, child: JSONContent) => string) => kids.map((item, index) => {
    const [first, ...rest] = item.content ?? []
    const head = indent + prefix(index, item) + (first ? block(first, titleOf).trim() : '')
    const tail = rest.map(child => block(child, titleOf, indent + '  ')).join('')
    return head + '\n' + tail
  }).join('')

  switch (node.type) {
    case 'paragraph': return indent + text() + '\n\n'
    case 'heading': return '#'.repeat(Number(node.attrs?.level ?? 1)) + ' ' + text() + '\n\n'
    case 'bulletList': return children(() => '- ') + (indent ? '' : '\n')
    case 'orderedList': return children(index => `${index + 1}. `) + (indent ? '' : '\n')
    case 'taskList': return children((_, item) => item.attrs?.checked ? '- [x] ' : '- [ ] ') + (indent ? '' : '\n')
    case 'blockquote': return kids.map(child => '> ' + block(child, titleOf).trim()).join('\n>\n') + '\n\n'
    case 'callout': return kids.map((child, i) => '> ' + (i === 0 ? String(node.attrs?.emoji ?? '💡') + ' ' : '') + block(child, titleOf).trim()).join('\n') + '\n\n'
    case 'codeBlock': return '```' + String(node.attrs?.language ?? '') + '\n' + kids.map(k => k.text ?? '').join('') + '\n```\n\n'
    case 'horizontalRule': return '---\n\n'
    case 'image': return `![${String(node.attrs?.alt ?? '')}](${String(node.attrs?.src ?? '')})\n\n`
    case 'details': return kids.map(child => block(child, titleOf, indent)).join('')
    case 'detailsSummary': return '**' + text() + '**\n\n'
    case 'detailsContent': return kids.map(child => block(child, titleOf, indent)).join('')
    default: return kids.map(child => block(child, titleOf, indent)).join('')
  }
}

export function toMarkdown(page: Pick<PageMeta, 'title' | 'icon'>, content: JSONContent, titleOf: (id: string) => string): string {
  const heading = '# ' + (page.icon ? page.icon + ' ' : '') + (page.title.trim() || 'Untitled') + '\n\n'
  return (heading + block(content, titleOf)).replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

export function download(name: string, text: string, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
