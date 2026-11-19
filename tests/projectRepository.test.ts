import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../src/types/database.ts'
import { getProjectWithMembers } from '../src/lib/repositories/projectRepository.ts'

const projectId = '00000000-0000-0000-0000-000000000001'
function fixture(projects: unknown[], companies: unknown, status = 200) {
  const paths: string[] = []
  const client = createClient<Database>('https://db.example.invalid', 'test-anon', {
    global: { fetch: async input => {
      const url = new URL(String(input))
      paths.push(url.pathname)
      const isCompanies = url.pathname.endsWith('/project_vendor_companies')
      return new Response(JSON.stringify(isCompanies ? companies : projects), {
        status: isCompanies ? status : 200, headers: { 'Content-Type': 'application/json' },
      })
    } },
  })
  return { client, paths }
}

test('existing projects remain available before the company migration', async () => {
  for (const code of ['PGRST205', '42P01']) {
    const { client } = fixture([{ id: projectId, project_members: [] }], { code, message: 'Missing table' }, 404)
    const project = await getProjectWithMembers(client, projectId)
    assert.equal(project?.id, projectId)
    assert.deepEqual(project?.vendor_companies, [])
    assert.equal(project?.vendor_companies_available, false)
  }
})

test('migrated projects expose company settings, including an empty company list', async () => {
  for (const companies of [[], [{ id: 'company', name: 'A社' }]]) {
    const { client } = fixture([{ id: projectId, project_members: [] }], companies)
    const project = await getProjectWithMembers(client, projectId)
    assert.equal(project?.vendor_companies_available, true)
    assert.deepEqual(project?.vendor_companies, companies)
  }
})

test('invisible projects stay absent and unrelated database failures are not disguised as missing projects', async () => {
  const hidden = fixture([], [])
  assert.equal(await getProjectWithMembers(hidden.client, projectId), null)
  assert.equal(hidden.paths.length, 1)
  const failure = fixture([{ id: projectId, project_members: [] }], { code: '42501', message: 'Permission denied' }, 403)
  await assert.rejects(getProjectWithMembers(failure.client, projectId), /Permission denied/)
})
