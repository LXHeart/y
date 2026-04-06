import { createRouter, createWebHistory } from 'vue-router'
import Home from '../views/Home.vue'
import Settings from '../views/Settings.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: Home },
    { path: '/script', component: () => import('../views/Script.vue') },
    { path: '/settings', component: Settings },
  ],
})

export default router
