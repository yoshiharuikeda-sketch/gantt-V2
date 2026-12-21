export type DirectoryContact = {
  id: string; owner_id: string; name: string; email: string; company_name: string
  name_kana?: string; employee_number?: string; employee_category?: string; primary_department?: string
  kind: 'internal' | 'external'; active: boolean; created_at: string
}
export type GuestLink = {
  id: string; contact_id: string; company_id: string; expires_at: string
  revoked_at: string | null; name: string; email: string; active: boolean
}
export type GuestTask = {
  id: string; parent_task_id: string | null; is_side_task?: boolean; name: string; description: string | null
  start_date: string | null; end_date: string | null; progress: number; delay_days?: number | null; progress_reported_at?: string | null; status: string
  version: number; display_order: number; scope_id: string | null; editable: boolean; can_create: boolean; wbs?: string
}
export type VendorReviewComment = {
  id: string
  review_id: string | null
  task_id: string
  author_name: string
  company_name: string
  comment: string
  created_at: string
  updated_at: string
  own?: boolean
}
export type GuestReview = {
  id: string
  review_date: string
  name: string
  closed: boolean
  entries: Record<string, { name: string; status: string; progress: number; memo: string; action: string }>
}
export type GuestData = {
  project: { id: string; name: string; progress_review_days?: number | null }; name: string; email: string; tasks: GuestTask[]
  draft_version: number; draft_count: number; draft_error: string | null; draft_comment_ids: string[]
  reviews: GuestReview[]; comments: VendorReviewComment[]
  requests: { id: string; name: string; message: string | null; due_date: string | null; status: string; responded_email: string | null; responded_at?: string | null }[]
  history: { id: string; email: string; operation: string; task_name: string; created_at: string; restored_at: string | null; can_restore: boolean }[]
}
