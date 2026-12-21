'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { Provider } from 'react-redux'
import { recheckAccess } from '@/lib/client-session'
import { makeStore } from '@/lib/store'
import { subscribeToCacheChanges } from '@/lib/league-cache'
import { makeQueryClient } from '@/lib/query-client'
import { mailHref, type SupportContact } from '@/lib/support-contact'

let browserQueryClient: QueryClient | undefined
function getQueryClient() {
  if (typeof window === 'undefined') return makeQueryClient()
  return browserQueryClient ??= makeQueryClient()
}

const AccessEmail = createContext('')
const Support = createContext<SupportContact>({ email: '', phone: '', hours: '' })

export function useSupportContact() {
  return useContext(Support)
}

export function AccessLink({ support = false }: { support?: boolean }) {
  const access = useContext(AccessEmail)
  const { email } = useContext(Support)
  const address = support ? email || access : access
  if (!address) return <span>{support
    ? 'Contact the person who invited you for help.'
    : 'Ask your organizer for an invitation, then open the link in your email.'}</span>
  const subject = support ? 'Shotclock account support' : 'Shotclock access request'
  return <a className="underline underline-offset-4" href={mailHref(address, subject)}>{support ? 'Contact support' : 'Request access'}</a>
}

export function AppProviders({ children, accessEmail = '', support = { email: '', phone: '', hours: '' } }: { children: ReactNode; accessEmail?: string; support?: SupportContact }) {
  const address = /^[a-z0-9._+-]+@[a-z0-9.-]+$/i.test(accessEmail) ? accessEmail : ''
  const [store] = useState(makeStore)
  const queryClient = getQueryClient()
  useEffect(() => subscribeToCacheChanges(queryClient, () => window.location.reload()), [queryClient])
  useEffect(() => {
    const check = () => { void recheckAccess(queryClient) }
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) check() }
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', onShow)
    return () => {
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', onShow)
    }
  }, [queryClient])
  return <Provider store={store}><QueryClientProvider client={queryClient}><AccessEmail.Provider value={address}><Support.Provider value={support}>{children}</Support.Provider></AccessEmail.Provider></QueryClientProvider></Provider>
}
