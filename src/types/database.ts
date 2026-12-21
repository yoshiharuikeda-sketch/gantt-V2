import type { DirectoryContact } from '@/lib/vendor/types'
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

// ─── Enums ────────────────────────────────────────────────────────────────────

export type UserRole = 'owner' | 'editor' | 'viewer' | 'limited_viewer' | 'vendor'
export type TaskStatus = 'not_started' | 'in_progress' | 'completed' | 'blocked'
export type ProjectStatus = 'active' | 'archived' | 'completed'
export type ShareType = 'task' | 'phase' | 'full'
export type RequestType = 'schedule' | 'progress' | 'status' | 'general'
export type RequestStatus = 'pending' | 'submitted' | 'approved' | 'rejected'
export type SnapshotStatus = 'draft' | 'published'
export type DurationMode = 'calendar' | 'working'

// ─── Core DB row types ────────────────────────────────────────────────────────

export type Profile = {
  id: string
  email: string
  display_name: string
  avatar_url: string | null
  vendor_company_name: string | null
  vendor_contact_info: string | null
  created_at: string
}

export type Project = {
  progress_review_days?: number | null
  id: string
  name: string
  title?: string | null
  description: string | null
  owner_id: string
  status: ProjectStatus
  start_date: string | null
  end_date: string | null
  color: string
  project_number: string | null
  client_name: string | null
  created_at: string
  updated_at: string
}

export type ProjectMember = {
  id: string
  project_id: string
  user_id: string
  role: UserRole
  vendor_phase_ids: string[] | null
  vendor_company_id?: string | null
  vendor_view_task_ids?: string[] | null
  invited_by: string | null
  joined_at: string
}

export type ProjectVendorCompany = {
  id: string
  project_id: string
  name: string
  view_task_ids: string[] | null
  created_at: string
}

export type DriveMaterialInput = {
  file_id: string
  name: string
  mime_type: string
  resource_key: string | null
}

export type ProjectDriveMaterial = DriveMaterialInput & {
  id: string
  project_id: string
  task_id: string | null
  created_at: string
}

export type Phase = {
  id: string
  project_id: string
  name: string
  display_order: number
  color: string
  start_date: string | null
  end_date: string | null
}

export type Task = {
  access?: { user_id: string; edit: boolean; create: boolean; scope?: boolean }
  id: string
  project_id: string
  phase_id: string | null
  parent_task_id: string | null
  name: string
  is_side_task?: boolean
  description: string | null
  assignee_id: string | null
  assigned_company_id?: string | null
  vendor_id: string | null
  start_date: string | null
  end_date: string | null
  progress: number
  delay_days?: number | null
  duration_mode?: DurationMode
  progress_reported_at?: string | null
  custom_fields?: Record<string, string> | null
  status: TaskStatus
  display_order: number
  dependencies: string[]
  version: number
  updated_by: string | null
  created_at: string
  updated_at: string
}

// ─── Snapshot types (immutable after creation) ────────────────────────────────

export type TaskSnapshot = {
  readonly task_id: string
  readonly is_side_task?: boolean
  readonly task_name: string
  readonly phase_id: string | null
  readonly parent_task_id: string | null
  readonly start_date: string | null
  readonly end_date: string | null
  readonly progress: number
  readonly delay_days?: number | null
  readonly duration_mode?: DurationMode
  readonly status: TaskStatus
  readonly vendor_id: string | null
  readonly display_order: number
}

export type PhaseSnapshot = {
  readonly phase_id: string
  readonly name: string
  readonly color: string
  readonly display_order: number
}

export type Snapshot = {
  readonly id: string
  readonly project_id: string
  readonly name: string
  readonly description: string | null
  readonly created_by: string
  readonly created_at: string
  readonly status: SnapshotStatus
  readonly timelines?: Json
  readonly task_snapshots: TaskSnapshot[]
  readonly phase_snapshot: PhaseSnapshot[]
}

export type PendingInvite = {
  id: string
  project_id: string
  email: string
  role: string
  invited_by: string | null
  created_at: string
}

// ─── Other tables ─────────────────────────────────────────────────────────────

export type ShareScope = {
  id: string
  project_id: string
  shared_with_user_id: string
  share_type: ShareType
  scope_ids: string[]
  can_edit: boolean
  expires_at: string | null
  created_by: string | null
  created_at: string
}

export type UpdateRequest = {
  id: string
  task_id: string
  project_id: string
  requester_id: string
  assignee_id: string
  approver_id: string
  request_type: RequestType
  message: string | null
  status: RequestStatus
  response_data: Json | null
  responded_at: string | null
  approved_at: string | null
  rejection_reason: string | null
  due_date: string | null
  created_at: string
}

