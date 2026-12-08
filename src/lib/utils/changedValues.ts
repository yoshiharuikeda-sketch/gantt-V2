const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

// Restore only the keys changed by this gesture, preserving unrelated settings
// loaded from another client since the history entry was created.
export function changedValues(current: unknown, previous: unknown, target: unknown): unknown {
  if (equal(previous, target)) return current
  if (!object(previous) || !object(target) || !object(current)) return target
  const result = { ...current }
  for (const key of new Set([...Object.keys(previous), ...Object.keys(target)])) {
    if (equal(previous[key], target[key])) continue
    if (!(key in target)) delete result[key]
    else result[key] = changedValues(current[key], previous[key], target[key])
  }
  return result
}
