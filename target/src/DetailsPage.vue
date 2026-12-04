<script setup lang="ts">
import { useMessages } from "./i18n.ts";
const messages = useMessages();
</script>

<template>
  <section>
    <h1>{{ messages.details }}</h1>
    <p>{{ messages.detail }}</p>
  </section>
</template>