export type VendorUpdateRequest = {
  id: string
  project_id: string
  name: string
  message: string | null
  due_date: string | null
  requester_id: string
  created_at: string
}

export type VendorUpdateRecipient = {
  id: string
  request_id: string
  project_id: string
  vendor_id: string | null
  company_id: string | null
  company_name?: string | null
  responded_by: string | null
  responded_email?: string | null
  status: 'pending' | 'completed' | 'cancelled'
  responded_at: string | null
}

export type VendorUpdateRequestWithRecipients = VendorUpdateRequest & {
  recipients: VendorUpdateRecipient[]
}

export type AppNotification = {
  id: string
  user_id: string
  type: string
  title: string
  body: string | null
  data: Json
  is_read: boolean
  created_at: string
}

export type TaskHistory = {
  id: string
  task_id: string
  user_id: string | null
  operation: 'create' | 'update' | 'delete'
  changes: Json
  server_timestamp: string
}

// ─── Typed Supabase Database shape ───────────────────────────────────────────

export type TaskReview = {
  id: string
  project_id: string
  review_date: string
  name: string
  entries: Json
  closed: boolean
  version: number
}

export type Database = {
  public: {
    Tables: {
      vendor_review_comments: {
        Row: import('@/lib/vendor/types').VendorReviewComment & { project_id: string; company_id: string; author_contact_id: string; recipient_id: string | null }
        Insert: never
        Update: never
        Relationships: []
      }
      task_reviews: {
        Row: TaskReview
        Insert: Pick<TaskReview, "project_id" | "review_date"> & Partial<Pick<TaskReview, "entries" | "name">>
        Update: Partial<Pick<TaskReview, "entries" | "closed" | "version" | "review_date" | "name">>
        Relationships: []
      }
      project_drive_materials: {
        Row: ProjectDriveMaterial
        Insert: DriveMaterialInput & { project_id: string; task_id: string | null }
        Update: never
        Relationships: []
      }
      project_appearance: {
        Row: { project_id: string; preferences: Json; version: number }
        Insert: { project_id: string; preferences: Json; version: number }
        Update: { preferences: Json; version: number }
        Relationships: []
      }
      contacts: { Row: { name: string; email: string; department: string }; Insert: never; Update: never; Relationships: [] }
      app_members: {
        Row: { user_id: string; kind: 'internal' | 'external'; role: 'admin' | 'member'; status: 'active' | 'suspended'; joined_at: string; suspended_at: string | null; changed_by: string | null }
        Insert: never
        Update: never
        Relationships: []
      }
      member_directory: {
        Row: DirectoryContact
        Insert: Omit<DirectoryContact, 'id' | 'created_at'>
        Update: Partial<Pick<DirectoryContact, 'name' | 'email' | 'company_name' | 'kind' | 'active' | 'name_kana' | 'employee_number' | 'employee_category' | 'primary_department'>>
        Relationships: []
      }
      profiles: {
        Row: Profile
        Insert: Omit<Profile, 'created_at'>
        Update: Partial<Omit<Profile, 'id' | 'created_at'>>
        Relationships: []
      }
      projects: {
        Row: Project
        Insert: Omit<Project, 'id' | 'created_at' | 'updated_at'>
        Update: Partial<Omit<Project, 'id' | 'owner_id' | 'created_at'>>
        Relationships: []
      }
      project_members: {
        Row: ProjectMember
        Insert: Omit<ProjectMember, 'id' | 'joined_at'>
        Update: Partial<Pick<ProjectMember, 'role' | 'vendor_phase_ids' | 'vendor_view_task_ids' | 'vendor_company_id'>>
        Relationships: []
      }
      project_vendor_companies: {
        Row: ProjectVendorCompany
        Insert: Pick<ProjectVendorCompany, 'project_id' | 'name'>
        Update: Partial<Pick<ProjectVendorCompany, 'name' | 'view_task_ids'>>
        Relationships: []
      }
      phases: {
        Row: Phase
        Insert: Omit<Phase, 'id'>
        Update: Partial<Omit<Phase, 'id' | 'project_id'>>
        Relationships: []
      }
      tasks: {
        Row: Task
        Insert: Omit<Task, 'id' | 'created_at' | 'updated_at' | 'version'>
        Update: Partial<Omit<Task, 'id' | 'project_id' | 'created_at'>>
        Relationships: []
      }
      snapshots: {
        Row: Snapshot
        Insert: Omit<Snapshot, 'id' | 'created_at'>
        Update: Pick<Snapshot, 'name' | 'description' | 'status'>
        Relationships: []
      }
      share_scopes: {
        Row: ShareScope
        Insert: Omit<ShareScope, 'id' | 'created_at'>
        Update: Partial<Pick<ShareScope, 'share_type' | 'scope_ids' | 'can_edit' | 'expires_at'>>
        Relationships: []
      }
      update_requests: {
        Row: UpdateRequest
        Insert: Omit<UpdateRequest, 'id' | 'created_at'>
        Update: Partial<Pick<UpdateRequest, 'status' | 'response_data' | 'responded_at' | 'approved_at' | 'rejection_reason'>>
        Relationships: []
      }
      vendor_update_requests: {
        Row: VendorUpdateRequest
        Insert: Omit<VendorUpdateRequest, 'id' | 'created_at'>
        Update: Record<string, never>
        Relationships: []
      }
      vendor_update_recipients: {
        Row: VendorUpdateRecipient
        Insert: Omit<VendorUpdateRecipient, 'id'>
        Update: Record<string, never>
        Relationships: []
      }
      notifications: {
        Row: AppNotification
        Insert: Omit<AppNotification, 'id' | 'created_at'>
        Update: Pick<AppNotification, 'is_read'>
        Relationships: []
      }
      task_history: {
        Row: TaskHistory
        Insert: Omit<TaskHistory, 'id' | 'server_timestamp'>
        Update: Record<string, never>
        Relationships: []
      }
      pending_invites: {
        Row: PendingInvite
        Insert: Omit<PendingInvite, 'id' | 'created_at'>
        Update: Partial<Pick<PendingInvite, 'role'>>
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      ensure_task_review_draft: { Args: { p_project_id: string; p_entries: Json }; Returns: TaskReview }
      finalize_task_review_and_prepare: { Args: { p_project_id: string; p_review_id: string; p_version: number; p_review_date: string; p_entries: Json; p_next_entries: Json; p_name?: string }; Returns: Json }

      delete_project_vendor_company: { Args: { p_project_id: string; p_company_id: string }; Returns: boolean }
      cleanup_unused_vendor_company: { Args: { p_project_id: string; p_company_id: string }; Returns: boolean }
      delete_vendor_update_requests: { Args: { p_project_id: string; p_request_ids: string[] }; Returns: number }
      is_app_member_active: { Args: { p_user_id?: string }; Returns: boolean }
      is_internal_app_member: { Args: { p_user_id?: string }; Returns: boolean }
      is_app_admin: { Args: { p_user_id?: string }; Returns: boolean }
      app_people: { Args: Record<string, never>; Returns: Json }
      manage_app_members: { Args: { p_action: string; p_data?: Json }; Returns: Json }
      accept_app_invitation: { Args: { p_token_hash: string }; Returns: Json }
      is_directory_staff: { Args: { p_user_id?: string }; Returns: boolean }
      save_member_directory: { Args: { p_data: Json }; Returns: Json }
      import_member_directory: { Args: { p_rows: Json; p_duplicates: string }; Returns: Json }
      vendor_guest_company_ids: { Args: { p_project: string }; Returns: string[] }
      manage_vendor_links: { Args: { p_project: string; p_action: string; p_data?: Json }; Returns: Json }
      open_vendor_guest: { Args: { p_link_hash: string; p_email: string; p_session_hash: string }; Returns: Json }
      vendor_guest_draft_action: { Args: { p_session_hash: string; p_action: string; p_data?: Json }; Returns: Json }
      vendor_guest_action: { Args: { p_session_hash: string; p_action: string; p_data?: Json }; Returns: Json }

      create_vendor_update_request: {
        Args: { p_project_id: string; p_name: string; p_company_ids: string[]; p_message?: string; p_due_date?: string }
        Returns: string
      }
      finish_vendor_update_request: {
        Args: { p_recipient_id: string; p_action: string }
        Returns: undefined
      }
      vendor_task_access: {
        Args: { p_project_id: string }
        Returns: { id: string; edit: boolean; create: boolean; scope?: boolean }[]
      }
      delete_owned_project: {
        Args: { p_project_id: string }
        Returns: string
      }
      apply_task_hierarchy: {
        Args: { p_project_id: string; p_positions: Json; p_versions: Json }
        Returns: Task[]
      }
      is_project_member: {
        Args: { p_project_id: string; p_user_id: string; p_roles?: string[] }
        Returns: boolean
      }
      is_vendor_task_visible: {
        Args: { p_task_id: string; p_project_id: string; p_user_id: string }
        Returns: boolean
      }
      invite_member: {
        Args: { p_project_id: string; p_email: string; p_role: string }
        Returns: Json
      }
      create_snapshot: {
        Args: { p_project_id: string; p_name: string; p_description?: string }
        Returns: string
      }
    }
  }
}
