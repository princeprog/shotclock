"use client";

import { useEffect, useEffectEvent, useImperativeHandle, useState, type ReactNode, type Ref } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  Volume2Icon,
  TimerIcon,
  EyeIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  MegaphoneIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { VenueDisplays } from "@/components/venue-displays";
import { ConsoleHelp } from "@/components/console-help";
import { ReportProblem } from "@/components/feedback-dialog";
import { deviceId, periodLabel, type LiveView } from "@/lib/live-scoring";
import { liveRequest } from "@/lib/live-request";
import styles from "./clock-console.module.css";
import { clockIndicators, clockText } from "@/lib/clock-queue";
import { useLiveUpdates, useVenueClock } from "@/lib/use-venue-clock";
import { useWakeLock } from "@/lib/use-wake-lock";
import type { Action } from "@/lib/timers";

export type TimeoutPreview = {
  version: number; home: number; away: number; active: boolean; timer: boolean; unsynced: number;
};
export type TimeoutControl = { charge: (teamId: string) => string | false };
type PanelProps = {
  game: LiveView;
  user: string;
  device: string;
  compact?: boolean;
  timeoutControl?: Ref<TimeoutControl>;
  onTimeoutPreview?: (value: TimeoutPreview) => void;
  onWithdraw?: () => void;
  /** Full console only: page links for the top bar and a connection banner shown under it. */
  links?: ReactNode;
  banner?: ReactNode;
};
type Controller = ReturnType<typeof useVenueClock>;
const compactAction =
  "min-h-11 min-w-0 px-1 transition-none active:not-aria-[haspopup]:translate-y-0";
const label =
  "text-xs font-bold tracking-[.14em] uppercase text-muted-foreground";

export function ClockConsole({
  gameId,
  userId,
}: {
  gameId: string;
  userId: string;
}) {
  const client = useQueryClient();
  const [device] = useState(() => deviceId());
  const path = "games/" + gameId + "/live";
  const query = useQuery({
    queryKey: ["league", path, userId],
    queryFn: () => liveRequest(path, client, userId),
    refetchOnMount: "always",
    refetchInterval: 5000,
    retry: false,
  });
  const game = query.isFetchedAfterMount ? query.data : undefined;
  useLiveUpdates(gameId, userId, game?.status === "live");
  useWakeLock(game?.status === "live");
  if (game?.permissions?.clock === false) redirect("/scorekeeping?access=changed");
  const links = (
    <>
      {game && game.permissions?.score !== false && <Button
        size="sm"
        variant="outline"
        nativeButton={false}
        render={<Link href={"/scorekeeping/games/" + gameId} />}
      >
        Statistics
      </Button>}
      {game?.status === "live" && game.timingAvailable && game.permissions?.displays !== false && (
        <VenueDisplays gameId={gameId} />
      )}
      <ConsoleHelp guide="clock-control" size="sm" footer={<ReportProblem userId={userId} />} />
    </>
  );
  const banner = query.isError && (
    <p role="alert" className={styles.banner}>
      Connection interrupted. Check the venue time when you reconnect.
    </p>
  );
  return (
    // The console is always dark, like the venue board, whatever theme the rest of the app uses.
    <main className={"dark " + styles.page}>
      <div className={styles.body}>
        {game?.status === "live" && game.timing ? (
          <ClockPanel game={game} user={userId} device={device} links={links} banner={banner} />
        ) : (
          <>
            <header className={styles.topbar}>
              <BackLink />
              <div className={styles.titles}>
                <h1>Clock control</h1>
              </div>
              <div className={styles.links}>{links}</div>
            </header>
            {banner}
            <p role="status" className={styles.message}>
              {!game
                ? query.isError
                  ? "Unable to verify access."
                  : "Checking clock control…"
                : game.status === "scheduled"
                  ? "Waiting for the scorer to start the game."
                  : game.status === "completed"
                    ? "Game finished."
                    : "Statistics only. No clock assigned."}
            </p>
          </>
        )}
      </div>
    </main>
  );
}

