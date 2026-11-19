import { NextResponse } from 'next/server'
import { appAccess } from '@/lib/app-members/access'
export async function GET() {
  const { failure } = await appAccess()
  return failure || NextResponse.json({ active: true }, { headers: { 'Cache-Control': 'no-store' } })
}
