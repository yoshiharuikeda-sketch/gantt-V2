import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_BAR_PREFERENCES, readBarPreferences, resolveBarAppearance, barSurface, groupBarSurface, barLineColor, setGroupVisibility, barLabelLayout, barLabelColor, milestoneLabelLayout, lineBarSpan, wavyLinePath, groupBarVerticalLayout } from '../src/lib/utils/barAppearance.ts'

const task = { id: 'task', status: 'completed' }
test('individual color and style independently inherit project defaults and reset', () => {
  const preferences = readBarPreferences({ defaults: { color: '#123456', style: 'rounded' }, tasks: { task: { style: 'striped' } } })
  assert.deepEqual(resolveBarAppearance(preferences, task), { color: '#123456', style: 'striped' })
  preferences.tasks.task = { color: null }
  assert.deepEqual(resolveBarAppearance(preferences, task), { color: '#6366f1', style: 'rounded' })
  delete preferences.tasks.task
  assert.deepEqual(resolveBarAppearance(preferences, task), preferences.defaults)
})
test('standard colors are independent of status for tasks, phases and milestones', () => {
  for (const status of ['not_started', 'in_progress', 'completed', 'blocked', 'unknown']) {
    const current = { ...task, status }
    assert.equal(resolveBarAppearance(DEFAULT_BAR_PREFERENCES, current).color, '#6366f1')
    assert.equal(resolveBarAppearance(DEFAULT_BAR_PREFERENCES, current, 'phase').color, '#4338ca')
    assert.equal(resolveBarAppearance(DEFAULT_BAR_PREFERENCES, current, 'milestone').color, '#f59e0b')
    const preferences = readBarPreferences({ defaults: { color: '#abcdef' } })
    for (const kind of ['task', 'phase', 'milestone'] as const) assert.equal(resolveBarAppearance(preferences, current, kind).color, '#abcdef')
  }
})
test('saved automatic colors use the fixed standard colors without changing explicit overrides', () => {
  const preferences = readBarPreferences({ defaults: { color: null }, tasks: { task: { color: null }, other: { color: '#ff0000' } } })
  for (const status of ['not_started', 'in_progress', 'completed', 'blocked']) {
    assert.equal(resolveBarAppearance(preferences, { id: 'task', status }).color, '#6366f1')
    assert.equal(resolveBarAppearance(preferences, { id: 'other', status }).color, '#ff0000')
  }
})
test('persisted preferences reject invalid colors and styles and survive JSON round trips', () => {
  const preferences = readBarPreferences({ defaults: { color: 'red', style: '__proto__' }, tasks: { task: { color: '#ff0000', style: 'invalid' } } })
  assert.deepEqual(preferences.defaults, DEFAULT_BAR_PREFERENCES.defaults)
  assert.deepEqual(preferences.tasks.task, { color: '#ff0000' })
  assert.deepEqual(readBarPreferences(JSON.parse(JSON.stringify(preferences))), preferences)
  for (const value of [null, [], 'bad', 42]) assert.deepEqual(readBarPreferences(value), DEFAULT_BAR_PREFERENCES)
  assert.equal(barSurface('#123456', 'standard').borderRadius, 4)
  assert.equal(barSurface('#123456', 'standard').backgroundColor, '#12345633')
  assert.ok(barSurface('#123456', 'striped').backgroundImage)
})

test('group defaults and individual visibility are independent of ordinary tasks', () => {
  const preferences = readBarPreferences({ defaults: { color: '#123456', style: 'rounded' },
    groupDefaults: { color: '#ff0000', style: 'striped', hidden: true }, tasks: { task: { hidden: false, style: 'line' } } })
  assert.deepEqual(resolveBarAppearance(preferences, task, 'phase'), { color: '#ff0000', style: 'line', hidden: false })
  assert.equal(resolveBarAppearance(preferences, { id: 'other', status: 'completed' }, 'phase').hidden, true)
  assert.deepEqual(resolveBarAppearance(preferences, { id: 'ordinary', status: 'completed' }), { color: '#123456', style: 'rounded' })
  delete preferences.tasks.task
  assert.equal(resolveBarAppearance(preferences, task, 'phase').hidden, true)
  assert.deepEqual(readBarPreferences(JSON.parse(JSON.stringify(preferences))), preferences)
})

