<script setup lang="ts">
import { useMessages } from "./i18n.ts";
const messages = useMessages();
</script>

<template>
  <section>
    <h1>{{ messages.heading }}</h1>
    <p>{{ messages.status }}</p>
  </section>
</template>
