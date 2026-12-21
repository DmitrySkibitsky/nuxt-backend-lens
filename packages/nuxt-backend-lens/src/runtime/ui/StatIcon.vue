<template>
  <svg
    class="bl-stat-icon"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.4"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <template v-if="name === 'duration'">
      <circle
        cx="8"
        cy="8"
        r="6"
      />
      <path d="M8 4.5V8l2.5 1.5" />
    </template>
    <template v-else-if="name === 'requests'">
      <path d="M5 13V3M2 6l3-3 3 3M11 3v10M8 10l3 3 3-3" />
    </template>
    <template v-else-if="name === 'queries'">
      <ellipse
        cx="8"
        cy="3.75"
        rx="5"
        ry="1.75"
      />
      <path d="M3 3.75v8.5c0 .97 2.24 1.75 5 1.75s5-.78 5-1.75v-8.5" />
      <path d="M3 8c0 .97 2.24 1.75 5 1.75S13 8.97 13 8" />
    </template>
    <template v-else-if="name === 'logs'">
      <path d="M6 4h7.5M6 8h7.5M6 12h7.5M2.5 4h.5M2.5 8h.5M2.5 12h.5" />
    </template>
    <template v-else-if="name === 'cache'">
      <path d="M8 1.75 13.5 4.5v7L8 14.25 2.5 11.5v-7z" />
      <path d="M2.5 4.5 8 7.25l5.5-2.75M8 7.25v7" />
    </template>
    <template v-else-if="name === 'exceptions'">
      <path d="M8 2 14.5 13.5h-13z" />
      <path d="M8 6.5v3M8 11.5v.25" />
    </template>
    <template v-else-if="name === 'memory'">
      <rect
        x="3.5"
        y="3.5"
        width="9"
        height="9"
        rx="1"
      />
      <path d="M6 1.5v2M10 1.5v2M6 12.5v2M10 12.5v2M1.5 6h2M1.5 10h2M12.5 6h2M12.5 10h2" />
    </template>
  </svg>
</template>

<script setup lang="ts">
export type StatKind = 'duration' | 'requests' | 'queries' | 'logs' | 'cache' | 'exceptions' | 'memory'

defineProps<{
  name: StatKind
}>()
</script>
