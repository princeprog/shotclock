# Browser regression fixture

Layout verification (2026-12-02): the open operator design was checked at 320px, 390px, 1024px and 1280px in light/dark themes, including 200% root text at 320px with no horizontal overflow. Shared actions are at least 64px (80px on the full desktop layout), shot actions at least 48px (64px on desktop), and utility actions at least 44px. Verified linked start, independent shot pause, pause-both, game-only start, visibility, sound, review dialog, Space and overlay guarding, zero-shot blocking, stopped resets, no-shot games, long team names and ownership takeover. The scorer retains its compact panels. Tests use synthetic responses and do not modify a real game.

`clock-recovery-preview.tsx` mounts the real scorer/operator screens and intercepts league requests for one synthetic game. It never calls the game API. It exercises the real query cache, outbox, timers, controls and localStorage without needing a test account or modifying a real game.

Temporarily create `app/clock-preview/page.tsx` with:

```tsx
export { default } from '@/tests/fixtures/clock-recovery-preview'
```

Start the Next development server and open `/clock-preview` for the scorer or `/clock-preview?role=clock` for the operator. Remove the temporary route after testing; do not commit or deploy it. Reset the fixture storage before switching roles.

The browser exposes `window.clockTest`:

- `online(false)` / `online(true)` simulate offline/reconnect events and request failures.
- `failure = 503` simulates retryable errors; `failure = 400` simulates rejected commands; `failure = 0` restores the server.
- `delay = 11000` exceeds the real ten-second request timeout; restore with `delay = 0`.
- `takeover()` changes the ownership epoch and clock operator. Polling delivers it to the screen.
- `state` is the fake server state; increment `state.version` after changing it. `now()` is its wall-clock-independent time.
- `requests` records requests and command bodies. Set it to `[]` before a scenario.

Verified scenarios (2026-12-02, Orca Chromium):

| Scenario | Steps and expected result |
| --- | --- |
| Offline refresh/reconnect | Go offline; Start game, Pause game, Start game. Five commands persist synchronously in order. Reload (fixture reconnects): five writes drain the queue; both clocks run with their preserved readings. |
| Temporary failure plus queue edit | Set 503; pause then start while retry waits. Both commands stay queued; restoring the server drains them without another click. |
| Request timeout | Set delay to 11000; pause. After ten seconds the command remains queued and connection is unconfirmed. Restore delay to zero; retry saves it. |
| Rejection recovery | Set 400 and pause, then restore the server. Dependent clock commands are discarded; Check the clocks persists across reload. |
| Venue correction | Review clocks, pause, enter 2m12.3s and 14.2s, Apply correction. Server receives 132300ms and 14200ms, stopped. Warning remains until Clocks match venue. |
| Device clock change | While running, temporarily override `Date.now` by +1 hour. Countdown advances normally; a recovery notice appears and a new request calibrates time. Always restore `Date.now`. |
| Expiration | Set a stopped clock to 350ms, increment version, wait for the next poll, then start. Exactly one zero-stop follows the start; it uses the expiration timestamp, not the next repaint. |
| Takeover while retrying | On the operator screen set 503, Start game, then takeover and restore the server. Both stale commands are removed; the warning persists, controls require the new owner, and fresh server confirmation permits venue acknowledgement. |
| Layout/accessibility | Review dialog fits 390×844 and 1024×768; labeled tenths fields, visible focus, native buttons, 44px review actions. Changing sync age/countdown is not announced every tick. |

Unit tests cover stale response ordering, lowest-delay monotonic anchors, wake calibration with a request already in flight, wall time changes, queued command replay, epoch filtering, late acknowledgements and durable recovery. Physical OS sleep and real venue network latency still need device testing; the fixture simulates failures rather than testing the server protocol.

Cleanup only these synthetic keys (leave the real device ID and other games alone):

```js
for (const key of [
  'shotclock:test:clock-server',
  'shotclock:live-outbox:clock-recovery-fixture',
  'shotclock:clock-outbox:clock-recovery-fixture',
  'shotclock:clock-recovery:scorer:clock-recovery-fixture',
  'shotclock:clock-recovery:clock:clock-recovery-fixture',
]) localStorage.removeItem(key)
```

Linked-control browser checks (2026-12-02): primary Start and Space start both on the scorer and operator screens; Pause stops both; a stopped-game reset remains stopped; game-only start leaves the shot clock paused; shot-only pause/reset leaves the game running; zero shot blocks linked start but permits explicit game-only start; resetting zero while the game runs starts the new possession; period expiration stops both. Mobile scorer layout checked at 390×844. All checks use the synthetic server, not a real game.

Reference fidelity pass (2026-12-02): compared the operator at 1586x992 with the approved image, and at 1876x937 with recovery active. Verified full-width scale, large readings, status dot, header settings gear, compact recovery notice, persistent footer review, and light/dark colors. Both review triggers retain the complete recovery reason and block confirmation offline. Linked start/pause, game-only start and scoreboard visibility pass; the header Popover still exposes shot corrections and scorer status. At 320px with 200% text the page has no horizontal overflow. Full unit suite: 203 passed, 6 existing skips. Changed-file lint and layout scan pass.
