<template>
  <div
    class="bl-root"
    :class="embedded ? 'bl-embedded' : [`bl-pos-${placement.corner}`, { 'bl-badge-dock': !open && !dragged }]"
    :style="badgeStyle"
    :data-theme="colorMode"
    data-testid="backend-lens-root"
  >
    <ToolbarBadge
      v-if="!embedded && !open"
      :summary="summary"
      :issue-count="issueCount"
      :compact="badgeSettings.compact"
      @open="open = true"
      @drag="rect => dragged = rect"
      @drop="drop"
    />
    <div
      v-if="!embedded && !open"
      ref="viewport"
      class="bl-viewport"
    />

    <section
      v-else
      ref="panel"
      class="bl-panel"
      :style="panelStyle"
      data-testid="backend-lens-panel"
      aria-label="Backend Lens"
    >
      <template v-if="!embedded">
        <ResizeHandle
          :edge="edges.x"
          label="Panel width"
          :min="LAYOUT_LIMITS.minWidth"
          :size="() => panel?.offsetWidth ?? layout.width"
          :max="() => viewportSize('width')"
          data-testid="backend-lens-resize-width"
          @resize="value => set('width', value)"
          @end="persist"
          @reset="reset('width')"
        />
        <ResizeHandle
          :edge="edges.y"
          label="Panel height"
          :min="LAYOUT_LIMITS.minHeight"
          :size="() => panel?.offsetHeight ?? layout.height"
          :max="() => viewportSize('height')"
          data-testid="backend-lens-resize-height"
          @resize="value => set('height', value)"
          @end="persist"
          @reset="reset('height')"
        />
      </template>
      <header class="bl-panel-header">
        <!-- The DevTools tab already carries the title. -->
        <strong v-if="!embedded">Backend Lens</strong>
        <span class="bl-muted">{{ scopeLabel }}</span>
        <span class="bl-spacer" />
        <template v-if="!settingsOpen">
          <label class="bl-toggle">
            <input
              v-model="showAll"
              type="checkbox"
            >
            all navigations
          </label>
          <button
            type="button"
            class="bl-button"
            @click="clear"
          >
            Clear
          </button>
        </template>
        <button
          type="button"
          class="bl-button"
          :aria-pressed="settingsOpen"
          data-testid="backend-lens-settings-toggle"
          @click="settingsOpen = !settingsOpen"
        >
          {{ settingsOpen ? 'Done' : 'Settings' }}
        </button>
        <button
          v-if="!embedded"
          type="button"
          class="bl-button"
          aria-label="Close"
          @click="open = false"
        >
          ✕
        </button>
      </header>
      <div
        v-if="settingsOpen"
        class="bl-settings-body"
      >
        <SettingsView />
      </div>
      <div
        v-if="!settingsOpen"
        class="bl-summary"
        data-testid="backend-lens-summary"
      >
        <StatPill
          kind="requests"
          :text="String(summary.requests)"
          :title="counted(summary.requests, 'request', 'requests')"
        />
        <StatPill
          kind="queries"
          v-bind="queriesStat(summary.queries, summary.databaseMs)"
        />
        <span
          v-if="summary.nPlusOne"
          class="bl-chip bl-issue-n-plus-one"
        >{{ summary.nPlusOne }} N+1</span>
        <span
          v-if="summary.duplicates"
          class="bl-chip bl-issue-duplicate"
        >{{ summary.duplicates }} duplicate</span>
        <span
          v-if="summary.slow"
          class="bl-chip bl-issue-slow"
        >{{ summary.slow }} slow</span>
        <span
          v-if="summary.errors"
          class="bl-chip bl-status-error"
        >{{ summary.errors }} failed</span>
        <button
          v-for="repeated in summary.repeatedRequests"
          :key="repeatedKey(repeated)"
          type="button"
          class="bl-chip bl-issue-repeated bl-repeated"
          :class="{ 'bl-expanded': expandedRepeated.has(repeatedKey(repeated)) }"
          :aria-expanded="expandedRepeated.has(repeatedKey(repeated))"
          data-testid="backend-lens-repeated"
          :title="`${repeated.method} ${repeated.path} was requested ${repeated.count} times`"
          @click="toggleRepeated(repeatedKey(repeated))"
        >
          {{ repeated.count }}× {{ repeated.method }} {{ repeated.path }}
        </button>
        <span
          v-if="summary.loaded < summary.requests"
          class="bl-muted"
        >({{ summary.requests - summary.loaded }} not loaded)</span>
      </div>
      <div
        v-if="!settingsOpen"
        class="bl-search"
        role="search"
      >
        <input
          v-model="search"
          type="text"
          class="bl-input"
          placeholder="Search requests, then SQL, logs, cache keys, exceptions inside them"
          aria-label="Search requests"
          data-testid="backend-lens-search"
          @keydown.esc="search = ''"
        >
        <button
          v-if="search"
          type="button"
          class="bl-search-clear"
          aria-label="Clear search"
          title="Clear search"
          data-testid="backend-lens-search-clear"
          @click="search = ''"
        >
          ✕
        </button>
      </div>
      <div
        v-if="!settingsOpen"
        ref="body"
        class="bl-panel-body"
        :style="bodyStyle"
      >
        <RequestList
          :entries="found.requests"
          :content-matches="found.content"
          :selected-key="selectedKey"
          :show-navigation="showAll"
          :empty="search.trim() && visible.length ? 'No matches.' : undefined"
          @select="select"
        />
        <ResizeHandle
          edge="right"
          class="bl-splitter"
          label="Request list width"
          :min="LAYOUT_LIMITS.minListWidth"
          :size="listWidth"
          :max="() => (body?.clientWidth ?? 0) - LAYOUT_LIMITS.minDetailsWidth"
          data-testid="backend-lens-splitter"
          @resize="value => set('listWidth', value)"
          @end="persist"
          @reset="reset('listWidth')"
        />
        <RequestDetails
          v-if="selected"
          :entry="selected"
          @reload="lens.load(selected.key)"
        />
        <p
          v-else
          class="bl-empty"
        >
          {{ visible.length ? 'Select a request.' : 'No backend requests in this navigation yet.' }}
        </p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, useTemplateRef } from 'vue'
