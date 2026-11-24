<script setup lang="ts">
import { inject } from 'vue'
import { ChevronsRight, Menu } from 'lucide-vue-next'
import { store } from './store'

const openNav = inject<() => void>('openNav', () => {})
</script>

<template>
  <header class="topbar">
    <button v-if="!store.sidebarOpen" class="icon-btn desktop-only" aria-label="Open sidebar" title="Open sidebar (Ctrl+\)" @click="store.sidebarOpen = true"><ChevronsRight /></button>
    <button class="icon-btn mobile-only" aria-label="Open navigation" @click="openNav()"><Menu /></button>
    <nav class="crumbs" aria-label="Breadcrumb"><slot /></nav>
    <slot name="actions" />
  </header>
</template>
