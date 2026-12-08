export function filterCompletedTasks<T extends { status: string }>(tasks: T[], hideCompleted: boolean): T[] {
  return hideCompleted ? tasks.filter(task => task.status !== 'completed') : tasks
}