import { summarizeNavigation } from '../core/analysis'
import { searchEntries } from '../core/search'
import { BADGE_MARGIN, type BadgeRect, placementStyle, snapBadge } from './badge'
import { analysisOptions, counted, queriesStat } from './format'
import { LAYOUT_LIMITS, resizableEdges, usePanelLayout } from './layout'
import RequestDetails from './RequestDetails.vue'
import RequestList from './RequestList.vue'
import ResizeHandle from './ResizeHandle.vue'
import SettingsView from './SettingsView.vue'
import StatPill from './StatPill.vue'
import { useLensUiState } from './state'
import ToolbarBadge from './ToolbarBadge.vue'

const props = withDefaults(defineProps<{
  /** Full-size panel without badge or close button (Nuxt DevTools tab). */
  embedded?: boolean
}>(), { embedded: false })

const { lens, entries, navigations, currentNavigationId, colorMode, badgeSettings, updateBadgeSettings } = useLensUiState()

const open = ref(props.embedded || lens.options.toolbar.open)

const panel = useTemplateRef<HTMLElement>('panel')
const body = useTemplateRef<HTMLElement>('body')
const { layout, set, reset, persist } = usePanelLayout(props.embedded ? 'embedded' : 'toolbar')

const placement = computed(() => badgeSettings.value.placement
  ?? { corner: lens.options.toolbar.position, x: BADGE_MARGIN, y: BADGE_MARGIN })
const edges = computed(() => resizableEdges(placement.value.corner))
const dragged = ref<BadgeRect>()
const viewport = useTemplateRef<HTMLElement>('viewport')

// Only the badge sits along an edge: the panel is too large for that and opens in the nearest corner.
const badgeStyle = computed(() => {
  if (props.embedded || open.value) {
    return undefined
  }
  return dragged.value
    ? { left: `${dragged.value.left}px`, top: `${dragged.value.top}px`, right: 'auto', bottom: 'auto' }
    : placementStyle(placement.value)
})

function drop(rect: BadgeRect) {
  dragged.value = undefined
  if (viewport.value) {
    updateBadgeSettings({ placement: snapBadge(rect, viewport.value.getBoundingClientRect()) })
  }
}

/** Room the toolbar panel leaves around itself; matches the 12px offset of `.bl-pos-*`. */
const VIEWPORT_MARGIN = 24
const viewportSize = (axis: 'width' | 'height') =>
  (axis === 'width' ? window.innerWidth : window.innerHeight) - VIEWPORT_MARGIN

// The stored size is a wish; CSS keeps it inside the viewport, also after the window shrinks.
const panelStyle = computed(() => (props.embedded
  ? undefined
  : {
      width: `min(${layout.value.width}px, calc(100vw - ${VIEWPORT_MARGIN}px))`,
      height: `min(${layout.value.height}px, calc(100vh - ${VIEWPORT_MARGIN}px))`,
    }))

// The list keeps its stored width while the details pane keeps its minimum; the splitter follows.
const bodyStyle = computed(() => ({
  '--bl-list-column': `clamp(${LAYOUT_LIMITS.minListWidth}px, ${layout.value.listWidth}px, `
    + `calc(100% - ${LAYOUT_LIMITS.minDetailsWidth}px))`,
}))

const listWidth = () => body.value?.querySelector<HTMLElement>('.bl-list')?.offsetWidth ?? layout.value.listWidth
const showAll = ref(false)
const settingsOpen = ref(false)
const selectedKey = ref<number>()

const visible = computed(() => (showAll.value
  ? entries.value
  : entries.value.filter(entry => entry.navigationId === currentNavigationId.value)))

const search = ref('')
const found = computed(() => searchEntries(visible.value, search.value))

const selected = computed(() => entries.value.find(entry => entry.key === selectedKey.value))

const summary = computed(() => summarizeNavigation(visible.value, analysisOptions(lens.options)))

/** Repeated-request chips the user expanded, by method and path; collapsed ones are truncated. */
const expandedRepeated = reactive(new Set<string>())

function repeatedKey(repeated: { method: string, path: string }): string {
  return `${repeated.method} ${repeated.path}`
}

function toggleRepeated(key: string): void {
  if (!expandedRepeated.delete(key)) {
    expandedRepeated.add(key)
  }
}

const issueCount = computed(() => summary.value.nPlusOne + summary.value.duplicates + summary.value.slow
  + summary.value.repeatedRequests.length)

const scopeLabel = computed(() => {
  if (showAll.value) {
    return 'all navigations'
  }
  const route = navigations.value.find(item => item.id === currentNavigationId.value)?.route
  return route ? `on ${route}` : ''
})

function select(key: number) {
  selectedKey.value = key
  const entry = entries.value.find(item => item.key === key)
  if (entry && (entry.detailsState === 'idle' || entry.detailsState === 'error')) {
    void lens.load(key)
  }
}

function clear() {
  selectedKey.value = undefined
  lens.clear()
}
</script>
