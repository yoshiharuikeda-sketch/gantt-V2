import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTimelineAxis } from '../src/lib/utils/timelineAxis.ts'
import {
  layoutOverview,
  overviewLeader,
  resolveOverview,
  readOverviews,
  type OverviewItem,
} from '../src/lib/utils/overviewTimeline.ts'
import { readBarPreferences } from '../src/lib/utils/barAppearance.ts'

const item: OverviewItem = {
  id: 'a',
  start: '2027-04-10',
  end: '2027-04-10',
  label: '期限',
  shape: 'line',
  color: '#cc8800',
  size: 12,
  memo: '',
}
const linked: OverviewItem = { ...item, id: 'b', label: '', taskId: 't' }
const task = { id: 't', name: '竣工', start_date: '2027-04-10', end_date: '2027-04-10' }
const axis = createTimelineAxis(new Date(2027, 3, 1), 30, 20, [])

test('linked milestones follow task dates while independent events remain fixed', () => {
  const moved = { ...task, start_date: '2027-04-12', end_date: '2027-04-12' }
  const rows = resolveOverview([item, linked], [moved])
  assert.deepEqual(
    rows.map((i) => [i.label, i.start]),
    [
      ['期限', '2027-04-10'],
      ['竣工', '2027-04-12'],
    ],
  )
  assert.equal(resolveOverview([linked], []).length, 0)
  assert.equal(resolveOverview([linked], [{ ...task, is_side_task: true }]).length, 0)
  assert.equal(resolveOverview([linked], [{ ...task, end_date: null }]).length, 0)
})
test('manual placements reserve space before automatic labels and retain anchor dates', () => {
  const manual = { ...linked, placement: { y: 6, dx: 15, dy: 2 } }
  const { boxes } = layoutOverview(resolveOverview([item, manual], [task]), axis)
  assert.equal(boxes[0].item.id, 'b')
  assert.equal(boxes[0].top, 8)
  assert.ok(boxes[1].y >= 42)
  assert.equal(boxes[0].anchor, 190)
  assert.equal(boxes[1].anchor, 190)
})
test('folded events disappear and same-height disjoint items share space', () => {
  const items = resolveOverview([item, { ...item, id: 'c', start: '2027-04-20', end: '2027-04-20' }], [])
  const { boxes } = layoutOverview(items, axis)
  assert.equal(boxes[0].y, boxes[1].y)
  const folded = createTimelineAxis(axis.start, 30, 20, [{ start: '2027-04-08', end: '2027-04-12' }])
  assert.equal(layoutOverview(items, folded).boxes.length, 1)
})
test('appearance round-trip retains multiple timelines and excludes duplicate, invalid and stale dates', () => {
  const timelines = [
    { id: 'first', items: [item, item, linked, { ...item, id: 'bad', end: '2027-02-30' }] },
    { id: 'second', items: [] },
  ]
  const normalized = readBarPreferences({ timelines }).timelines
  assert.equal(normalized?.length, 2)
  assert.equal(normalized?.[0].items.length, 2)
  assert.equal(normalized?.[0].items[1].start, undefined)
  assert.deepEqual(readOverviews(normalized), normalized)
  assert.deepEqual(readOverviews(null), [])
})

test('timeline names are normalized and legacy or blank names use the localized default', () => {
  const overview = { id: 'summary', items: [item] }
  assert.deepEqual(readOverviews([{ ...overview, name: '   ' }]), [overview])
  assert.equal(readBarPreferences({ timelines: [{ ...overview, name: ' 全体工程 ' }] }).timelines?.[0].name, '全体工程')
})

test('labels prefer center, then adjacent sides, and use a leader only at a distance', () => {
  const event = (day: string) => ({ ...item, id: day, start: day, end: day, label: '期限' })
  const a = event('2027-04-10')
  const b = event('2027-04-11')
  const [center, right] = layoutOverview([a, b], axis).boxes
  assert.equal(center.left + center.labelWidth / 2, center.anchor)
  assert.ok(right.left > right.anchor)
  const left = layoutOverview([b, a], axis).boxes[1]
  assert.ok(left.left + left.labelWidth < left.anchor)
  for (const box of [center, right, left]) {
    assert.equal(overviewLeader(box.anchor, box.y, box.left, box.top, box.labelWidth, box.span, box.item.size), null)
  }
  const narrow = createTimelineAxis(new Date(2027, 3, 10), 2, 20, [])
  const box = layoutOverview([a], narrow).boxes[0]
  assert.ok(overviewLeader(box.anchor, box.y, box.left, box.top, box.labelWidth, box.span, box.item.size))
  assert.deepEqual(overviewLeader(40, 6, 100, 23, 28, 12, 12), { x: 101, y: 34 })
})

test('leader ends follow the text width and size, independent of the button padding', () => {
  assert.deepEqual(overviewLeader(40, 6, 100, 23, 80, 12, 12, 24), { x: 127, y: 34 })
  assert.deepEqual(overviewLeader(140, 6, 100, 70, 80, 12, 12, 24), { x: 140, y: 74 })
  assert.deepEqual(overviewLeader(140, 80, 100, 10, 80, 12, 16, 24), { x: 140, y: 30 })
})

test('linked items follow duration changes without modifying independent events', () => {
  const multi = { ...task, end_date: '2027-04-12' }
  for (const shape of ['diamond', 'event', 'text', 'line', 'bar', 'bracket', 'band'] as const) {
    const source = { ...linked, shape }
    const [period, independent] = resolveOverview([source, { ...item, shape }], [multi])
    assert.equal(period.shape, ['bracket', 'band'].includes(shape) ? shape : 'bar')
    assert.equal(independent.shape, shape)
    assert.equal(resolveOverview([source], [task])[0].shape, shape)
  }
})

test('timeline label colors are optional, validated and preserved independently of the bar', () => {
  const colored = { ...item, labelColor: '#ab1256' }
  const [timeline] = readOverviews([{ id: 't', items: [colored, { ...item, id: 'bad', labelColor: 'invalid' }] }])
  assert.deepEqual(timeline.items[0], colored)
  assert.deepEqual(timeline.items[1], { ...item, id: 'bad' })
  assert.equal(resolveOverview(timeline.items, [])[0].labelColor, colored.labelColor)
  assert.deepEqual(readBarPreferences({ timelines: [timeline] }).timelines, [timeline])
})

test('bar patterns round-trip independently and missing or invalid patterns retain solid fill', () => {
  for (const barPattern of ['light', 'outline', 'vertical', 'striped', undefined, 'invalid']) {
    const timelines = [{ id: 'main', items: [{ ...item, shape: 'bar', barPattern }] }]
    const saved = readBarPreferences({ timelines }).timelines
    assert.equal(readOverviews(saved)[0].items[0].barPattern, barPattern === 'invalid' ? undefined : barPattern)
  }
})
