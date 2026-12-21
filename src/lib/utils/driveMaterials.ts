import type { DriveMaterialInput } from '../../types/database'

export const maxDriveMaterialsPerSelection = 20
const identifier = /^[A-Za-z0-9_-]{1,256}$/
const resourceKey = /^[A-Za-z0-9_-]{1,512}$/
const mimeType = /^[A-Za-z0-9][A-Za-z0-9.+_-]{0,126}\/[A-Za-z0-9][A-Za-z0-9.+_-]{0,126}$/
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export function isMaterialUuid(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && uuid.test(value)
}

export function isDriveFileId(value: unknown): value is string {
  return typeof value === 'string' && identifier.test(value) && !/\s/.test(value)
}

export function isDriveResourceKey(value: unknown): value is string {
  return typeof value === 'string' && resourceKey.test(value) && !/\s/.test(value)
}

export function readDriveMaterial(value: unknown): DriveMaterialInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Drive material')
  const data = value as Record<string, unknown>
  const { file_id, name, mime_type, resource_key = null } = data
  if (!isDriveFileId(file_id) || typeof name !== 'string' || !name.trim() || name.length > 512 || /[\u0000-\u001f\u007f]/.test(name) ||
    typeof mime_type !== 'string' || !mimeType.test(mime_type) || /\s/.test(mime_type) || (resource_key !== null && !isDriveResourceKey(resource_key))) {
    throw new Error('Invalid Drive material')
  }
  return { file_id, name: name.trim(), mime_type, resource_key }
}

export function readDriveMaterials(value: unknown): DriveMaterialInput[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > maxDriveMaterialsPerSelection) throw new Error('Invalid Drive material selection')
  const materials = value.map(readDriveMaterial)
  return [...new Map(materials.map(item => [item.file_id, item])).values()]
}

export function driveMaterialUrl(material: Pick<DriveMaterialInput, 'file_id' | 'resource_key'>): string {
  if (!isDriveFileId(material.file_id) || (material.resource_key !== null && !isDriveResourceKey(material.resource_key))) throw new Error('Invalid Drive reference')
  const url = new URL('https://drive.google.com/open')
  url.searchParams.set('id', material.file_id)
  if (material.resource_key) url.searchParams.set('resourcekey', material.resource_key)
  return url.toString()
}
