<template>
  <ul class="bl-list">
    <template
      v-for="({ entry, hits }, index) in rows"
      :key="entry.key"
    >
      <li
        v-if="index === entries.length && hits"
        class="bl-action bl-search-section"
        data-testid="backend-lens-search-content"
      >
        Found inside requests
      </li>
      <li
        v-else-if="!hits && startsActionGroup(index)"
        class="bl-action"
        data-testid="backend-lens-action"
        :title="`Requests started within ${lens.options.actions.windowMs} ms of this action`"
      >
        <span aria-hidden="true">⚡</span> {{ actionLabel(entry) }}
      </li>
      <li :data-testid="hits ? 'backend-lens-content-match' : undefined">
        <button
          type="button"
          class="bl-list-item"
          :class="{ 'bl-selected': entry.key === selectedKey }"
          :data-testid="`backend-lens-request-${entry.key}`"
          :title="entry.url"
          @click="emit('select', entry.key)"
        >
          <span
            class="bl-method"
            :class="methodClass(entry.method)"
          >{{ entry.method }}</span>
          <span class="bl-path">{{ entry.path }}</span>
          <span
            class="bl-status"
            :class="statusClass(entry.status)"
          >{{ entry.status }}</span>
          <span class="bl-metrics">
            <span
              v-for="stat in stats(entry)"
              :key="stat.kind"
              class="bl-stat"
              :class="`bl-stat-${stat.kind}`"
              :title="stat.title"
              :data-testid="`backend-lens-stat-${stat.kind}`"
            >
              <StatIcon :name="stat.kind" />
              {{ stat.text }}
            </span>
            <span
              v-if="entry.detailsState === 'loaded' && !queryCount(entry) && entry.details?.note"
              class="bl-muted"
            >timing only</span>
            <span
              v-else-if="entry.detailsState === 'loading'"
              class="bl-muted"
            >…</span>
            <span
              v-else-if="entry.detailsState === 'none'"
              class="bl-muted"
            >no debug data</span>
            <span
              v-else-if="entry.detailsState === 'error'"
              class="bl-status-error"
            >!</span>
            <span
              v-for="chip in chips(entry)"
              :key="chip.kind"
              class="bl-chip"
              :class="`bl-issue-${chip.kind}`"
              :data-testid="`backend-lens-chip-${chip.kind}`"
            >{{ chip.label }}</span>
          </span>
          <span
            v-if="showNavigation"
            class="bl-muted bl-nav"
          >#{{ entry.navigationId }}</span>
          <span
            v-if="hits"
            class="bl-search-hits"
            data-testid="backend-lens-search-hits"
          >{{ describeHits(hits) }}</span>
        </button>
      </li>
    </template>
    <li
      v-if="!rows.length && empty"
      class="bl-empty"
    >
      {{ empty }}
    </li>
  </ul>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { analyzeDetails } from '../core/analysis'
import { type ContentHits, describeHits } from '../core/search'
import type { RequestEntry } from '../core/types'
import { analysisOptions, databaseMs, formatAction, formatBytes, formatMs, methodClass, queryCount, statusClass } from './format'
import StatIcon, { type StatKind } from './StatIcon.vue'
import { useLensUiState } from './state'

const props = defineProps<{
  entries: readonly RequestEntry[]
  /** Search matches inside records, listed after `entries` under their own header. */
  contentMatches?: readonly { entry: RequestEntry, hits: ContentHits }[]
  selectedKey?: number
  showNavigation: boolean
  /** Shown when there are no rows. */
  empty?: string
}>()

const emit = defineEmits<{
  select: [key: number]
}>()

const { lens, actions } = useLensUiState()

const rows = computed<{ entry: RequestEntry, hits?: ContentHits }[]>(() => [
  ...props.entries.map(entry => ({ entry })),
  ...(props.contentMatches ?? []),
])

/** A header goes above the first request of each run of requests sharing an action. */
function startsActionGroup(index: number): boolean {
  const actionId = props.entries[index]!.actionId
  return actionId !== undefined && actionId !== props.entries[index - 1]?.actionId
}

function actionLabel(entry: RequestEntry): string {
  const action = actions.value.find(item => item.id === entry.actionId)
  return action ? formatAction(action) : 'action'
}

interface Stat {
  kind: StatKind
  text: string
  /** Spelled out: the pill shows an icon and a number only. */
  title: string
}

function counted(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

function stats(entry: RequestEntry): Stat[] {
  const result: Stat[] = [{ kind: 'duration', text: formatMs(entry.durationMs), title: 'Request duration' }]
  const details = entry.detailsState === 'loaded' ? entry.details : undefined
  // A timing-only record has no query list: an empty one there means "unknown", not zero.
  const queries = details && (details.queries.length || !details.note) ? details.queries.length : undefined
  const dbMs = databaseMs(entry, lens.options)
  if (queries !== undefined || dbMs !== undefined) {
    const text: string[] = []
    const title: string[] = []
    if (queries !== undefined) {
      text.push(String(queries))
      title.push(counted(queries, 'query', 'queries'))
    }
    if (dbMs !== undefined) {
      text.push(formatMs(dbMs))
      title.push(`${formatMs(dbMs)} in the database`)
    }
    result.push({ kind: 'queries', text: text.join(' · '), title: title.join(', ') })
  }
  if (details?.logs.length) {
    result.push({ kind: 'logs', text: String(details.logs.length), title: counted(details.logs.length, 'log entry', 'log entries') })
  }
  if (details?.cache.length) {
    result.push({ kind: 'cache', text: String(details.cache.length), title: counted(details.cache.length, 'cache event', 'cache events') })
  }
  if (details?.exceptions.length) {
    result.push({ kind: 'exceptions', text: String(details.exceptions.length), title: counted(details.exceptions.length, 'exception', 'exceptions') })
  }
  if (details?.memoryBytes) {
    result.push({ kind: 'memory', text: formatBytes(details.memoryBytes), title: 'Peak memory' })
  }
  return result
}

function chips(entry: RequestEntry): { kind: string, label: string }[] {
  if (!entry.details) {
    return []
  }
  const analysis = analyzeDetails(entry.details, analysisOptions(lens.options))
  return [
    analysis.nPlusOne && { kind: 'n-plus-one', label: 'N+1' },
    analysis.duplicates && { kind: 'duplicate', label: `${analysis.duplicates} dup` },
    analysis.slow && { kind: 'slow', label: 'slow' },
  ].filter((chip): chip is { kind: string, label: string } => Boolean(chip))
}
</script>
