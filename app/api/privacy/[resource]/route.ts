import type { NextRequest } from 'next/server'
import { ACCESS_COOKIE, apiFetch, appOrigin } from '@/lib/auth-server'
import { privacyGateway } from '@/lib/privacy-gateway'

async function forward(request: NextRequest, context: { params: Promise<{ resource: string }> }) {
  const { resource } = await context.params
  return privacyGateway(request, resource, request.cookies.get(ACCESS_COOKIE)?.value, appOrigin(), apiFetch)
}

export const GET = forward
export const POST = forward
