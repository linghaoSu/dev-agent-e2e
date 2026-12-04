<script setup lang="ts">
import { computed, provide, ref, watchEffect } from "vue";
import { RouterLink, RouterView } from "vue-router";
import { localeKey, readLocale, translate } from "./i18n.ts";

const locale = ref(readLocale(navigator.language));
provide(localeKey, locale);
const messages = computed(() => translate(locale.value));
watchEffect(() => { document.documentElement.lang = locale.value; });
</script>

<template>
  <main>
    <header>
      <nav :aria-label="messages.heading">
        <RouterLink to="/">{{ messages.home }}</RouterLink>
        <RouterLink to="/details">{{ messages.details }}</RouterLink>
      </nav>
      <label>
        {{ messages.language }}
        <select v-model="locale">
          <option value="en">English</option>
          <option value="zh">中文</option>
        </select>
      </label>
    </header>
    <RouterView />
  </main>
</template>

<style>
body { margin: 0; color: #192b24; background: #f4f8f5; font: 1rem/1.6 system-ui, sans-serif; }
main { max-width: 44rem; margin: auto; padding: 2rem 1rem; }
header, nav { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; }
header { justify-content: space-between; padding-bottom: 1rem; border-bottom: 1px solid #bdcbc4; }
a { color: #174d3b; }
a.router-link-exact-active { font-weight: 700; }
select { margin-inline-start: .4rem; font: inherit; }
section { padding-block: 2rem; }
</style>
