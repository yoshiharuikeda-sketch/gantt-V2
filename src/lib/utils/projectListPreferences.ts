import { matchesProjectView, type Organization } from './dashboardOrganization.ts'

export type ProjectListDensity = 'balanced' | 'compact'
export type ProjectListViewMode = 'card' | 'list'
export type ProjectListSortKey = 'updated' | 'number' | 'name'
export type ProjectStatusFilter = 'all' | 'active' | 'archived'

export const PROJECT_LIST_DENSITY_KEY = 'gantt-project-list-density'
export const PROJECT_LIST_VIEW_KEY = 'gantt-project-list-view'
export const PROJECT_LIST_SORT_KEY = 'gantt-project-list-sort'
export const PROJECT_LIST_PREFS_EVENT = 'gantt-project-list-prefs-change'

export function readProjectListDensity(value: unknown): ProjectListDensity {
  return value === 'compact' ? 'compact' : 'balanced'
}

export function readProjectListViewMode(value: unknown): ProjectListViewMode {
  return value === 'list' ? 'list' : 'card'
}

export function readProjectListSortKey(value: unknown): ProjectListSortKey {
  if (value === 'number' || value === 'name') return value
  return 'updated'
}

function readStoredValue<T>(key: string, parse: (value: unknown) => T): T {
  if (typeof window === 'undefined') return parse(undefined)
  try {
    return parse(localStorage.getItem(key))
  } catch {
    return parse(undefined)
  }
}

function writeStoredValue(key: string, value: string): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, value)
  } catch {
    // Ignore storage errors in restricted environments.
  }
  window.dispatchEvent(new Event(PROJECT_LIST_PREFS_EVENT))
}

export function subscribeProjectListPreferences(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === PROJECT_LIST_DENSITY_KEY || event.key === PROJECT_LIST_VIEW_KEY || event.key === PROJECT_LIST_SORT_KEY) {
      listener()
    }
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(PROJECT_LIST_PREFS_EVENT, listener)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(PROJECT_LIST_PREFS_EVENT, listener)
  }
}

export function getStoredProjectListDensity(): ProjectListDensity {
  return readStoredValue(PROJECT_LIST_DENSITY_KEY, readProjectListDensity)
}

export function getStoredProjectListViewMode(): ProjectListViewMode {
  return readStoredValue(PROJECT_LIST_VIEW_KEY, readProjectListViewMode)
}

export function getStoredProjectListSortKey(): ProjectListSortKey {
  return readStoredValue(PROJECT_LIST_SORT_KEY, readProjectListSortKey)
}

export function saveProjectListDensity(density: ProjectListDensity): void {
  writeStoredValue(PROJECT_LIST_DENSITY_KEY, density)
}

export function saveProjectListViewMode(viewMode: ProjectListViewMode): void {
  writeStoredValue(PROJECT_LIST_VIEW_KEY, viewMode)
}

export function saveProjectListSortKey(sortKey: ProjectListSortKey): void {
  writeStoredValue(PROJECT_LIST_SORT_KEY, sortKey)
}

export type ProjectListItem = {
  id: string
  name: string
  status: string
  project_number: string | null
  client_name: string | null
  updated_at: string
}

export function filterAndSortProjects<T extends ProjectListItem>(
  projects: T[],
  organization: Organization,
  options: {
    status: ProjectStatusFilter
    labelId: string | null
    query: string
    sort: ProjectListSortKey
  },
): T[] {
  const normalizedQuery = options.query.trim().toLowerCase()
  const filtered = projects.filter((project) => {
    if (!matchesProjectView(project, organization, options.status)) return false
    if (options.labelId && !matchesProjectView(project, organization, `label:${options.labelId}`)) return false
    if (!normalizedQuery) return true
    const searchable = `${project.project_number ?? ''} ${project.name} ${project.client_name ?? ''}`.toLowerCase()
    return searchable.includes(normalizedQuery)
  })

  return [...filtered].sort((a, b) => {
    if (options.sort === 'number') {
      const aNum = a.project_number?.trim() ?? ''
      const bNum = b.project_number?.trim() ?? ''
      if (aNum && !bNum) return -1
      if (!aNum && bNum) return 1
      const numCmp = aNum.localeCompare(bNum, 'ja', { numeric: true, sensitivity: 'base' })
      if (numCmp !== 0) return numCmp
      return a.name.localeCompare(b.name, 'ja', { numeric: true, sensitivity: 'base' })
    }
    if (options.sort === 'name') {
      return a.name.localeCompare(b.name, 'ja', { numeric: true, sensitivity: 'base' })
    }
    const updatedCmp = b.updated_at.localeCompare(a.updated_at)
    if (updatedCmp !== 0) return updatedCmp
    return a.name.localeCompare(b.name, 'ja', { numeric: true, sensitivity: 'base' })
  })
}
