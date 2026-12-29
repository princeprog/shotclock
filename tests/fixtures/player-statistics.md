# Statistics-only browser checks

Temporarily mount `tests/fixtures/statistics-preview.tsx` from `app/stats-preview/page.tsx`; never ship that route. The fixture intercepts game requests and blocks other league requests. API integrity is tested separately with `node scripts/test-live-stats.cjs` against disposable PostgreSQL.

Verified 2026-12-03:
- Desktop: selected a player and recorded +2; scoreboard/player totals updated with clockMs null and no clock controls.
- 390px and 320px at normal text size: no horizontal page overflow.
- Offline +3 persisted in the queue; reconnect synced it once, yielding 5 points from two plays and an empty queue.
- Existing limitation: 320px with 200% root font overflows navigation and roster headers/tables; the statistics layout at this extreme needs a separate accessibility pass.

Regression scenarios covered by automated tests include who played, corrections, undo, period advancement, legacy running/split games, null timestamps and migration of mixed offline queues.

Reset only synthetic keys `shotclock:test:stats-server` and `shotclock:live-outbox:test-scorer:statistics-fixture`. Never clear real game queues or the device ID.

Quarter-review checks (2026-12-03): reviewed the 1280px dialog and 390px layout; Back to scoring receives initial focus; going offline while open disables confirmation; reconnecting and confirming sends one period request, advances Q1 to Q2, preserves the score and resets team fouls. Unit tests cover regulation, final results, ties, repeated overtime, halves and custom periods.

Tracker redesign checks (2026-12-03): inspected the selected-player desktop layout at 1440px and light/mobile layout at 390px. Mobile +2 updated the stored score, the Participation disclosure opened, and DNP remained disabled for a player with existing statistics. No page overflow at 390px. Changed-file lint and 16 scoring/period tests passed.

Long-roster mobile verification (2026-12-03): injected 30 synthetic players per team into window.statsTest.state, incremented version and allowed polling to refresh. At 390px, one team was visible, the roster was 380px tall against 1957px of rows, and there was no horizontal overflow. Selected player #20 after scrolling 1200px, recorded +2, and closed the dialog; that player's points updated and the list retained its position. Escape returned focus to the player button. At 320×640 the dialog stayed within 92dvh and scrolled internally without page overflow. Resizing to 1280px restored both desktop rosters. Changed-file lint and all 16 scoring/period tests passed.

One-tap scoring (2026-12-29): the checks above describe the earlier select-then-record layout. The current layout is covered by `node --test tests/scoring-console.browser.mjs`, which needs no route or server: one tap for points and fouls, double taps, the player dialog, keyboard use, fouling out and undo, offline replay, All plays, the who-played checklist, game setup, and 15-player rosters from 320px to 1440px in light and dark.
