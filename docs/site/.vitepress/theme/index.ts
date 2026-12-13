import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import VersionPicker from './VersionPicker.vue'
import './install-tabs.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) { app.component('VersionPicker', VersionPicker) },
} satisfies Theme
