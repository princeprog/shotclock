# Statistics-only browser checks

Temporarily mount `tests/fixtures/statistics-preview.tsx` from `app/stats-preview/page.tsx`; never ship that route. The fixture intercepts game requests and blocks other league requests. API integrity is tested separately with `node scripts/test-live-stats.cjs` against disposable PostgreSQL.

Verified 2026-12-03:
- Desktop: selected a player and recorded +2; scoreboard/player totals updated with clockMs null and no clock controls.
- 390px and 320px at normal text size: no horizontal page overflow.
- Offline +3 persisted in the queue; reconnect synced it once, yielding 5 points from two plays and an empty queue.
- Existing limitation: 320px with 200% root font overflows navigation and roster headers/tables; the statistics layout at this extreme needs a separate accessibility pass.

Regression scenarios covered by automated tests include participation, corrections, undo, period advancement, legacy running/split games, null timestamps and migration of mixed offline queues.

Reset only synthetic keys `shotclock:test:stats-server` and `shotclock:live-outbox:statistics-fixture`. Never clear real game queues or the device ID.

Quarter-review checks (2026-12-03): reviewed the 1280px dialog and 390px layout; Back to scoring receives initial focus; going offline while open disables confirmation; reconnecting and confirming sends one period request, advances Q1 to Q2, preserves the score and resets team fouls. Unit tests cover regulation, final results, ties, repeated overtime, halves and custom periods.

Tracker redesign checks (2026-12-03): inspected the selected-player desktop layout at 1440px and light/mobile layout at 390px. Mobile +2 updated the stored score, the Participation disclosure opened, and DNP remained disabled for a player with existing statistics. No page overflow at 390px. Changed-file lint and 16 scoring/period tests passed.