test('legacy preferences preserve group colors and new group colors do not follow task edits', () => {
  const preferences = readBarPreferences({ defaults: { color: '#123456', style: 'rounded' }, tasks: {} })
  assert.deepEqual(resolveBarAppearance(preferences, task, 'phase'), { color: '#123456', style: 'standard' })
  preferences.defaults.color = '#ffffff'
  assert.equal(resolveBarAppearance(preferences, task, 'phase').color, '#123456')
  const invalid = readBarPreferences({ groupDefaults: { color: 'red', style: 'bad', hidden: 'true' }, tasks: { task: { hidden: 'false' } } })
  assert.deepEqual(invalid.groupDefaults, DEFAULT_BAR_PREFERENCES.groupDefaults)
  assert.equal(resolveBarAppearance(invalid, task, 'phase').hidden, undefined)
})


test('bulk visibility overrides previous individual show/hide without losing colors or styles', () => {
  const original = readBarPreferences({ groupDefaults: { hidden: true, color: '#123456' }, tasks: {
    group: { hidden: false, color: '#ff0000', style: 'striped' },
    other: { hidden: true }, ordinary: { color: '#ffffff' }, unrelated: { hidden: false },
  } })
  const hidden = setGroupVisibility(original, ['group', 'other'], true)
  assert.equal(resolveBarAppearance(hidden, { id: 'group', status: 'completed' }, 'phase').hidden, true)
  assert.deepEqual(hidden.tasks.group, { color: '#ff0000', style: 'striped' })
  assert.equal(hidden.tasks.other, undefined)
  assert.deepEqual(hidden.tasks.ordinary, original.tasks.ordinary)
  assert.deepEqual(hidden.tasks.unrelated, original.tasks.unrelated)
  assert.equal(original.tasks.group.hidden, false)
  const shown = setGroupVisibility(hidden, ['group', 'other'], false)
  assert.equal(resolveBarAppearance(shown, { id: 'group', status: 'completed' }, 'phase').hidden, false)
  shown.tasks.group.hidden = false
  const hiddenAgain = setGroupVisibility(shown, ['group', 'other'], true)
  assert.equal(resolveBarAppearance(readBarPreferences(JSON.parse(JSON.stringify(hiddenAgain))), { id: 'group', status: 'completed' }, 'phase').hidden, true)
})


test('line appearance persists for tasks and groups with individual overrides', () => {
  const preferences = readBarPreferences(JSON.parse(JSON.stringify({
    defaults: { color: '#123456', style: 'line' }, groupDefaults: { style: 'line' },
    tasks: { task: { style: 'rounded' } },
  })))
  assert.equal(resolveBarAppearance(preferences, { id: 'normal', status: 'completed' }).style, 'line')
  assert.equal(resolveBarAppearance(preferences, { id: 'group', status: 'completed' }, 'phase').style, 'line')
  assert.equal(resolveBarAppearance(preferences, task).style, 'rounded')
})


test('label color and alignment inherit independently from bar color and survive storage', () => {
  const preferences = readBarPreferences({ defaults: { color: '#ff0000', labelColor: '#0000ff', labelAlign: 'center' },
    groupDefaults: { labelColor: '#00ff00', labelAlign: 'right' }, tasks: { task: { color: '#ffffff' }, milestone: { labelAlign: 'right' } } })
  const restored = readBarPreferences(JSON.parse(JSON.stringify(preferences)))
  assert.equal(resolveBarAppearance(restored, task).color, '#ffffff')
  assert.equal(resolveBarAppearance(restored, task).labelColor, '#0000ff')
  assert.equal(resolveBarAppearance(restored, task).labelAlign, 'center')
  assert.equal(resolveBarAppearance(restored, { id: 'milestone', status: 'completed' }, 'milestone').labelAlign, 'right')
  assert.equal(resolveBarAppearance(restored, { id: 'group', status: 'completed' }, 'phase').labelColor, '#00ff00')
  preferences.tasks.task.labelColor = null
  assert.equal(resolveBarAppearance(preferences, task).labelColor, null)
  delete preferences.tasks.task.labelColor
  assert.equal(resolveBarAppearance(preferences, task).labelColor, '#0000ff')
})

