---
version: 1
slug: "components-scorekeeper-console-tsx"
primary_target: "components/scorekeeper-console.tsx"
related_targets: ["components/scoring-workspace.tsx","components/shot-clock-controls.tsx"]
---

# Surface brief: live scoring console

Scope: `/scorekeeping/games/[gameId]` live console (scheduled setup and completed box score keep their current screens). Mode: Operate.

Audience and job: one scorekeeper at the scorer's table on a landscape tablet runs both clocks and every player stat alone. The most important task is fast play entry: one tap on the player's row for points and fouls, two for anything else, then see the result confirmed. Constraints: Shotclock's current app look (neutral shadcn with the orange brand), shadcn components, offline queue, single owning device.

Build path: code-led, because this is an Operate surface. The project's recorded comp default covers landing and showcase pages.

Unresolved: none.

## Direction contract

THESIS: The scoreboard is also the game's story. Both rosters stay open side by side with the scoring buttons on every row, under a scoreboard whose centre charts the line score quarter by quarter. It refuses the category default of a lone score panel above a tabbed roster.

OWN-WORLD: Neutral zinc surfaces and white shadcn cards with 1px zinc borders. Shotclock orange #E67145 marks the home side and fresh confirmation. Slate #64748b marks the away side. Amber marks bonus and four fouls, red marks fouled out and a shot clock at zero. Inter with tabular numerals. Primary actions are near-black shadcn buttons.

STORY: The scorekeeper reads score, period and both clocks in one glance. They tap +2 on Nico Reyes's row, and the bar at the bottom confirms "Nico Reyes +2" with Undo while the row lights up.

FIRST VIEWPORT: Slim app bar (logo, Games link, sync, Box score). A scoreboard card: home name, fouls and score left, the Q1–Q4 line score centre, away mirrored right. When this device runs the clocks, a muted clock strip above it holds the game clock with Pause, the shot clock with Pause and resets, and End period at the right. Under it sit the two rosters. Each row holds the jersey, name, points and fouls, then +1/+2/+3 and a separated Foul. The name opens the player's totals and the other five statistics. Each roster header carries its team's Timeout. A bar fixed to the bottom holds the latest play, Undo and All plays. Below 768px one roster shows at a time under Home/Away tabs. Once the clock strip scrolls away, a compact bar keeps the score, both clocks and the shot-clock resets in reach.

FORM: Game flow header, position 7 of 7 on the ranked structure list, seed:eeed8a520ad5a671

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
