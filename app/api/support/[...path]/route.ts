import type { NextRequest } from 'next/server'
import { ACCESS_COOKIE, apiFetch, appOrigin } from '@/lib/auth-server'
import { supportGateway } from '@/lib/support-gateway'

async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  return supportGateway(request, path, request.cookies.get(ACCESS_COOKIE)?.value, appOrigin(), apiFetch)
}

export const GET = forward
export const POST = forward
