import { createTaskMutationQueue } from '@/lib/utils/taskMutationQueue'

export const taskRequest = createTaskMutationQueue((input, init) => fetch(input, init))
