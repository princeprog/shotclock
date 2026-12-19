'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, type ComponentProps } from 'react'
import {
  ArrowLeftRightIcon, ArrowUpRightIcon, Building2Icon, CalendarDaysIcon, CalendarRangeIcon,
  ChartNoAxesColumnIcon, ClipboardListIcon, FileCheck2Icon, HistoryIcon, LayersIcon,
  LayoutDashboardIcon, ListChecksIcon, ListOrderedIcon, LogOutIcon, MapPinIcon,
  MoreVerticalIcon, TrophyIcon, UserCheckIcon, UserCogIcon, UsersIcon, UsersRoundIcon,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { useSignOut } from '@/components/session-actions'
import { ShotclockLogo } from '@/components/shotclock-logo'
import { useWorkspace } from '@/components/workspace-context'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from '@/components/ui/sidebar'
import type { AuthUser } from '@/lib/auth-server'
import { canManageStaff } from '@/lib/organization-management'
import { useOrganizationSetup } from '@/lib/use-organization-setup'

type Destination = {
  href: string
  label: string
  icon: LucideIcon
  nested?: string
  progress?: { done: number; total: number }
}

const leagueLinks: Destination[] = [
  { href: '/manage/leagues', label: 'Leagues', icon: TrophyIcon },
  { href: '/manage/seasons', label: 'Seasons', icon: CalendarRangeIcon },
  { href: '/manage/divisions', label: 'Divisions', icon: LayersIcon },
  { href: '/manage/teams', label: 'Teams & rosters', icon: UsersIcon, nested: '/manage/rosters/' },
  { href: '/manage/venues', label: 'Venues', icon: MapPinIcon },
]

const gameLinks: Destination[] = [
  { href: '/manage/games', label: 'Games', icon: CalendarDaysIcon, nested: '/manage/games/' },
  { href: '/manage/officials', label: 'Game officials', icon: UserCheckIcon },
  { href: '/manage/standings', label: 'Standings', icon: ListOrderedIcon },
  { href: '/manage/player-stats', label: 'Player statistics', icon: ChartNoAxesColumnIcon },
]

const compactLabel = 'min-w-0 flex-1 truncate group-data-[collapsible=icon]:hidden'

function NavigationGroup({ title, links }: { title?: string; links: Destination[] }) {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  if (!links.length) return null

  return (
    <SidebarGroup className="p-0">
      {title && (
        <SidebarGroupLabel className="h-9 px-2.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase md:h-[clamp(1.625rem,3.6dvh,2.25rem)] group-data-[collapsible=icon]:m-0 group-data-[collapsible=icon]:h-3 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:opacity-100">
          <span className="group-data-[collapsible=icon]:hidden">{title}</span>
          <span aria-hidden="true" className="hidden h-px w-4 bg-sidebar-border group-data-[collapsible=icon]:block" />
        </SidebarGroupLabel>
      )}
      <SidebarMenu aria-label={title} className="gap-0 [@media(min-height:54rem)]:gap-0.5">
        {links.map(({ href, label, icon: Icon, nested, progress }) => {
          const current = pathname === href ? 'page' : nested && pathname.startsWith(nested) ? 'location' : undefined
          const description = progress ? `${label}, ${progress.done} of ${progress.total} steps complete` : label
          return (
            <SidebarMenuItem key={href}>
              <SidebarMenuButton
                isActive={!!current}
                tooltip={description}
                className="h-11 gap-3 rounded-lg px-2.5 text-[15px] text-sidebar-foreground/85 md:h-[clamp(2rem,4.1dvh,2.5rem)] md:text-sm group-data-[collapsible=icon]:justify-center data-active:bg-[#E67145]/10 data-active:font-semibold data-active:text-[#A64320] dark:data-active:text-[#FFAE88] [&>svg]:size-[17px]"
                render={
                  <Link href={href} aria-label={description} aria-current={current} onNavigate={() => setOpenMobile(false)} />
                }
              >
                <Icon aria-hidden="true" className={current ? undefined : 'text-muted-foreground'} />
                <span className={compactLabel}>{label}</span>
                {progress && progress.total > 0 && (
                  <span aria-hidden="true" className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums group-data-[collapsible=icon]:hidden">
                    <span className="h-1 w-10 overflow-hidden rounded-full bg-sidebar-border">
                      <span className="block h-full rounded-full bg-[#E67145]" style={{ width: `${100 * progress.done / progress.total}%` }} />
                    </span>
                    {progress.done}/{progress.total}
                  </span>
                )}
              </SidebarMenuButton>
            </SidebarMenuItem>
          )
        })}
      </SidebarMenu>
    </SidebarGroup>
  )
}

function OrganizerNavigation() {
  const { organization } = useWorkspace()
  const { view: setup } = useOrganizationSetup()
  const pathname = usePathname()
  const { openMobile, state, setOpenMobile } = useSidebar()
  const content = useRef<HTMLDivElement>(null)
  const home: Destination[] = [{ href: '/', label: 'Overview', icon: LayoutDashboardIcon }]
  if (setup?.active) home.unshift({ href: '/setup', label: 'Setup', icon: ListChecksIcon, progress: setup })

  const management: Destination[] = []
  if (organization?.role === 'owner' || organization?.role === 'admin') {
    if (canManageStaff(organization)) management.push({ href: '/manage/staff', label: 'Staff', icon: UsersRoundIcon })
    management.push(
      { href: '/manage/consent', label: 'Player consent', icon: FileCheck2Icon },
      { href: '/manage/activity', label: 'Activity', icon: HistoryIcon },
    )
  }

  // On short screens, reveal the current section without moving focus away from the drawer controls.
  useEffect(() => {
    content.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [pathname, openMobile, state, setup?.active, organization?.role])

  return (
    <nav aria-label="Organizer" className="flex min-h-0 flex-1 flex-col">
      <SidebarContent ref={content} className="gap-0.5 overflow-x-hidden overscroll-contain px-3 py-0.5 md:gap-0 md:px-2 group-data-[collapsible=icon]:overflow-y-auto">
        <NavigationGroup links={home} />
        <NavigationGroup title="League" links={leagueLinks} />
        <NavigationGroup title="Games & results" links={gameLinks} />
        <NavigationGroup title="Organization" links={management} />
      </SidebarContent>
      <SidebarMenu className="shrink-0 px-3 py-2 md:px-2">
        <SidebarMenuItem>
          <SidebarMenuButton
            tooltip="Scorekeeping"
            className="h-11 gap-3 rounded-lg border border-sidebar-border bg-background px-2.5 font-medium md:h-9 group-data-[collapsible=icon]:justify-center"
            render={<Link href="/scorekeeping" aria-label="Scorekeeping" onNavigate={() => setOpenMobile(false)} />}
          >
            <ClipboardListIcon aria-hidden="true" />
            <span className={compactLabel}>Scorekeeping</span>
            <ArrowUpRightIcon aria-hidden="true" className="text-muted-foreground group-data-[collapsible=icon]:hidden" />
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </nav>
  )
}

function OrganizationSwitcher() {
  const { organization, organizations } = useWorkspace()
  const title = organizations.isLoading ? 'Loading organization…'
    : organizations.isError ? 'Organization unavailable'
    : organization?.name ?? 'Choose organization'
  const access = organization?.role === 'owner' ? 'Owner' : 'Admin'

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          size="lg"
          tooltip={organization ? `Manage organizations · ${title}` : title}
          className="h-13 gap-2.5 rounded-lg border border-sidebar-border bg-background px-2.5 md:h-12 group-data-[collapsible=icon]:justify-center"
          render={<Link href="/organizations?manage=1" aria-label={organization ? `Manage organizations, current organization ${organization.name}` : 'Choose organization'} />}
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground group-data-[collapsible=icon]:bg-transparent">
            <Building2Icon aria-hidden="true" />
          </span>
          <span className="grid min-w-0 flex-1 gap-0.5 text-left group-data-[collapsible=icon]:hidden">
            <span className="truncate font-medium" title={title}>{title}</span>
            {organization && <span className="text-xs text-muted-foreground">{access}</span>}
          </span>
          <ArrowLeftRightIcon aria-hidden="true" className="text-muted-foreground group-data-[collapsible=icon]:hidden" />
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

function AccountMenu({ user }: { user: AuthUser }) {
  const { isMobile, state } = useSidebar()
  const { signOut, pending, error } = useSignOut()
  const name = user.name?.trim()
  const initials = (name || user.email).split(/\s+/).filter(Boolean).slice(0, 2)
    .map(part => Array.from(part)[0]).join('').toUpperCase()
  const label = `Account menu for ${name || user.email}`

  useEffect(() => {
    if (error && state === 'collapsed' && !isMobile) toast.error(error)
  }, [error, state, isMobile])

  const identity = (
    <>
      <Avatar>
        <AvatarFallback className="bg-[#E67145]/10 text-xs font-semibold text-[#A64320] dark:text-[#FFAE88]">{initials}</AvatarFallback>
      </Avatar>
      <span className="grid min-w-0 flex-1 gap-0.5 text-left group-data-[collapsible=icon]:hidden">
        <span className="truncate text-sm font-medium" title={name || undefined}>{name || 'Account'}</span>
        <span className="truncate text-xs font-normal text-muted-foreground" title={user.email}>{pending ? 'Signing out…' : user.email}</span>
      </span>
    </>
  )

  return (
    <SidebarFooter className="shrink-0 border-t border-sidebar-border px-3 py-2 md:px-2 md:py-1">
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<SidebarMenuButton size="lg" className="gap-2.5 rounded-lg group-data-[collapsible=icon]:justify-center" disabled={pending} aria-label={label} title={state === 'collapsed' && !isMobile ? label : undefined} />}
            >
              {identity}
              <MoreVerticalIcon aria-hidden="true" className="text-muted-foreground group-data-[collapsible=icon]:hidden" />
            </DropdownMenuTrigger>
            <DropdownMenuContent side={isMobile ? 'top' : 'right'} align="end" sideOffset={8} className="w-60">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="flex min-w-0 items-center gap-2 px-2 py-2">{identity}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem render={<Link href="/account" />}><UserCogIcon />Account settings</DropdownMenuItem>
                <DropdownMenuItem disabled={pending} onClick={() => void signOut()}><LogOutIcon />Sign out</DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
      {error && <p role="alert" className="px-2 text-xs text-destructive group-data-[collapsible=icon]:sr-only">{error}</p>}
    </SidebarFooter>
  )
}

export function AppSidebar({ user, ...props }: ComponentProps<typeof Sidebar> & { user: AuthUser }) {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  useEffect(() => { setOpenMobile(false) }, [pathname, setOpenMobile])

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="shrink-0 gap-2 overflow-hidden px-3 pt-3 pb-2 md:px-2 md:pt-1">
        <div className="flex h-10 items-center px-1 max-md:pe-12 group-data-[collapsible=icon]:px-0">
          <Link href="/" aria-label="Shotclock overview" className="flex overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-ring" onNavigate={() => setOpenMobile(false)}>
            <ShotclockLogo compactInSidebar />
          </Link>
        </div>
        <OrganizationSwitcher />
      </SidebarHeader>
      <OrganizerNavigation />
      <AccountMenu user={user} />
    </Sidebar>
  )
}
