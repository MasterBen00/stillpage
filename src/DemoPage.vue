<script setup lang="ts">
import { ref } from 'vue'
import Editor from './editor/Editor.vue'
import PrintButton from './PrintButton.vue'
import type { JSONContent } from './types'
import { coverStyle } from './covers'

const content: JSONContent = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'We asked five readers to find a saved book with their phones offline. Three opened Search first. The other two went straight to their shelf.' }] },
    { type: 'callout', attrs: { emoji: '💡' }, content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Our decision. ', marks: [{ type: 'bold' }] }, { type: 'text', text: 'Show downloaded books in search, even without a connection.' }] },
    ] },
  ],
}
const tasks = [
  { title: 'Interview five readers', status: 'Done', owner: 'Mira' },
  { title: 'Index downloaded titles', status: 'In progress', owner: 'Sami' },
  { title: 'Repeat the offline test', status: 'Planned', owner: 'Mira' },
]
const board = ref(true)
</script>

<template>
  <main class="page public-document has-cover">
    <div class="cover" :style="coverStyle('gradient:2')"></div>
    <div class="page-inner">
      <header class="bar print-hidden">
        <span>Stillpage · Read-only sample</span>
        <div class="demo-actions">
          <PrintButton />
          <a class="btn" href="/">Open Stillpage</a>
        </div>
      </header>
      <h1 class="page-title">Offline reading retrospective</h1>
      <p class="caption">Fictional project · Design team</p>
      <Editor :content="content" :editable="false" />
      <section aria-labelledby="tasks">
        <div class="bar">
          <h2 id="tasks">Next steps</h2>
          <div class="print-hidden" role="group" aria-label="Task view">
            <button class="btn" :aria-pressed="board" @click="board = true">Board</button>
            <button class="btn" :aria-pressed="!board" @click="board = false">Table</button>
          </div>
        </div>
        <div v-if="board" class="lanes">
          <section v-for="status in ['Planned', 'In progress', 'Done']" :key="status">
            <h3>{{ status }}</h3>
            <article v-for="task in tasks.filter(t => t.status === status)" :key="task.title">
              {{ task.title }}<small>{{ task.owner }}</small>
            </article>
          </section>
        </div>
        <table v-else aria-label="Project tasks">
          <thead><tr><th>Task</th><th>Status</th><th>Owner</th></tr></thead>
          <tbody><tr v-for="task in tasks" :key="task.title"><td>{{ task.title }}</td><td>{{ task.status }}</td><td>{{ task.owner }}</td></tr></tbody>
        </table>
      </section>
    </div>
  </main>
</template>

<style scoped>
.cover { height: clamp(80px, 16vh, 170px); }
.bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin: 22px 0; }
.demo-actions { display: flex; flex-wrap: wrap; gap: 8px; }
header, .caption, small { color: var(--muted); font-size: .88rem; }
.caption { margin: 10px 0 20px; }
h2, h3 { margin: 0; }
h3 { font-size: .88rem; color: var(--accent); }
button + button { margin-left: 6px; }
[aria-pressed=true] { background: var(--selected); color: var(--accent); }
.lanes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); gap: 14px; }
article { background: var(--raised); border: 1px solid var(--line); border-radius: 10px; margin-top: 10px; padding: 14px; }
small { display: block; margin-top: 10px; }
table { width: 100%; border-collapse: collapse; text-align: left; font-size: .9rem; }
th, td { padding: 10px 5px; border-bottom: 1px solid var(--line); }
</style>
