import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aggregateTaskDates, datedNewParents } from '../src/lib/utils/taskDates.ts'
const row = (id: string, parent_task_id: string | null, start_date: string | null, end_date: string | null) => ({id,parent_task_id,start_date,end_date})
test('parent dates discard manual values and aggregate multiple descendant levels', () => {
 const source = [row('a',null,'2000-01-01','2099-01-01'),row('b','a','2001-01-01','2098-01-01'),row('c','b','2026-01-02','2026-01-08'),row('d','a','2026-01-01','2026-01-05')]
 const result = aggregateTaskDates(source)
 assert.equal(result[0].start_date,'2026-01-01')
 assert.equal(result[0].end_date,'2026-01-08')
 assert.equal(result[1].start_date,'2026-01-02')
 assert.equal(source[0].start_date,'2000-01-01')
})
test('undated children clear old dates; partially dated children aggregate independently', () => {
 const parent = row('a',null,'2000-01-01','2099-01-01')
 assert.deepEqual(aggregateTaskDates([parent,row('b','a',null,null)])[0],{...parent,start_date:null,end_date:null})
 assert.equal(aggregateTaskDates([parent,row('b','a',null,'2026-01-08')])[0].end_date,'2026-01-08')
})
test('confirmation applies only to dated leaves becoming parents', () => {
 const tasks=[row('a',null,'2026-01-01',null),row('b',null,null,null)]
 assert.deepEqual(datedNewParents(tasks,['a','a','b']).map(t=>t.id),['a'])
 assert.deepEqual(datedNewParents([...tasks,row('c','a',null,null)],['a']),[])
})
