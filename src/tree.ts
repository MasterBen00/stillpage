import { reactive, ref } from 'vue'

const key = 'stillpage-expanded'
function load(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(key) ?? '[]') as string[]) } catch { return new Set() }
}

export const expanded = ref<Set<string>>(load())
export const dragState = reactive({ id: null as string | null })

export function toggleExpanded(id: string) {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
  try { localStorage.setItem(key, JSON.stringify([...next].slice(-400))) } catch { /* optional */ }
}

export function expand(ids: string[]) {
  const next = new Set(expanded.value)
  ids.forEach(id => next.add(id))
  expanded.value = next
}
