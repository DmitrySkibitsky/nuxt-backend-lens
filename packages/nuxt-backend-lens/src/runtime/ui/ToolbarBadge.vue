<template>
  <button
    type="button"
    class="bl-badge"
    :class="{ 'bl-badge-problem': summary.errors > 0, 'bl-badge-dragging': dragging, 'bl-badge-compact': compact }"
    :aria-label="compact ? `Backend Lens: ${summary.requests} requests, ${issueCount} issues, ${summary.errors} failed` : undefined"
    data-testid="backend-lens-badge"
    title="Backend Lens: click to open, drag to move"
    @click="click"
    @pointerdown="start"
    @pointermove="move"
    @pointerup="end"
    @pointercancel="end"
    @lostpointercapture="end"
    @keydown="key"
  >
    <span
      v-if="compact"
      class="bl-badge-mark"
      :class="{ 'bl-badge-warn': issueCount > 0, 'bl-badge-alert': summary.errors > 0 }"
      data-testid="backend-lens-badge-mark"
    >{{ issueCount + summary.errors || '' }}</span>
    <span class="bl-badge-full">
      <span class="bl-badge-title">Backend</span>
      <span data-testid="backend-lens-badge-requests">{{ summary.requests }} req</span>
      <span data-testid="backend-lens-badge-queries">{{ summary.queries }} q</span>
      <span>{{ formatMs(summary.databaseMs) }} DB</span>
      <span
        v-if="issueCount > 0"
        class="bl-badge-warn"
        data-testid="backend-lens-badge-issues"
      >{{ issueCount }} ⚠</span>
      <span
        v-if="summary.errors > 0"
        class="bl-badge-alert"
      >{{ summary.errors }} ✕</span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { NavigationSummary } from '../core/analysis'
import { type BadgeRect, DRAG_THRESHOLD } from './badge'
import { formatMs } from './format'
import { KEYBOARD_STEP } from './layout'

defineProps<{
  summary: NavigationSummary
  issueCount: number
  /** Show only a mark until hovered or focused. */
  compact: boolean
}>()

const emit = defineEmits<{
  open: []
  /** Follows the pointer, anywhere on the page. */
  drag: [rect: BadgeRect]
  drop: [rect: BadgeRect]
}>()

const dragging = ref(false)
let press: { x: number, y: number, rect: BadgeRect } | undefined
let last: BadgeRect | undefined
/** The browser fires a click after a drag too: the press was captured by the badge. */
let moved = false

function measure(element: EventTarget | null): BadgeRect {
  const { left, top, width, height } = (element as HTMLElement).getBoundingClientRect()
  return { left, top, width, height }
}

function start(event: PointerEvent) {
  if (event.button !== 0) {
    return
  }
  moved = false
  press = { x: event.clientX, y: event.clientY, rect: measure(event.currentTarget) }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function move(event: PointerEvent) {
  if (!press) {
    return
  }
  const dx = event.clientX - press.x
  const dy = event.clientY - press.y
  if (!dragging.value && Math.hypot(dx, dy) < DRAG_THRESHOLD) {
    return
  }
  dragging.value = true
  moved = true
  last = { ...press.rect, left: press.rect.left + dx, top: press.rect.top + dy }
  emit('drag', last)
}

function end() {
  press = undefined
  if (dragging.value && last) {
    dragging.value = false
    emit('drop', last)
  }
}

function click(event: MouseEvent) {
  // `detail` is 0 for a click made from the keyboard.
  if (moved && event.detail > 0) {
    return
  }
  emit('open')
}

const KEY_STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-KEYBOARD_STEP, 0],
  ArrowRight: [KEYBOARD_STEP, 0],
  ArrowUp: [0, -KEYBOARD_STEP],
  ArrowDown: [0, KEYBOARD_STEP],
}

function key(event: KeyboardEvent) {
  const step = KEY_STEPS[event.key]
  if (!step) {
    return
  }
  event.preventDefault()
  const rect = measure(event.currentTarget)
  emit('drop', { ...rect, left: rect.left + step[0], top: rect.top + step[1] })
}
</script>
