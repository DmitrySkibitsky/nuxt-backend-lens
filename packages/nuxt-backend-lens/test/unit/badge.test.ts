import { describe, expect, it } from 'vitest'
import { BADGE_SETTINGS_KEY, loadBadgeSettings, placementStyle, snapBadge, useBadgeSettings } from '../../src/runtime/ui/badge'

const viewport = { width: 1000, height: 800 }
const size = { width: 200, height: 30 }

function storageWith(value?: string): Storage {
  let stored = value ?? null
  return {
    getItem: () => stored,
    setItem: (_key: string, next: string) => {
      stored = next
    },
  } as unknown as Storage
}

describe('snapBadge', () => {
  it('sticks to the nearest edge and keeps the place along it', () => {
    expect(snapBadge({ ...size, left: 300, top: 740 }, viewport)).toEqual({ corner: 'bottom-left', x: 300, y: 12 })
    expect(snapBadge({ ...size, left: 500, top: 20 }, viewport)).toEqual({ corner: 'top-right', x: 300, y: 12 })
    expect(snapBadge({ ...size, left: 780, top: 450 }, viewport)).toEqual({ corner: 'bottom-right', x: 12, y: 320 })
    expect(snapBadge({ ...size, left: 5, top: 200 }, viewport)).toEqual({ corner: 'top-left', x: 12, y: 200 })
  })

  it('brings a badge dropped outside the viewport back', () => {
    expect(snapBadge({ ...size, left: 950, top: 900 }, viewport)).toEqual({ corner: 'bottom-right', x: 12, y: 12 })
  })
})

describe('placementStyle', () => {
  it('sets the distances from the corner', () => {
    expect(placementStyle({ corner: 'bottom-right', x: 300, y: 12 })).toEqual({ '--bl-badge-x': '300px', 'bottom': 'min(12px, 50vh)' })
    expect(placementStyle({ corner: 'top-left', x: 12, y: 90 })).toEqual({ '--bl-badge-x': '12px', 'top': 'min(90px, 50vh)' })
  })
})

describe('badge settings', () => {
  it('keeps the size and the placement independently', () => {
    const storage = storageWith('{"compact":"yes"}')
    const [settings, update, stop] = useBadgeSettings(storage, undefined)
    expect(settings.value.compact).toBe(false)
    update({ compact: true })
    update({ placement: { corner: 'top-left', x: 12, y: 40 } })
    update({ placement: undefined })
    expect(loadBadgeSettings(storage)).toEqual({ compact: true, placement: undefined })
    stop()
  })

  it('ignores missing, corrupt and invalid values', () => {
    expect(loadBadgeSettings(undefined).placement).toBeUndefined()
    expect(loadBadgeSettings(storageWith('{not json')).placement).toBeUndefined()
    expect(loadBadgeSettings(storageWith('{"placement":{"corner":"middle","x":1,"y":1}}')).placement).toBeUndefined()
    expect(loadBadgeSettings(storageWith('{"placement":{"corner":"top-left","x":-1,"y":1}}')).placement).toBeUndefined()
  })

  it('persists a placement, resets it and follows another window', () => {
    const storage = storageWith()
    const target = new EventTarget() as unknown as Window
    const [settings, update, stop] = useBadgeSettings(storage, target)
    const [other, , stopOther] = useBadgeSettings(storage, target)
    const placement = { corner: 'top-left', x: 12, y: 40 } as const

    update({ placement })
    expect(loadBadgeSettings(storage).placement).toEqual(placement)
    target.dispatchEvent(Object.assign(new Event('storage'), { key: BADGE_SETTINGS_KEY }))
    expect(other.value.placement).toEqual(placement)

    update({ placement: undefined })
    expect(settings.value.placement).toBeUndefined()
    expect(loadBadgeSettings(storage).placement).toBeUndefined()
    stop()
    stopOther()
  })
})
