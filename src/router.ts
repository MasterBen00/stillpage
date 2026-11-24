import { createRouter, createWebHistory } from 'vue-router'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: () => import('./HomeView.vue') },
    { path: '/trash', name: 'trash', component: () => import('./TrashView.vue') },
    { path: '/p/:publicId', name: 'public', component: () => import('./PublicPage.vue'), meta: { public: true } },
    { path: '/:id([0-9a-f-]{36})', name: 'page', component: () => import('./PageView.vue'), props: true },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
