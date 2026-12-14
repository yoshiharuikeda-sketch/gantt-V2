export function isVendorCompanyDeletionBlocked({
  memberCount,
  hasActiveGuest,
  deleting,
}: {
  memberCount: number
  hasActiveGuest: boolean
  deleting: boolean
}): boolean {
  return deleting || memberCount > 0 || hasActiveGuest
}

export function applyCompanyDeletionToState<
  TCompany extends { id: string },
  TTask extends { assigned_company_id?: string | null },
>(companies: readonly TCompany[], tasks: readonly TTask[], deletedCompanyId: string): {
  companies: TCompany[]
  tasks: TTask[]
} {
  return {
    companies: companies.filter(company => company.id !== deletedCompanyId),
    tasks: tasks.map(task =>
      task.assigned_company_id === deletedCompanyId
        ? { ...task, assigned_company_id: null }
        : task,
    ),
  }
}
