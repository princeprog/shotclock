import { Button } from '@/components/ui/button'
import { nudgeClock } from '@/lib/clock-controls'

export function ClockNudges({ value, max, disabled = false, onChange }: {
  value: number | null; max: number; disabled?: boolean; onChange: (ms: number) => void
}) {
  return <div role="group" aria-label="Fine clock adjustment" className="grid grid-cols-4 gap-2">
    {[-1000, -100, 100, 1000].map((delta) => <Button key={delta} type="button" variant="outline" className="min-h-11 px-2 tabular-nums"
      disabled={disabled || value === null || (delta < 0 ? value <= 0 : value >= max)}
      aria-label={`${delta < 0 ? 'Subtract' : 'Add'} ${Math.abs(delta) / 1000} seconds`}
      onClick={() => { if (value !== null) onChange(nudgeClock(value, delta, max)) }}>
      {delta < 0 ? '−' : '+'}{Math.abs(delta) / 1000}s
    </Button>)}
  </div>
}
