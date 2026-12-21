<template>
  <div data-testid="backend-lens-cache">
    <p
      v-if="cache.length"
      class="bl-cache-counts"
    >
      <StatPill
        v-for="(count, type) in counts"
        :key="type"
        kind="cache"
        :text="`${type} · ${count}`"
        :title="counted(count, `cache ${type} event`, `cache ${type} events`)"
      />
    </p>
    <table
      v-if="cache.length"
      class="bl-table"
    >
      <thead>
        <tr>
          <th>Event</th>
          <th>Key</th>
          <th>Time</th>
          <th v-if="hasSources">
            Source
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(event, index) in cache"
          :key="index"
          :class="`bl-cache-${event.type}`"
        >
          <td class="bl-cache-type">
            {{ event.type }}
          </td>
          <td><code>{{ event.key }}</code></td>
          <td>{{ formatMs(event.durationMs) }}</td>
          <td
            v-if="hasSources"
            class="bl-muted"
          >
            <SourceLink
              v-if="event.callSite"
              :location="event.callSite"
            />
          </td>
        </tr>
      </tbody>
    </table>
    <p
      v-else
      class="bl-empty"
    >
      No cache events.
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { DebugCacheEvent } from '../core/types'
import { counted, formatMs } from './format'
import SourceLink from './SourceLink.vue'
import StatPill from './StatPill.vue'

const props = defineProps<{
  cache: readonly DebugCacheEvent[]
}>()

const hasSources = computed(() => props.cache.some(event => event.callSite))

const counts = computed(() => props.cache.reduce<Record<string, number>>((result, event) => {
  result[event.type] = (result[event.type] ?? 0) + 1
  return result
}, {}))
</script>