function BackLink() {
  return (
    <Link className={styles.back} href="/scorekeeping">
      <ArrowLeftIcon size={18} aria-hidden="true" />
      <span className="max-sm:sr-only">Games</span>
    </Link>
  );
}

function Adjustment({
  clock,
  shot = false,
}: {
  clock: Controller;
  shot?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const limit = shot ? clock.state.shot!.full : clock.state.periodMs;
  const current = shot ? clock.current.shot! : clock.current.game;
  const [ms, setMs] = useState(0);
  const disabled = shot
    ? !!clock.state.shot?.since && !!current && clock.running
    : clock.running;
  const change = (value: number) =>
    setMs(Math.max(0, Math.min(limit, Math.round(value))));
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) setMs(Math.ceil(current / 100) * 100);
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className={styles.adjust}
            disabled={disabled}
            aria-label={"Adjust " + (shot ? "shot" : "game") + " time"}
          />
        }
      >
        <SlidersHorizontalIcon />
        <span className={styles.adjustLabel}>Adjust time</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust {shot ? "shot" : "game"} clock</DialogTitle>
          <DialogDescription>
            Enter the time remaining on the venue clock.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5 [&_button]:min-h-11"
          onSubmit={(e) => {
            e.preventDefault();
            if (disabled) return;
            clock.send(shot ? "setShot" : "setGame", ms);
            setOpen(false);
          }}
        >
          <div className="flex gap-3">
            {(
              [
                ["Minutes", 60000, 30],
                ["Seconds", 1000, 59],
                ["Tenths", 100, 9],
              ] as const
            ).map(([name, scale, max]) => {
              const value = Math.floor(ms / scale) % (max + 1);
              return (
                <label className="min-w-0 flex-1 text-sm" key={name}>
                  {name}
                  <input
                    required
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={max}
                    value={value}
                    className="mt-2 w-full rounded-md border p-2 text-xl"
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      change(ms + (Number(e.target.value) - value) * scale)
                    }
                  />
                </label>
              );
            })}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[-10, -1, 1, 10].map((n) => (
              <Button
                key={n}
                type="button"
                variant="outline"
                onClick={() => change(ms + n * 1000)}
              >
                {n > 0 ? "+" : ""}
                {n}s
              </Button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={disabled}>
              Apply time
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Short saves should not flash a different message on every tap.
function PendingClockStatus({
  count,
  ownership,
}: {
  count: number;
  ownership: string;
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 500);
    return () => window.clearTimeout(timer);
  }, []);
  return slow ? count + " pending" : ownership;
}

