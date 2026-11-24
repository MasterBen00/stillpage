import { ref } from 'vue'

type Theme = 'dark' | 'light'
export const theme = ref<Theme>(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')

export function setTheme(value: Theme) {
  theme.value = value
  document.documentElement.dataset.theme = value
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', value === 'dark' ? '#07080d' : '#ffffff')
  try { localStorage.setItem('stillpage-theme', value) } catch { /* applies to this tab only */ }
}

window.addEventListener('storage', event => {
  if (event.key === 'stillpage-theme') {
    theme.value = event.newValue === 'light' ? 'light' : 'dark'
    document.documentElement.dataset.theme = theme.value
  }
})
