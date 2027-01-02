<script setup lang="ts">
import type { Word } from "./editor";

// A step's or a value's name in a menu, with what's filled in later quieter than the words around it.
defineProps<{ label?: string | undefined; parts?: Word[] | undefined }>();
</script>

<template>
  <span class="wf-menu-words"
    ><template v-if="parts"
      ><span v-for="(p, i) in parts" :key="i" :class="{ 'wf-menu-input': p.input }">{{
        p.text
      }}</span></template
    ><template v-else>{{ label }}</template></span
  >
</template>
