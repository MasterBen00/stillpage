<script setup lang="ts">
import { computed } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { FileText } from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import { isTrashed, pageTitle, store } from '../store'

const props = defineProps(nodeViewProps)
const router = useRouter()
const page = computed(() => store.pages[props.node.attrs.id as string])
const label = computed(() => page.value ? pageTitle(page.value) : String(props.node.attrs.label || 'Untitled'))
const missing = computed(() => store.user !== null && store.loaded && (!page.value || isTrashed(page.value.id)))

function open(event: MouseEvent) {
  if (!store.user || !page.value) return
  event.preventDefault()
  void router.push('/' + page.value.id)
}
</script>

<template>
  <NodeViewWrapper as="span" class="page-link" :class="{ missing }" :data-page-id="node.attrs.id" contenteditable="false"
    role="link" tabindex="0" @click="open" @keydown.enter="open">
    <span class="page-link-icon">{{ page?.icon || '' }}<FileText v-if="!page?.icon" /></span><span class="page-link-label">{{ label }}</span>
  </NodeViewWrapper>
</template>
