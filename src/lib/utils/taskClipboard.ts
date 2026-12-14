import { sideTaskInput } from './sideTasks.ts'
import { parseDelayDays } from './delayDays.ts'
import { isCustomColKey, readTaskCustomFields } from './customColumns.ts'

export function buildEmptyTaskPaste(text: string, projectId: string, phaseId: string | null, displayOrder: number,
  columns: readonly string[] = ['name']) {
  return text.replace(/\r\n?/g, '\n').split('\n').map((line, index) => {
    const cells = line.split('\t')
    const value = (column: string) => cells[columns.indexOf(column)]?.trim() ?? ''
    const progress = Number.parseInt(value('progress'), 10)
    const customFields: Record<string, string> = {}
    columns.forEach((col, colIndex) => {
      if (!isCustomColKey(col)) return
      const cell = cells[colIndex]?.trim() ?? ''
      if (cell) customFields[col] = cell
    })
    const normalizedCustomFields = readTaskCustomFields(customFields)
    return {
    project_id: projectId,
    phase_id: phaseId,
    ...sideTaskInput({ name: value('name') }),
    start_date: value('start_date') || null,
    end_date: value('end_date') || null,
    status: 'not_started' as const,
    progress: Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0,
    delay_days: parseDelayDays(value('delay_days')) ?? null,
    ...(Object.keys(normalizedCustomFields).length > 0 ? { custom_fields: normalizedCustomFields } : {}),
    display_order: displayOrder + index,
    dependencies: [],
  } }).filter(row => row.name)
}
