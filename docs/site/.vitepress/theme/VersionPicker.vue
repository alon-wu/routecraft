<script setup lang="ts">
import { useData } from 'vitepress'
const { theme } = useData()
function change(event: Event) {
  const version = (event.target as HTMLSelectElement).value
  const base = theme.value.docRoot
  window.location.assign(version === 'main' ? base : `${base}v/${version}/`)
}
</script>

<template>
  <label class="version-picker">文档版本
    <select aria-label="文档版本" :value="theme.docVersion" @change="change">
      <option value="main">开发版 (main)</option>
      <option v-for="version in theme.docVersions" :key="version" :value="version">{{ version }}</option>
    </select>
  </label>
</template>

<style scoped>
.version-picker { display: inline-flex; align-items: center; gap: .45rem; align-self: center; font-size: .8rem; margin: .4rem .6rem .4rem 0; }
select { cursor: pointer; color: var(--vp-c-text-1); background: var(--vp-c-bg-soft); border: 1px solid var(--vp-c-divider); padding: .2rem .4rem; border-radius: .35rem; }
</style>
