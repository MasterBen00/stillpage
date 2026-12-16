<script setup lang="ts">
import { ref } from 'vue'
import { ArrowRight, CheckSquare, Columns3, FileStack, Globe2, KeyRound, Search, Slash } from 'lucide-vue-next'
import { api } from './api'
import { errorMessage } from './store'
import type { User } from './types'

const emit = defineEmits<{ 'signed-in': [user: User, fresh: boolean] }>()
const mode = ref<'login' | 'register'>('login')
const username = ref('')
const password = ref('')
const busy = ref(false)
const error = ref('')

async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const user = await api.auth(mode.value, username.value.trim(), password.value)
    password.value = ''
    emit('signed-in', user, mode.value === 'register')
  } catch (caught) {
    error.value = errorMessage(caught)
  } finally {
    busy.value = false
  }
}

const features = [
  { icon: Slash, text: 'Slash commands & Markdown' },
  { icon: FileStack, text: 'Pages inside pages' },
  { icon: Columns3, text: 'Table & board databases' },
  { icon: CheckSquare, text: 'To-dos, toggles, callouts' },
  { icon: Search, text: 'Ctrl+K search everything' },
  { icon: Globe2, text: 'Publish a page to the web' },
]
</script>

<template>
  <main class="auth">
    <section class="auth-pitch">
      <div class="auth-brand"><img src="/icon.svg" alt="" /> <span>Stillpage<em>.</em></span></div>
      <h1>Your notes, docs and projects — <span>one calm workspace.</span></h1>
      <p>Write with blocks, nest pages as deep as you like, and track work in table or board databases. Everything stays private to your account.</p>
      <ul class="auth-features">
        <li v-for="f in features" :key="f.text"><component :is="f.icon" /> {{ f.text }}</li>
      </ul>
    </section>

    <section class="auth-form-wrap">
      <form class="auth-card" @submit.prevent="submit">
        <span class="shared-badge"><KeyRound /> One account · Stillnote + Stillpage</span>
        <h2>{{ mode === 'login' ? 'Welcome back' : 'Create your account' }}</h2>
        <p v-if="mode === 'login'">Sign in with your Stillpage or Stillnote username and password.</p>
        <p v-else>Your new account works in both Stillpage and Stillnote.</p>

        <div class="auth-tabs" role="group" aria-label="Account action">
          <button type="button" :aria-pressed="mode === 'login'" @click="mode = 'login'; error = ''">Sign in</button>
          <button type="button" :aria-pressed="mode === 'register'" @click="mode = 'register'; error = ''">Create account</button>
        </div>

        <label for="username">Username</label>
        <input id="username" v-model="username" class="field" autocomplete="username" autocapitalize="off" spellcheck="false"
          minlength="3" maxlength="32" required :disabled="busy" />
        <label for="password">Password</label>
        <input id="password" v-model="password" class="field" type="password" :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
          :minlength="mode === 'register' ? 15 : 1" maxlength="128" required :disabled="busy" />
        <p v-if="mode === 'register'" class="auth-hint">Use 3–32 letters, numbers, hyphens or underscores, and a password of at least 15 characters. There's no email reset, so keep your password somewhere safe.</p>
        <p v-if="error" class="auth-error" role="alert">{{ error }}</p>
        <button class="btn btn-primary" type="submit" :disabled="busy">
          {{ busy ? 'Connecting…' : mode === 'login' ? 'Sign in' : 'Create account' }} <ArrowRight />
        </button>

        <RouterLink class="btn demo-link" to="/demo">Explore a sample project</RouterLink>
        <div class="shared-note">
          <KeyRound />
          <span><strong>Already use Stillnote?</strong> You don't need a new account — sign in here with the same username and password. Accounts made here also work in <a href="https://stillnote.baniamin.com" target="_blank" rel="noopener">Stillnote</a>.</span>
        </div>
      </form>
    </section>
  </main>
</template>

<style scoped>
.demo-link { width: 100%; margin-top: 12px; min-height: 42px; }
</style>