test('invalid persisted label settings fall back without altering valid bar settings', () => {
  const preferences = readBarPreferences({ defaults: { color: '#123456', labelColor: 'red', labelAlign: '__proto__' },
    tasks: { task: { labelColor: '#123', labelAlign: 'bottom' } } })
  assert.equal(resolveBarAppearance(preferences, task).color, '#123456')
  assert.equal(resolveBarAppearance(preferences, task).labelAlign, undefined)
  assert.equal(resolveBarAppearance(preferences, task).labelColor, undefined)
  assert.ok(barLabelColor({}).includes('--workspace-ink'))
  assert.equal(barLabelColor({ labelColor: '#ff0000' }), '#ff0000')
})

test('labels align to bar edges or centers, including narrow line anchors', () => {
  assert.deepEqual(barLabelLayout(200, 'left'), { width: 200, left: 0, textAlign: 'left' })
  assert.deepEqual(barLabelLayout(24, 'center', 160), { width: 160, left: -68, textAlign: 'center' })
  assert.deepEqual(barLabelLayout(24, 'right', 160), { width: 160, left: -136, textAlign: 'right' })
  assert.equal(barLabelLayout(24, 'right', 160, 10).left, -10)
})

test('long bar labels follow the visible portion for left, center and right alignments', () => {
  for (const alignment of ['left', 'center', 'right'] as const) {
    const layout = barLabelLayout(4000, alignment, 0, 100, { left: 1600, right: 2400 })
    assert.deepEqual(layout, { width: 800, left: 1500, textAlign: alignment })
    const scrolled = barLabelLayout(4000, alignment, 0, 100, { left: 2400, right: 3200 })
    assert.equal(scrolled.left, 2300)
    assert.equal(scrolled.width, 800)
  }
})

test('visible labels stay attached to their task and preserve minimum widths within the viewport', () => {
  const viewport = { left: 200, right: 800 }
  assert.deepEqual(barLabelLayout(1000, 'left', 0, 600, viewport), { width: 200, left: 0, textAlign: 'left' })
  assert.deepEqual(barLabelLayout(300, 'right', 0, 100, viewport), { width: 200, left: 100, textAlign: 'right' })
  assert.deepEqual(barLabelLayout(20, 'center', 120, 780, viewport), { width: 120, left: -100, textAlign: 'center' })
  assert.equal(barLabelLayout(100, 'left', 0, 0, viewport).width, 0)
  assert.equal(barLabelLayout(100, 'left', 0, 900, viewport).width, 0)
  assert.deepEqual(barLabelLayout(200, 'center', 0, 300, viewport), { width: 200, left: 0, textAlign: 'center' })
})


test('milestone left/right names sit beside the diamond and center names align above it', () => {
  const left = milestoneLabelLayout(200, 10, 'left')
  assert.equal(left.left + left.width, 186)
  assert.equal(left.textAlign, 'right')
  const right = milestoneLabelLayout(200, 10, 'right')
  assert.equal(right.left, 214)
  assert.equal(right.textAlign, 'left')
  const center = milestoneLabelLayout(200, 10, 'center')
  assert.equal(center.left + center.width / 2, 200)
  const edge = milestoneLabelLayout(20, 10, 'left')
  assert.equal(edge.left, 0)
  assert.equal(edge.width, 6)
})


