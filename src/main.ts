import { createApp } from 'vue'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './style.css'
import './editor/editor.css'
import './database/database.css'
import App from './App.vue'
import { router } from './router'

const app = createApp(App).use(router)
void router.isReady().then(() => app.mount('#app'))
