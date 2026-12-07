// Where the toolbar badge sits and how much it shows, per browser (localStorage, shared with the DevTools tab, which is
// same-origin and shows the same settings screen).

import { type Ref, ref } from 'vue'
import { TOOLBAR_POSITIONS, type ToolbarPosition } from '../core/options'
import { browserStorage } from './editor'

export const BADGE_SETTINGS_KEY = 'backend-lens:badge'

/** Gap between the badge and the viewport edge it sticks to; matches `.bl-pos-*`. */
export const BADGE_MARGIN = 12

/** Pointer travel that turns a click into a drag. */
export const DRAG_THRESHOLD = 4

/**
 * Anchored to the nearest corner, so the badge grows into the page when its numbers change and
 * keeps its distance when the window is resized.
 */
export interface BadgePlacement {
  corner: ToolbarPosition
  /** Distance in px from the corner's vertical edge. */
  x: number
  /** Distance in px from the corner's horizontal edge. */
  y: number
}

export interface BadgeSettings {
  /** Unset until the badge is moved: `toolbar.position` applies. */
  placement?: BadgePlacement
  /** Only a small mark until hovered or focused. */
  compact: boolean
}

export interface BadgeRect {
  left: number
  top: number
  width: number
  height: number
}

/** Sticks a dropped badge to the nearest viewport edge, at the place along it where it was dropped. */
export function snapBadge(rect: BadgeRect, viewport: { width: number, height: number }): BadgePlacement {
  const right = viewport.width - rect.left - rect.width
  const bottom = viewport.height - rect.top - rect.height
  const x = Math.max(BADGE_MARGIN, Math.round(Math.min(rect.left, right)))
  const y = Math.max(BADGE_MARGIN, Math.round(Math.min(rect.top, bottom)))
  const corner: ToolbarPosition = `${rect.top < bottom ? 'top' : 'bottom'}-${rect.left < right ? 'left' : 'right'}`
  return x < y ? { corner, x: BADGE_MARGIN, y } : { corner, x, y: BADGE_MARGIN }
}

/**
 * For `.bl-badge-dock`, which gives up the horizontal distance when the badge would not fit: its
 * width depends on its numbers, so no fixed limit works on a phone. Its height is small: half the
 * viewport is limit enough.
 */
export function placementStyle({ corner, x, y }: BadgePlacement): Record<string, string> {
  return {
    '--bl-badge-x': `${x}px`,
    [corner.startsWith('bottom') ? 'bottom' : 'top']: `min(${y}px, 50vh)`,
  }
}

const isDistance = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0

function parsePlacement(value: unknown): BadgePlacement | undefined {
  const { corner, x, y } = (value ?? {}) as Partial<BadgePlacement>
  return corner && TOOLBAR_POSITIONS.includes(corner) && isDistance(x) && isDistance(y) ? { corner, x, y } : undefined
}

export function loadBadgeSettings(storage: Storage | undefined): BadgeSettings {
  try {
    const stored = JSON.parse(storage?.getItem(BADGE_SETTINGS_KEY) ?? 'null') as Partial<BadgeSettings> | null
    return { placement: parsePlacement(stored?.placement), compact: stored?.compact === true }
  }
  catch {
    // Blocked storage or a corrupt value: the defaults apply.
    return { compact: false }
  }
}

export function saveBadgeSettings(settings: BadgeSettings, storage: Storage | undefined): void {
  try {
    storage?.setItem(BADGE_SETTINGS_KEY, JSON.stringify(settings))
  }
  catch {
    // Blocked storage or quota: the settings last until the page reloads.
  }
}

/** Reactive settings that follow changes made in another window; like `useEditorSettings`. */
export function useBadgeSettings(storage: Storage | undefined = browserStorage(), target: Pick<Window, 'addEventListener' | 'removeEventListener'> | undefined = globalThis.window): [Ref<BadgeSettings>, (patch: Partial<BadgeSettings>) => void, () => void] {
  const settings = ref(loadBadgeSettings(storage))
  const onStorage = (event: StorageEvent) => {
    if (event.key === BADGE_SETTINGS_KEY) {
      settings.value = loadBadgeSettings(storage)
    }
  }
  target?.addEventListener('storage', onStorage)
  const update = (patch: Partial<BadgeSettings>) => {
    settings.value = { ...settings.value, ...patch }
    saveBadgeSettings(settings.value, storage)
  }
  return [settings, update, () => target?.removeEventListener('storage', onStorage)]
}
