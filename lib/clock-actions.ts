import { clockRemaining, withPending, type ClockItem, type LiveState, type OutboxItem } from './live-scoring.ts'

export type ShotClockAction = { type: 'shot-toggle' | 'shot-visibility' } | { type: 'shot-reset'; preset: 'full' | 'short' } | { type: 'shot-set'; remainingMs: number }
export type ClockAction = ShotClockAction | { type: 'game-toggle' | 'game-start' | 'game-only' | 'game-pause' } | { type: 'game-set'; remainingMs: number }

// Resolve against the latest queue, not the last painted reading. Rapid taps, Space,
// and offline commands use one timeline and the same ownership checks on both screens.
export function appendClockAction(saved: LiveState | undefined, queue: OutboxItem[], device: string, action: ClockAction, at: string): OutboxItem[] {
  if (!saved || saved.status !== 'live') return queue
  const holder = saved.table?.mode === 'split' ? saved.table.clockOperator?.deviceId : saved.scorer?.deviceId
  if (holder !== device) return queue
  const view = withPending(saved, queue)
  const game = view.clock
  if (!game) return queue
  const shot = view.shotClock
  const now = Date.parse(at)
  const gameMs = Math.round(clockRemaining(game, Date.parse(game.serverTime), now))
  const shotMs = shot ? Math.round(clockRemaining(shot, Date.parse(shot.serverTime), now)) : 0
  const gameRunning = game.running && gameMs > 0
  const epoch = saved.table?.clockEpoch
  const gameCommand = (running: boolean, remainingMs = gameMs): ClockItem => ({ type: 'clock', running, remainingMs, at, epoch })
  const shotCommand = (running: boolean, remainingMs = shotMs, visible = shot!.visible): ClockItem => ({ type: 'shot-clock', commandId: crypto.randomUUID(), running, remainingMs, visible, at, epoch })
  const append = (...commands: ClockItem[]) => [...queue, ...commands]
  const type = action.type === 'game-toggle' ? gameRunning ? 'game-pause' : 'game-start' : action.type

  if (type === 'game-start' || type === 'game-only') {
    if (gameRunning || gameMs <= 0 || (type === 'game-start' && shot && shotMs <= 0)) return queue
    const commands = [gameCommand(true)]
    if (shot && type === 'game-start') commands.push(shotCommand(true))
    else if (shot?.running) commands.push(shotCommand(false))
    return append(...commands)
  }
  // The API and optimistic reducer both stop the shot clock on a game stop.
  if (type === 'game-pause') return game.running || shot?.running ? append(gameCommand(false)) : queue
  if (action.type === 'game-set') {
    if (gameRunning || !Number.isSafeInteger(action.remainingMs) || action.remainingMs < 0) return queue
    return append(gameCommand(false, action.remainingMs))
  }
  if (!shot) return queue
  if (action.type === 'shot-toggle') {
    if (!gameRunning || shotMs <= 0) return queue
    return append(shotCommand(!shot.running))
  }
  // Snapshots mark an expired shot clock stopped. Reset at zero is a new possession;
  // preserve an intentional pause only while there is still time on the shot clock.
  if (action.type === 'shot-reset') return append(shotCommand(gameRunning && (shot.running || shotMs <= 0), (action.preset === 'full' ? shot.fullSeconds : shot.shortSeconds) * 1000))
  if (action.type === 'shot-visibility') return append(shotCommand(gameRunning && shot.running && shotMs > 0, shotMs, !shot.visible))
  if (action.type === 'shot-set') {
    if ((shot.running && shotMs > 0) || !Number.isSafeInteger(action.remainingMs) || action.remainingMs < 0 || action.remainingMs > 120000) return queue
    return append(shotCommand(false, action.remainingMs))
  }
  return queue
}
