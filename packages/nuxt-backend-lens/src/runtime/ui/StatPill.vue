<template>
  <span
    class="bl-stat"
    :class="`bl-stat-${kind}`"
    :title="title"
    :data-testid="`backend-lens-stat-${kind}`"
  >
    <StatIcon :name="kind" />
    {{ text }}
  </span>
</template>

<script setup lang="ts">
import StatIcon, { type StatKind } from './StatIcon.vue'

defineProps<{
  kind: StatKind
  text: string
  /** Spelled out: the pill shows an icon and a short value only. */
  title: string
}>()
</script>
