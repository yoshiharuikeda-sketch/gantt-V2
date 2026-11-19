import { createHash, randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
export const guestCookie = 'vendor_guest'
export function secret() { return randomBytes(32).toString('hex') }
export function hashSecret(value: string) { return createHash('sha256').update(value).digest('hex') }
export function guestFailure(error: { code?: string; message: string }) {
  const status = error.code === '42501' ? 403 : error.code === '40001' ? 409 : 400
  return NextResponse.json({ error: error.code === '40001' ? '他の更新が入りました。再取得して確認してください。' : status === 403 ? '共有が無効か、操作が許可されていません。' : error.message }, { status, headers: { 'Cache-Control': 'no-store' } })
}
export function sameOrigin(req: Request) {
  return req.headers.get('origin') === new URL(req.url).origin
}
