import { PHASE_PRODUCTION_BUILD } from 'next/constants.js'

const production = process.env.NODE_ENV === 'production'

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  ...(production ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: { position: 'bottom-right' },
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
  // The Content-Security-Policy is set per request in proxy.ts because it carries a nonce.
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
}

export default function config(phase) {
  // The website address is compiled into the app. Without it, the terms, privacy notice and venue display
  // links in a production build would point at localhost.
  if (phase === PHASE_PRODUCTION_BUILD && !process.env.NEXT_PUBLIC_WEBSITE_URL)
    throw new Error('Set NEXT_PUBLIC_WEBSITE_URL to the public website origin before building.')
  return nextConfig
}

