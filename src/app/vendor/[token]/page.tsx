import type { Metadata } from 'next'
import { VendorGuestWorkspace } from '@/components/vendor/VendorGuestWorkspace'
export const metadata: Metadata = { title: '共有工程表', robots: { index: false, follow: false }, referrer: 'no-referrer' }
export default async function VendorPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <VendorGuestWorkspace token={token} />
}
