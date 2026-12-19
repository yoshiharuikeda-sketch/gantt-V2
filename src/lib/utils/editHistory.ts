export interface HistoryChange {
  key: string
  before: string
  after: string
  apply: (value: string, previous: string) => void
}

export class EditHistory {
  private undoStack: Map<string, HistoryChange>[] = []
  private redoStack: Map<string, HistoryChange>[] = []
  private group: Map<string, HistoryChange> | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private listeners = new Set<() => void>()
  private revision = 0
  private applying = false
  private holdingGesture = false

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  snapshot = () => this.revision
  get canUndo() { return this.undoStack.some(group => group.size > 0) }
  get canRedo() { return this.redoStack.some(group => group.size > 0) }
  private emit() { this.revision++; for (const listener of this.listeners) listener() }

  record(change: HistoryChange) {
    if (this.applying || change.before === change.after) return
    if (!this.group) {
      this.group = new Map()
      this.undoStack.push(this.group)
      this.redoStack = []
      // Async local acknowledgements settle in microtasks, so a whole paste or
      // insert-and-reorder gesture becomes one entry before the next browser event.
      if (!this.holdingGesture) this.timer = setTimeout(() => this.seal(), 0)
    }
    const previous = this.group.get(change.key)
    const combined = { ...change, before: previous?.before ?? change.before }
    if (combined.before === combined.after) this.group.delete(change.key)
    else this.group.set(change.key, combined)
    this.emit()
  }

  seal() {
    clearTimeout(this.timer)
    this.group = null
    this.undoStack = this.undoStack.filter(group => group.size)
  }

  beginGesture = () => { this.seal(); this.holdingGesture = true }
  endGesture = () => { this.holdingGesture = false; this.timer = setTimeout(() => this.seal(), 0) }
  clear() {
    clearTimeout(this.timer)
    this.group = null
    this.undoStack = []
    this.redoStack = []
    this.emit()
  }

  undo = () => this.move('undo')
  redo = () => this.move('redo')
  private move(direction: 'undo' | 'redo') {
    this.seal()
    const source = direction === 'undo' ? this.undoStack : this.redoStack
    const destination = direction === 'undo' ? this.redoStack : this.undoStack
    const group = source.pop()
    if (!group) return
    this.applying = true
    try {
      const changes = [...group.values()]
      if (direction === 'undo') changes.reverse()
      for (const change of changes) change.apply(direction === 'undo' ? change.before : change.after,
        direction === 'undo' ? change.after : change.before)
      destination.push(group)
    } catch (error) {
      source.push(group)
      throw error
    } finally { this.applying = false; this.emit() }
  }
}

const histories = new Map<string, EditHistory>()
export function resetEditHistories() { histories.clear() }
export function projectHistory(projectId: string) {
  let history = histories.get(projectId)
  if (!history) { history = new EditHistory(); histories.set(projectId, history) }
  return history
}
