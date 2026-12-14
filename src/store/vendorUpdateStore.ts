import { create } from 'zustand'
import type { VendorUpdateRequestWithRecipients } from '@/types'

export const useVendorUpdateStore = create<{
  userId: string | null
  projectId: string | null
  requests: VendorUpdateRequestWithRecipients[]
  setRequests: (projectId: string, userId: string, requests: VendorUpdateRequestWithRecipients[]) => void
}>((set) => ({ projectId: null, userId: null, requests: [], setRequests: (projectId, userId, requests) => set({ projectId, userId, requests }) }))
