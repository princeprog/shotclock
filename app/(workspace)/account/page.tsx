import { AccountSettings } from '@/components/account-settings'

export default function AccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 p-4 md:p-8">
      <div className="flex flex-col gap-1"><h1 className="text-2xl font-semibold tracking-tight">Account settings</h1><p className="text-sm text-muted-foreground">Your profile, sign-in, access and privacy.</p></div>
      <AccountSettings />
    </main>
  )
}

