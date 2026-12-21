export function taskPanelRowBackground({ index, selected, sideTask, group, collapsed }: {
  index: number
  selected: boolean
  sideTask?: boolean
  group?: boolean
  collapsed?: boolean
}): string {
  if (selected) return 'bg-indigo-100'
  if (sideTask) return index % 2 === 0 ? 'workspace-side-row' : 'workspace-side-row-alt'
  if (group && !collapsed) return 'bg-indigo-50'
  return index % 2 === 0 ? 'bg-white' : 'bg-slate-50'
}
