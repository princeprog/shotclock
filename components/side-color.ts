export type Side = 'home' | 'away'

// Shotclock orange marks the home side, slate the away side, in the scoreboard, the line score and the rosters.
// The fallbacks keep the jersey badge readable if the console stylesheet has not loaded yet.
export const sideColor: Record<Side, string> = { home: 'bg-(--home,#e67145)', away: 'bg-(--away,#64748b)' }