export function ClockPanel({ game, user, device, compact, links, banner, timeoutControl, onTimeoutPreview, onWithdraw }: PanelProps) {
  const c = useVenueClock(game, user, device);
  const { state, current, mine, running, send } = c;
  const shot = state.shot;
  const timeout = !!current.timeout;
  const active = mine && !c.blocked && !c.busy;
  const linked = c.linkedTimeout;
  const pending = linked?.status === "pending";
  const charged = linked?.status === "active" && timeout;
  const team = linked && game[linked.side].name;
  const { home, away } = c.charges;
  const unsynced = c.pending;
  // The clock queue has one writer. Let the roster buttons submit to it without
  // re-rendering both rosters on every tick or writing a second statistics play.
  useImperativeHandle(timeoutControl, () => ({
    charge: (teamId: string) => send("chargeTimeout", undefined, teamId),
  }));
  useEffect(() => {
    onTimeoutPreview?.({ version: game.version, home, away, active: charged, timer: timeout, unsynced });
  }, [onTimeoutPreview, game.version, home, away, charged, timeout, unsynced]);
  const indicators = clockIndicators(state, current);
  const canStart = !timeout && !!current.game;
  const toggle = () => send(running ? "pause" : "start");
  const onShortcut = useEffectEvent((e: KeyboardEvent) => {
    if (!active) return;
    if (
      e.defaultPrevented ||
      e.isComposing ||
      !e.key ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      document.querySelector(
        '[role="dialog"],[role="alertdialog"],dialog[open]',
      )
    )
      return;
    if (
      e.target instanceof Element &&
      e.target.closest("input,select,textarea,[contenteditable=true]")
    )
      return;
    // Space remains reserved when Start is disabled. It must never fire the last reset.
    if (e.key === " " && !canStart) {
      e.preventDefault();
      return;
    }
    const shortcuts: Record<string, Action | undefined> = {
      " ": running ? "pause" : "start",
      f: shot ? "full" : undefined,
      r: shot ? "short" : undefined,
      s:
        shot && current.shot
          ? shot.armed
            ? "holdShot"
            : "resumeShot"
          : undefined,
      t: timeout || pending ? undefined : "timeout",
      b: c.sound ? "buzz" : undefined,
      arrowleft: "home",
      arrowright: "away",
    };
    const action = shortcuts[e.key.toLowerCase()];
    if (action) {
      e.preventDefault();
      if (!e.repeat) send(action);
    }
  });
  useEffect(() => {
    if (compact || !active) return;
    const handle = (event: KeyboardEvent) => onShortcut(event);
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [active, compact]);
  const ownership = c.owns
    ? mine
      ? "You control the clocks"
      : "Controlled in another tab"
    : state.operator
      ? (compact ? "" : "Controlled by ") + state.operator.name
      : "Clock unclaimed";
  const offline = !c.connected || (state.operatorOffline && !mine);
  const status = (
    <span className="text-xs font-medium" role="status">
      {state.operatorOffline && !mine ? (
        "Operator offline · check venue time"
      ) : !c.connected ? (
        "Offline · local timing"
      ) : c.pending ? (
        compact && mine ? (
          <PendingClockStatus count={c.pending} ownership={ownership} />
        ) : (
          c.pending + " pending"
        )
      ) : (
        ownership
      )}
    </span>
  );
  const alerts = (
    <>
      {c.warning && <p role="alert">{c.warning}</p>}
      {c.blocked && (
        <div
          className="rounded-lg bg-amber-100 p-3 text-sm text-amber-950"
          role="alert"
        >
          {c.blocked}{" "}
          <button
            type="button"
            className="font-bold underline"
            onClick={c.resolve}
          >
            Review and use server time
          </button>
        </div>
      )}
    </>
  );
  const play = (
    <Button
      disabled={!active || !canStart}
      className={
        compact
          ? compactAction +
            " " +
            (running
              ? "bg-amber-400 text-black hover:bg-amber-300"
              : "bg-emerald-700 text-white hover:bg-emerald-800")
          : styles.play
      }
      data-running={running}
      aria-keyshortcuts={compact ? undefined : "Space"}
      onClick={toggle}
    >
      {running ? (
        <PauseIcon fill="currentColor" />
      ) : (
        <PlayIcon fill="currentColor" />
      )}
      {running ? "Pause" : "Start"}
      {!compact && <kbd aria-hidden="true">Space</kbd>}
    </Button>
  );
  const resets =
    shot &&
    (["full", "short"] as const).map((kind) => (
      <Button
        key={kind}
        disabled={!active}
        className={compact ? compactAction : styles.reset}
        aria-keyshortcuts={compact ? undefined : kind === "full" ? "F" : "R"}
        variant="secondary"
        onClick={() => send(kind)}
      >
        <span>Reset</span> {shot[kind] / 1000}
        {!compact && (
          <kbd aria-hidden="true">{kind === "full" ? "F" : "R"}</kbd>
        )}
      </Button>
    ));
  const shotActions = shot && (
    <>
      <Button
        className={compact ? compactAction : undefined}
        variant="outline"
        disabled={!active || !current.shot}
        aria-keyshortcuts={compact ? undefined : "S"}
        onClick={() => send(shot.armed ? "holdShot" : "resumeShot")}
      >
        {!compact && (shot.armed ? <PauseIcon /> : <PlayIcon />)}
        {shot.armed ? "Hold shot" : "Resume shot"}
        {!compact && <kbd aria-hidden="true">S</kbd>}
      </Button>
      <Button
        className={compact ? compactAction : undefined}
        variant="outline"
        disabled={!active}
        title="Reset the shot clock and wait for Resume shot"
        onClick={() => send("resetAndHold")}
      >
        Reset &amp; hold {shot.full / 1000}
      </Button>
    </>
  );
  const timeoutName = (
    <span role="status" className="min-w-0 wrap-anywhere">
      {pending ? `${team} requested a timeout` : charged ? `${team} timeout` : null}
    </span>
  );
  const decision = pending && active && (
    <>
      <Button type="button" className={compact ? compactAction : styles.timeoutButton} onClick={() => send("confirmTimeout")}>
        {timeout ? "Confirm & link" : "Confirm & start"}
      </Button>
      <Button type="button" variant="outline" className={compact ? compactAction : styles.quiet} onClick={() => send("declineTimeout")}>
        Decline
      </Button>
    </>
  );
  const withdraw = pending && onWithdraw && (
    <Button type="button" variant="outline" className={compactAction} onClick={onWithdraw}>Withdraw request</Button>
  );
  // A scorer who doesn't run the clocks sees none of them, only a timeout they are part of or a clock problem to settle.
  if (compact && !c.owns)
    return timeout || pending || c.warning || c.blocked ? (
      <section
        aria-label="Timeout"
        className="flex flex-wrap items-center justify-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm font-medium"
      >
        {timeoutName}
        {timeout && <strong role="timer" aria-label="Timeout clock" className="tabular-nums">{!charged && "Timeout "}{clockText(current.timeout!)}</strong>}
        {withdraw}
        {alerts}
      </section>
    ) : null;
  if (compact)
    return (
      <section
        aria-label="Live clocks"
        className="flex flex-wrap items-center justify-center gap-3 rounded-xl border bg-card px-3 py-2"
      >
        {/* Wrap whole groups so changing digits and sync messages never move a tap target. */}
        <div className="flex max-w-full items-center gap-2 text-center tabular-nums">
          <div className="w-20 shrink-0">
            <span className={label}>{indicators.game}</span>
            <strong
              role="timer"
              aria-label="Game clock"
              className="block text-2xl"
            >
              {clockText(current.game)}
            </strong>
          </div>
          {shot?.visible && (
            <span className="w-20 shrink-0 font-bold text-orange-600">
              Shot {clockText(current.shot!, true)}
              {(indicators.shot === "Held" ||
                indicators.shot === "Expired") && (
                <span className="block text-xs">{indicators.shot}</span>
              )}
            </span>
          )}
          <div className="flex w-36 min-w-0 flex-col wrap-anywhere">
            {timeout && <strong>Timeout {clockText(current.timeout!)}</strong>}
            {status}
          </div>
        </div>
        {mine && (
          <div
            className={`grid max-w-full grid-flow-col auto-cols-fr gap-2 ${shot ? "w-72" : "w-24"}`}
          >
            {play}
            {resets}
          </div>
        )}
        {mine && shot && (
          <div className="grid w-72 max-w-full grid-cols-2 gap-2">
            {shotActions}
          </div>
        )}
        {game.permissions?.clock !== false && <div className="flex max-w-full flex-wrap justify-center gap-2">
          {mine && (
            <Button
              className="min-h-11 w-30 px-1"
              variant="outline"
              disabled={c.sound}
              onClick={c.enable}
            >
              {c.sound ? "Sound enabled" : "Enable sound"}
            </Button>
          )}
          <Button
            className="min-h-11"
            variant="outline"
            nativeButton={false}
            render={
              <Link href={"/scorekeeping/games/" + game.gameId + "/clock"} />
            }
          >
            Clock control
          </Button>
        </div>}
        {(timeout || pending) && (
          <div className="flex w-full flex-wrap items-center justify-center gap-2 border-t pt-2 text-sm font-medium">
            {timeoutName}
            {decision}
            {withdraw}
            {timeout && active && !pending && <>
              <Button type="button" variant="outline" className={compactAction} onClick={() => send(state.timeout?.since == null ? "resumeTimeout" : "holdTimeout")}>
                {state.timeout?.since == null ? "Resume timeout" : "Pause timeout"}
              </Button>
              <Button type="button" variant="outline" className={compactAction} onClick={() => send("cancelTimeout")}>End timeout</Button>
            </>}
          </div>
        )}
        {alerts}
      </section>
    );
  const pill = (value: string | null) => value && (
    <span className={styles.pill} role="status" data-state={value}>
      {value}
    </span>
  );
  const possession = state.possession;
  return (
    <section className={styles.console} aria-labelledby="clock-control-title">
      <header className={styles.topbar}>
        <BackLink />
        <div className={styles.titles}>
          <h1 id="clock-control-title">Clock control</h1>
          <p>
            {game.leagueName} · {game.divisionName}
          </p>
        </div>
        <div className={styles.control}>
          <span
            className={styles.ownership}
            data-tone={offline ? "warning" : mine ? "mine" : undefined}
          >
            <TimerIcon size={15} aria-hidden="true" />
            {status}
          </span>
          {mine && (
            <Button size="sm" variant="outline" disabled={c.sound} onClick={c.enable}>
              <Volume2Icon />
              {c.sound ? "Sound on" : "Enable sound"}
            </Button>
          )}
          {!c.owns ? (
            <Button
              size="sm"
              disabled={!!c.pending || c.busy}
              onClick={() => void c.control("claim")}
            >
              {state.operator ? "Take over clock" : "Claim clock control"}
            </Button>
          ) : (
            mine && (
              <Button
                size="sm"
                variant="outline"
                disabled={!!c.pending || c.busy || running || timeout}
                onClick={() => void c.control("release")}
              >
                Release control
              </Button>
            )
          )}
        </div>
        <div className={styles.links}>{links}</div>
      </header>
      {banner}
      {(c.warning || c.blocked) && <div className={styles.alerts}>{alerts}</div>}
      <div className={styles.scorebar}>
        {(["home", "away"] as const).map((side) => (
          <div key={side} className={styles.team} data-side={side}>
            <div className={styles.teamInfo}>
              <span className={styles.side}>{side}</span>
              <h2>{game[side].name}</h2>
              <p>
                Fouls {game[side].teamFouls} · Timeouts used {game[side].timeouts + c.charges[side]}
              </p>
            </div>
            <strong className={styles.score} aria-label={game[side].name + " score " + game[side].score}>
              {game[side].score}
            </strong>
          </div>
        ))}
        <div className={styles.middle}>
          <strong className={styles.period}>
            {periodLabel(game.period, game.format.periodCount)}
          </strong>
          <span
            className={styles.arrows}
            role="img"
            aria-label={possession ? "Possession: " + game[possession].name : "No possession"}
          >
            <i data-side="home" data-on={possession === "home" || undefined} />
            <i data-side="away" data-on={possession === "away" || undefined} />
          </span>
        </div>
      </div>
      <div className={styles.clocks} data-dual={!!shot || undefined}>
        <section className={styles.card} data-state={indicators.game} aria-label="Game clock">
          <div className={styles.cardHead}>
            <span>Game clock</span>
            {pill(indicators.game)}
            {active && <Adjustment clock={c} />}
          </div>
          <div className={styles.face}>
            <div
              role="timer"
              aria-label="Game clock"
              className={styles.digits}
              data-expired={!current.game || undefined}
            >
              {clockText(current.game)}
            </div>
          </div>
          <div className={styles.primary}>{play}</div>
          {active && (
            <div className={styles.secondary}>
              <Button
                variant="outline"
                disabled={running || timeout || current.game === state.periodMs}
                onClick={() => {
                  if (window.confirm("Restore the full period duration?"))
                    send("setGame", state.periodMs);
                }}
              >
                <RotateCcwIcon /> Reset to {clockText(state.periodMs)}
              </Button>
            </div>
          )}
        </section>
        {shot && (
          <section className={styles.card} data-kind="shot" data-state={indicators.shot} aria-label="Shot clock">
            <div className={styles.cardHead}>
              <span>Shot clock</span>
              {pill(indicators.shot)}
              {active && <Adjustment clock={c} shot />}
            </div>
            <div className={styles.face}>
              <div
                role="timer"
                aria-label="Shot clock"
                className={styles.digits}
                data-urgent={indicators.urgent || undefined}
                data-expired={current.shot === 0 || undefined}
              >
                {clockText(current.shot!, true)}
              </div>
            </div>
            <div className={styles.primary} data-pair>{resets}</div>
            {active && (
              <div className={styles.secondary}>
                {shotActions}
                {/* Spectators always see the shot clock. This only restores one hidden before that rule. */}
                {!shot.visible && (
                  <Button variant="outline" onClick={() => send("showShot")}>
                    <EyeIcon /> Show shot clock
                  </Button>
                )}
              </div>
            )}
          </section>
        )}
      </div>
      <div className={styles.lower}>
        <section className={styles.panel} data-active={timeout || pending || undefined} aria-label="Timeout">
          <div className={styles.panelHead}>
            {pending || charged ? timeoutName : <span>Timeout</span>}
            {timeout && pill(state.timeout?.since ? "Running" : "Paused")}
          </div>
          <div className={styles.timeoutRow} data-request={pending || undefined}>
            <strong role="timer" aria-label="Timeout" className={styles.timeoutDigits}>
              {clockText(current.timeout || state.timeoutMs)}
            </strong>
            {decision}
            {active && !pending && (
              <Button
                className={styles.timeoutButton}
                aria-keyshortcuts={timeout ? undefined : "T"}
                onClick={() =>
                  send(
                    timeout
                      ? state.timeout?.since
                        ? "holdTimeout"
                        : "resumeTimeout"
                      : "timeout",
                  )
                }
              >
                {timeout
                  ? state.timeout?.since
                    ? "Pause timeout"
                    : "Resume timeout"
                  : "Start timeout"}
                {!timeout && <kbd aria-hidden="true">T</kbd>}
              </Button>
            )}
            {active && timeout && !pending && (
              <>
                <Button
                  variant="outline"
                  className={styles.quiet}
                  aria-label="Reset timeout"
                  onClick={() => {
                    if (window.confirm("Restart the timeout from its full duration?"))
                      send("timeout");
                  }}
                >
                  Reset
                </Button>
                <Button
                  variant="outline"
                  className={styles.quiet}
                  aria-label="End timeout"
                  onClick={() => send("cancelTimeout")}
                >
                  End
                </Button>
              </>
            )}
          </div>
        </section>
        <section className={styles.panel} aria-label="Possession">
          <div className={styles.panelHead}>
            <span>Possession</span>
            {mine && (
              <Button
                variant="outline"
                size="sm"
                disabled={!active || !c.sound}
                aria-keyshortcuts="B"
                title={c.sound ? "Sound the buzzer" : "Enable sound to use the buzzer"}
                onClick={() => send("buzz")}
              >
                <MegaphoneIcon /> Buzzer
                <kbd aria-hidden="true">B</kbd>
              </Button>
            )}
          </div>
          <div className={styles.choices} role="group" aria-label="Possession">
            {(["home", "clear", "away"] as const).map((side) => {
              const selected = (possession ?? "clear") === side;
              return (
                <Button
                  key={side}
                  disabled={!active}
                  aria-pressed={selected}
                  aria-keyshortcuts={side === "home" ? "ArrowLeft" : side === "away" ? "ArrowRight" : undefined}
                  data-side={side}
                  variant="outline"
                  className={styles.choice}
                  onClick={() => send(side)}
                >
                  {side === "home" && <ArrowLeftIcon />}
                  <span className="truncate">
                    {side === "clear" ? "None" : game[side].name}
                  </span>
                  {side === "away" && <ArrowRightIcon />}
                </Button>
              );
            })}
          </div>
        </section>
      </div>
    </section>
  );
}
