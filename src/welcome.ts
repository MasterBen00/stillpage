import { defaultSchema } from './database/db'
import { createPage } from './store'
import type { JSONContent } from './types'

const p = (...content: JSONContent[]): JSONContent => ({ type: 'paragraph', content })
const t = (text: string, ...marks: string[]): JSONContent => ({ type: 'text', text, ...(marks.length ? { marks: marks.map(type => ({ type })) } : {}) })
const h = (level: number, text: string): JSONContent => ({ type: 'heading', attrs: { level }, content: [t(text)] })
const todo = (text: string, checked = false): JSONContent => ({ type: 'taskItem', attrs: { checked }, content: [p(t(text))] })
const bullet = (...items: JSONContent[][]): JSONContent => ({ type: 'bulletList', content: items.map(content => ({ type: 'listItem', content: [p(...content)] })) })

/** First-run content for a workspace with no pages, so every feature is one click away. */
export async function seedWelcome(_fresh = false) {
  try {
    const tasks = defaultSchema()
    const [notStarted, inProgress, done] = tasks.properties[0]!.options!
    const welcome = await createPage({ title: 'Getting started', icon: '👋', cover: 'gradient:0' })
    const db = await createPage({ parent_id: welcome.id, kind: 'database', title: 'Tasks', icon: '✅', schema: tasks })
    await createPage({ parent_id: db.id, title: 'Try the slash menu', props: { status: done!.id, date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } })
    await createPage({ parent_id: db.id, title: 'Drag a card on the board', props: { status: inProgress!.id } })
    await createPage({ parent_id: db.id, title: 'Publish a page to the web', props: { status: notStarted!.id } })

    const content: JSONContent = {
      type: 'doc',
      content: [
        p(t('Welcome to Stillpage. This page is yours to edit — try things out, then delete it whenever you like.')),
        { type: 'callout', attrs: { emoji: '🔑' }, content: [p(t('One account, two apps. ', 'bold'), t('Your username and password also sign you in to Stillnote, and Stillnote accounts work here.'))] },
        h(2, 'Write with blocks'),
        bullet(
          [t('Type '), t('/', 'code'), t(' for headings, lists, to-dos, toggles, callouts, code, images and more.')],
          [t('Markdown works as you type: '), t('#', 'code'), t(', '), t('-', 'code'), t(', '), t('[]', 'code'), t(', '), t('>', 'code'), t(', '), t('```', 'code'), t('.')],
          [t('Select text for '), t('bold', 'bold'), t(', '), t('italic', 'italic'), t(', links and colours.')],
          [t('Hover a block and drag the '), t('⋮⋮', 'bold'), t(' handle to move it.')],
        ),
        h(2, 'Organise with pages'),
        bullet(
          [t('Type '), t('@', 'code'), t(' or '), t('[[', 'code'), t(' to link another page — it shows up in that page’s backlinks.')],
          [t('Add pages inside pages from the sidebar, and star the ones you open often.')],
          [t('Press '), t('Ctrl + K', 'code'), t(' to search titles and text across your workspace.')],
        ),
        h(2, 'Track work in a database'),
        p(t('Open '), { type: 'pageLink', attrs: { id: db.id, label: 'Tasks' } }, t(' to see the same rows as a table and as a board.')),
        { type: 'taskList', content: [todo('Open this page', true), todo('Create your first page'), todo('Upload an image with /image')] },
        { type: 'details', content: [{ type: 'detailsSummary', content: [t('Click to open this toggle')] }, { type: 'detailsContent', content: [p(t('Toggles keep long details tidy.'))] }] },
        { type: 'codeBlock', attrs: { language: 'typescript' }, content: [t("const page = await stillpage.create({ title: 'Ideas' })")] },
      ],
    }
    const { saveContent } = await import('./store')
    await saveContent(welcome.id, { content, plain: 'Welcome to Stillpage', links: [db.id] })
  } catch { /* the workspace still works without sample content */ }
}
