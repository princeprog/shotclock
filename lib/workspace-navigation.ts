const sectionTitles = {
  leagues: 'Leagues',
  seasons: 'Seasons',
  divisions: 'Divisions',
  teams: 'Teams & rosters',
  venues: 'Venues',
  officials: 'Game officials',
  games: 'Games',
  standings: 'Standings',
}

export type Section = 'dashboard' | keyof typeof sectionTitles

export function isManagementSection(section: string): section is keyof typeof sectionTitles {
  return Object.hasOwn(sectionTitles, section)
}

export function workspaceTitle(pathname: string) {
  if (pathname === '/account') return 'Account'
  if (pathname === '/setup') return 'Setup'
  if (pathname === '/manage/staff') return 'Staff'
  if (pathname === '/manage/activity') return 'Activity'
  if (pathname === '/manage/player-stats') return 'Player statistics'
  if (pathname === '/manage/consent') return 'Player consent'
  if (pathname === '/manage/games/generate') return 'Generate schedule'
  if (pathname.startsWith('/manage/rosters/')) return 'Team roster'
  const section = pathname.split('/')[2]
  return isManagementSection(section) ? sectionTitles[section] : 'Overview'
}