test('removed square and outline preferences fall back to standard without losing other settings', () => {
  for (const style of ['square', 'outline']) {
    const preferences = readBarPreferences({ defaults: { style, color: '#123456' }, groupDefaults: { style }, tasks: { task: { style, labelAlign: 'right' } } })
    assert.equal(preferences.defaults.style, 'standard')
    assert.equal(preferences.defaults.color, '#123456')
    assert.equal(preferences.groupDefaults?.style, 'standard')
    assert.deepEqual(preferences.tasks.task, { style: 'standard', labelAlign: 'right' })
  }
})


test('unspecified label positions center ordinary bars and milestones while retaining explicit positions', () => {
  assert.equal(barLabelLayout(200).textAlign, 'center')
  assert.deepEqual(milestoneLabelLayout(100, 6), milestoneLabelLayout(100, 6, 'center'))
  const preferences = readBarPreferences({ defaults: { labelAlign: 'left' }, groupDefaults: { labelAlign: 'right' }, tasks: { task: { labelAlign: 'right' } } })
  assert.equal(resolveBarAppearance(preferences, task).labelAlign, 'right')
  assert.equal(resolveBarAppearance(preferences, { id: 'other', status: 'completed' }).labelAlign, 'left')
  assert.equal(resolveBarAppearance(preferences, { id: 'group', status: 'completed' }, 'phase').labelAlign, 'right')
  const legacy = readBarPreferences({ defaults: { color: '#ff0000' }, tasks: {} })
  assert.equal(barLabelLayout(200, resolveBarAppearance(legacy, task).labelAlign).textAlign, 'center')
})


test('explicit black line colors are preserved instead of being replaced for dark themes', () => {
  assert.equal(barLineColor('#000000'), '#000000')
  assert.equal(barLineColor('#ffffff'), '#ffffff')
  assert.equal(barLineColor('#123456'), '#123456')
  const surface = barSurface('#000000', 'line')
  assert.ok(surface.backgroundImage?.includes('#000000'))
  assert.ok(surface.backgroundImage?.includes('calc(100% - 3px)'))
  assert.ok(!surface.backgroundImage?.includes('light-dark'))
  const preferences = readBarPreferences({ defaults: { color: '#000000', style: 'line' } })
  for (const kind of ['task', 'phase'] as const) {
    const appearance = resolveBarAppearance(preferences, task, kind)
    assert.equal(barLineColor(appearance.color), '#000000')
  }
})

test('elapsedTime preferences survive JSON round trips and reject invalid values', () => {
  const valid = readBarPreferences({ elapsedTime: { enabled: true, unit: 'week', startDate: '2026-05-01' } })
  assert.deepEqual(valid.elapsedTime, { enabled: true, unit: 'week', startDate: '2026-05-01' })
  assert.deepEqual(readBarPreferences(JSON.parse(JSON.stringify(valid))), valid)
  const invalid = readBarPreferences({ elapsedTime: { enabled: 'true', unit: 'decade', startDate: '2026-02-30' } })
  assert.deepEqual(invalid.elapsedTime, { enabled: false, unit: 'day', startDate: null })
})

test('line patterns and end caps persist, inherit, reject invalid values, and compute geometry safely', () => {
  const preferences = readBarPreferences({
    defaults: { style: 'line', linePattern: 'wavy', lineEndCap: 'arrow' },
    groupDefaults: { style: 'line', linePattern: 'double', lineEndCap: 'bar' },
    tasks: {
      task: { linePattern: 'dashed', lineEndCap: 'dot' },
      bad: { linePattern: 'zigzag', lineEndCap: 'star' },
    },
  })
  const restored = readBarPreferences(JSON.parse(JSON.stringify(preferences)))
  assert.equal(resolveBarAppearance(restored, task).linePattern, 'dashed')
  assert.equal(resolveBarAppearance(restored, task).lineEndCap, 'dot')
  assert.equal(resolveBarAppearance(restored, { id: 'other', status: 'in_progress' }).linePattern, 'wavy')
  assert.equal(resolveBarAppearance(restored, { id: 'other', status: 'in_progress' }).lineEndCap, 'arrow')
  assert.equal(resolveBarAppearance(restored, { id: 'group', status: 'in_progress' }, 'phase').linePattern, 'solid')
  assert.equal(resolveBarAppearance(restored, { id: 'group', status: 'in_progress' }, 'phase').lineEndCap, 'bar')
  assert.equal(restored.tasks.bad.linePattern, undefined)
  assert.equal(restored.tasks.bad.lineEndCap, undefined)

  for (const cap of ['none', 'arrow', 'dot', 'bar'] as const) {
    const narrow = lineBarSpan(6, cap)
    assert.ok(narrow.x1 >= 0 && narrow.x2 >= narrow.x1 && narrow.x2 <= 6)
    const wide = lineBarSpan(120, cap)
    assert.ok(wide.x2 > wide.x1)
  }
  const wave = wavyLinePath(5, 45, 5)
  assert.ok(wave.startsWith('M 5 5'))
  assert.ok(wave.includes(' Q '))
  assert.equal(wavyLinePath(10, 10, 5), '')
})

