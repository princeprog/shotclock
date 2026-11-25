import { redirect } from 'next/navigation'

// The shot-clock operator screen became the clock operator screen, which runs both clocks.
export default async function ShotClockPage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params
  redirect(/^[0-9a-f-]{36}$/i.test(gameId) ? `/scorekeeping/games/${gameId}/clock` : '/scorekeeping')
}
