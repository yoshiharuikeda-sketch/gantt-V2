import test from 'node:test'
import assert from 'node:assert/strict'
import { driveMaterialUrl, isMaterialUuid, readDriveMaterial, readDriveMaterials } from '../src/lib/utils/driveMaterials.ts'

const file = { file_id: 'google_File-1', name: '工程資料.pdf', mime_type: 'application/pdf', resource_key: null }

test('stores only validated Drive metadata and builds a fixed Drive URL', () => {
  assert.deepEqual(readDriveMaterial({ ...file, name: ' 工程資料.pdf ', url: 'https://untrusted.example' }), file)
  assert.equal(driveMaterialUrl(file), 'https://drive.google.com/open?id=google_File-1')
  const shared = readDriveMaterial({ ...file, resource_key: '0-resource_key', mime_type: 'application/vnd.google-apps.folder' })
  assert.equal(driveMaterialUrl(shared), 'https://drive.google.com/open?id=google_File-1&resourcekey=0-resource_key')
})

test('rejects invalid file IDs, MIME, resource keys, names and injected paths', () => {
  const bad = [null, [], {}, { ...file, file_id: '../other' }, { ...file, file_id: 'file\n' },
    { ...file, name: '' }, { ...file, name: 'a'.repeat(513) }, { ...file, name: 'x\u0000' },
    { ...file, mime_type: 'javascript:alert(1)' }, { ...file, mime_type: 'application/pdf\n' },
    { ...file, resource_key: 'key&other=value' }]
  for (const value of bad) assert.throws(() => readDriveMaterial(value))
  assert.throws(() => driveMaterialUrl({ file_id: 'https://untrusted.example', resource_key: null }))
})

test('deduplicates a selection by Drive ID and limits it to 20 items', () => {
  assert.deepEqual(readDriveMaterials([file, file, { ...file, file_id: 'two' }]), [file, { ...file, file_id: 'two' }])
  assert.throws(() => readDriveMaterials([]))
  assert.throws(() => readDriveMaterials(Array.from({ length: 21 }, (_, i) => ({ ...file, file_id: String(i) }))))
  assert.throws(() => readDriveMaterials([file, null]))
})

test('validates project, task and material identifiers before URL queries', () => {
  assert.equal(isMaterialUuid('12345678-1234-1234-1234-123456789abc'), true)
  for (const value of [null, '', '../admin', '12345678-1234-1234-1234-123456789abc\n']) assert.equal(isMaterialUuid(value), false)
})