test('bar patterns persist and inherit without changing progress or line appearance', () => {
  const preferences = readBarPreferences({ defaults: { color: '#123456', style: 'standard', barPattern: 'outline' }, tasks: { a: { barPattern: 'striped' }, invalid: { barPattern: '__proto__' } } })
  assert.equal(resolveBarAppearance(preferences, { id: 'other', status: 'in_progress' }).barPattern, 'outline')
  assert.equal(resolveBarAppearance(preferences, { id: 'a', status: 'in_progress' }).barPattern, 'striped')
  assert.equal(preferences.tasks.invalid.barPattern, undefined)
  assert.deepEqual(readBarPreferences(JSON.parse(JSON.stringify(preferences))), preferences)
  assert.equal(barSurface('#123456', 'standard', 'outline').backgroundColor, 'transparent')
  assert.ok(barSurface('#123456', 'standard', 'striped').backgroundImage?.includes('repeating-linear-gradient'))
  assert.equal(barSurface('#123456', 'standard', 'light').backgroundColor, '#12345633')
  assert.deepEqual(barSurface('#123456', 'line', 'outline'), barSurface('#123456', 'line'))
})

test('groupBarVerticalLayout centers group bar, above label, and optional dates within the row', () => {
  // Standard group bar without dates: label 14px + bar 10px = 24px -> centered at [4..28] in 32px row
  const standard = groupBarVerticalLayout(32, 'standard', false)
  assert.equal(standard.labelAbove, true)
  assert.equal(standard.barTop + (standard.labelTop ?? 0), 4)
  assert.equal(standard.barTop + standard.barHeight, 28)

  // Standard group bar with dates: fits completely inside 0..32px row centered around 16px
  const standardWithDates = groupBarVerticalLayout(32, 'standard', true)
  assert.equal(standardWithDates.barTop + (standardWithDates.labelTop ?? 0), 0)
  assert.equal(standardWithDates.barTop + standardWithDates.datesTop + 10, 32)

  // Line group bar places label above line without overlap and centers vertically
  const line = groupBarVerticalLayout(32, 'line', false)
  assert.equal(line.labelAbove, true)
  assert.equal(line.barTop + (line.labelTop ?? 0), 5)
  assert.equal(line.barTop, 19)

  // Boxed group bar (rounded) centers inside bar with and without dates
  const roundedWithDates = groupBarVerticalLayout(32, 'rounded', true)
  assert.equal(roundedWithDates.labelAbove, false)
  assert.equal(roundedWithDates.barTop, 2.5)
  assert.equal(roundedWithDates.barTop + roundedWithDates.datesTop + 10, 29.5)
})

test('groupBarSurface always keeps the downward bracket shape for standard group bars', () => {
  for (const pattern of [undefined, 'light', 'outline', 'striped'] as const) {
    const surface = groupBarSurface('#4338ca', 'standard', pattern)
    assert.equal(surface.backgroundColor, '#4338ca')
    assert.ok('clipPath' in surface && surface.clipPath?.includes('polygon('))
  }
})
