# Player statistics browser checks

Temporarily mount `tests/fixtures/clock-recovery-preview.tsx` from `app/clock-preview/page.tsx`; do not ship that route. The fixture blocks unrelated league requests and stores only synthetic game data. API integrity is tested separately against disposable PostgreSQL with `node scripts/test-live-stats.cjs`.

Verified on 2026-12-02:

- 1440px desktop: selecting a player shows seven statistics, jersey and team; marking DNP disables recording; Played permits recording and preserves zero-stat appearances.
- Correct a home two-point basket into an away three-point basket for another player. Scores/player totals update together, the original entry is retained in expandable correction history, and changing teams clears the old player choice.
- 390px phone: all statistics and participation actions appear inline, selection clears after a stat when Keep player selected is off, with no horizontal page overflow.
- Jersey search finds the matching player and clears selection. Offline recording persists in the outbox and syncs once on reconnect.
- 320px phone: correction dialog fits without page overflow, receives keyboard focus, and Escape dismisses it.
- Known pre-existing limitation found during exploration: at 320px with the root font enlarged to 200%, the scorer's compact clock bar and clock header overflow. Normal 320px and 390px layouts pass. Clock layout changes are outside this statistics batch.

Reset only fixture keys when repeating: `shotclock:test:clock-server`, `shotclock:live-outbox:clock-recovery-fixture`, and `shotclock:clock-recovery:scorer:clock-recovery-fixture`. Never clear real game queues or the device ID.
