<script setup lang="ts">
import { autoUpdate, computePosition, flip, offset, shift, type Placement } from '@floating-ui/dom'
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ anchor: HTMLElement | null | undefined; placement?: Placement; width?: string }>(), { placement: 'bottom-start' })
const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLElement>()
let stop: (() => void) | undefined

async function place() {
  if (!props.anchor || !panel.value) return
  const { x, y } = await computePosition(props.anchor, panel.value, {
    placement: props.placement, strategy: 'fixed', middleware: [offset(6), flip(), shift({ padding: 8 })],
  })
  Object.assign(panel.value.style, { left: x + 'px', top: y + 'px' })
}

function outside(event: MouseEvent) {
  const target = event.target as globalThis.Node
  if (panel.value?.contains(target) || props.anchor?.contains(target)) return
  emit('close')
}
function escape(event: KeyboardEvent) { if (event.key === 'Escape') { event.stopPropagation(); emit('close') } }

watch(() => props.anchor, async anchor => {
  stop?.()
  await nextTick()
  if (anchor && panel.value) stop = autoUpdate(anchor, panel.value, () => void place())
}, { immediate: true })

window.addEventListener('mousedown', outside, true)
window.addEventListener('keydown', escape, true)
onBeforeUnmount(() => {
  stop?.()
  window.removeEventListener('mousedown', outside, true)
  window.removeEventListener('keydown', escape, true)
})
</script>

<template>
  <Teleport to="body">
    <div ref="panel" class="menu" :style="{ left: '-9999px', top: '0', width }" role="dialog"><slot /></div>
  </Teleport>
</template>
