<script setup lang="ts">
import { Printer } from 'lucide-vue-next'

function printPage() {
  window.print()
}
</script>

<template>
  <button type="button" class="btn print-hidden" @click="printPage"><Printer aria-hidden="true" /> Print page</button>
</template>
