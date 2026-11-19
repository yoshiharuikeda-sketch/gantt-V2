import { create } from 'zustand'
import type { Project, ProjectVendorCompany, UserRole, UserPermissions, MemberWithProfile } from '@/types'

interface ProjectStore {
  projects: Project[]
  projectsLoaded: boolean
  currentProject: Project | null
  vendorCompanies: ProjectVendorCompany[]
  setVendorCompanies: (companies: ProjectVendorCompany[]) => void
  members: MemberWithProfile[]
  currentUserRole: UserRole | null
  currentUserId: string | null
  permissions: UserPermissions | null

  setProjects: (projects: Project[]) => void
  setCurrentProject: (project: Project | null) => void
  setMembers: (members: MemberWithProfile[]) => void
  setCurrentUserRole: (role: UserRole | null) => void
  setCurrentUserId: (id: string | null) => void
  setPermissions: (permissions: UserPermissions | null) => void
}

export const useProjectStore = create<ProjectStore>((set) => ({
  projects: [],
  projectsLoaded: false,
  currentProject: null,
  members: [],
  vendorCompanies: [],
  setVendorCompanies: (vendorCompanies) => set({ vendorCompanies }),
  currentUserRole: null,
  currentUserId: null,
  permissions: null,

  setProjects: (projects) => set({ projects, projectsLoaded: true }),
  setCurrentProject: (currentProject) => set({ currentProject }),
  setMembers: (members) => set({ members }),
  setCurrentUserRole: (currentUserRole) => set({ currentUserRole }),
  setCurrentUserId: (currentUserId) => set({ currentUserId }),
  setPermissions: (permissions) => set({ permissions }),
}))
