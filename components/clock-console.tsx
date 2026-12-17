"use client";

import { useEffect, useEffectEvent, useState } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  Volume2Icon,
  TimerIcon,
  EyeIcon,
  EyeOffIcon,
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
import { deviceId, periodLabel, type LiveView } from "@/lib/live-scoring";
import { liveRequest } from "@/lib/live-request";
import styles from "./clock-console.module.css";
import { clockIndicators, clockText } from "@/lib/clock-queue";
import { useLiveUpdates, useVenueClock } from "@/lib/use-venue-clock";
import type { Action } from "@/lib/timers";

type PanelProps = {
  game: LiveView;
  user: string;
  device: string;
  compact?: boolean;
};
type Controller = ReturnType<typeof useVenueClock>;
const keyClass =
  "min-h-12 rounded-xl px-4 text-base font-semibold tabular-nums";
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
  if (game?.permissions?.clock === false) redirect("/scorekeeping?access=changed");
  return (
    <main className="min-h-dvh bg-muted/40 pb-4 text-foreground">
      <header className="border-b bg-card">
        <div className={styles.navigation}>
          <Link
            className="mr-auto inline-flex min-h-10 items-center gap-2 text-sm font-semibold"
            href="/scorekeeping"
          >
            <ArrowLeftIcon size={18} />
            <span className="max-sm:sr-only">Games</span>
          </Link>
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
        </div>
      </header>
      <div className="mx-auto max-w-5xl space-y-2 px-2 pt-3 sm:px-4">
        {query.isError && (
          <p
            role="alert"
            className="rounded-lg bg-amber-100 p-3 text-amber-950"
          >
            Connection interrupted. Check the venue time when you reconnect.
          </p>
        )}
        {!game ? (
          <p role="status">
            {query.isError
              ? "Unable to verify access."
              : "Checking clock control…"}
          </p>
        ) : game.status !== "live" || !game.timing ? (
          <p role="status">{game.status === "scheduled" ? "Waiting for the scorer to start the game." : game.status === "completed" ? "Game finished." : "Statistics only. No clock assigned."}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-xl font-semibold tracking-tight">
                Clock control
              </h1>
              <p className="text-sm text-muted-foreground">
                {game.leagueName} · {game.divisionName}
              </p>
            </div>
            <ClockPanel game={game} user={userId} device={device} />
          </>
        )}
      </div>
    </main>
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
      <DialogTrigger render={<Button variant="ghost" disabled={disabled} />}>
        <SlidersHorizontalIcon /> Adjust {shot ? "shot" : "game"} time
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

export function ClockPanel({ game, user, device, compact }: PanelProps) {
  const c = useVenueClock(game, user, device);
  const { state, current, mine, running, send } = c;
  const shot = state.shot;
  const timeout = !!current.timeout;
  const active = mine && !c.blocked && !c.busy;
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
      t: timeout ? undefined : "timeout",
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
    : (state.operator?.name ?? "Clock unclaimed");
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
        className={compact ? compactAction : "w-36"}
        variant={compact ? "outline" : "ghost"}
        disabled={!active || !current.shot}
        aria-keyshortcuts={compact ? undefined : "S"}
        onClick={() => send(shot.armed ? "holdShot" : "resumeShot")}
      >
        {!compact && (shot.armed ? <PauseIcon /> : <PlayIcon />)}
        {shot.armed ? "Hold shot" : "Resume shot"}
      </Button>
      <Button
        className={compact ? compactAction : undefined}
        variant={compact ? "outline" : "ghost"}
        disabled={!active}
        title="Reset the shot clock and wait for Resume shot"
        onClick={() => send("resetAndHold")}
      >
        Reset &amp; hold {shot.full / 1000}
      </Button>
    </>
  );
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
        {alerts}
      </section>
    );
  return (
    <section className="space-y-3">
      <div className={styles.toolbar}>
        <div className="mr-auto flex items-center gap-2">
          <TimerIcon size={17} />
          {status}
        </div>
        {mine && (
          <Button variant="outline" disabled={c.sound} onClick={c.enable}>
            <Volume2Icon />
            {c.sound ? "Sound enabled" : "Enable sound"}
          </Button>
        )}
        {!c.owns ? (
          <Button
            disabled={!!c.pending || c.busy}
            onClick={() => void c.control("claim")}
          >
            {state.operator ? "Take over clock" : "Claim clock control"}
          </Button>
        ) : (
          mine && (
            <Button
              variant="outline"
              disabled={!!c.pending || c.busy || running || timeout}
              onClick={() => void c.control("release")}
            >
              Release control
            </Button>
          )
        )}
      </div>
      {alerts}
      <div className={styles.deck}>
        <div className={styles.score}>
          {(["home", "away"] as const).map((side) => (
            <div key={side} className={styles.team} data-side={side}>
              <div>
                <span className={styles.side}>
                  {side}{" "}
                  {state.possession === side && (
                    <span aria-label="Possession">●</span>
                  )}
                </span>
                <h2>{game[side].name}</h2>
                <p>
                  Fouls {game[side].teamFouls} · TO used {game[side].timeouts}
                </p>
              </div>
              <strong>{game[side].score}</strong>
            </div>
          ))}
          <strong className={styles.period}>
            {periodLabel(game.period, game.format.periodCount)}
          </strong>
        </div>
        <div className={styles.faces} data-dual={!!shot}>
          <div className={styles.face}>
            <div className={styles.heading}>
              Game clock
              <span role="status" data-state={indicators.game}>
                {indicators.game}
              </span>
            </div>
            <div
              role="timer"
              aria-label="Game clock"
              className={styles.digits}
              data-expired={!current.game}
            >
              {clockText(current.game)}
            </div>
            {play}
          </div>
          {shot && (
            <div className={styles.face}>
              <div className={styles.heading}>
                Shot clock
                <span role="status" data-state={indicators.shot}>
                  {!shot.visible && "Hidden · "}
                  {indicators.shot}
                </span>
              </div>
              <div
                role="timer"
                aria-label="Shot clock"
                className={styles.digits}
                data-urgent={indicators.urgent}
                data-expired={current.shot === 0}
              >
                {clockText(current.shot!, true)}
              </div>
              <div className={styles.resets}>{resets}</div>
            </div>
          )}
        </div>
        {active && (
          <div className={styles.tools}>
            <Adjustment clock={c} />
            <Button
              variant="ghost"
              disabled={running || timeout || current.game === state.periodMs}
              onClick={() => {
                if (window.confirm("Restore the full period duration?"))
                  send("setGame", state.periodMs);
              }}
            >
              <RotateCcwIcon /> Reset period time
            </Button>
            {shot && (
              <>
                {shotActions}
                <Adjustment clock={c} shot />
                <Button
                  variant="ghost"
                  onClick={() => send(shot.visible ? "hideShot" : "showShot")}
                >
                  {shot.visible ? <EyeOffIcon /> : <EyeIcon />}
                  {shot.visible ? "Hide shot" : "Show shot"}
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      <div className={styles.lower}>
        <div className={styles.timeout} data-active={timeout}>
          <div className={styles.timeoutHead}>
            <div>
              <span className={label}>
                {timeout && !state.timeout?.since
                  ? "Timeout paused"
                  : "Timeout"}
              </span>
              <strong role="timer" aria-label="Timeout">
                {clockText(current.timeout || state.timeoutMs)}
              </strong>
            </div>
            {active && (
              <Button
                className={keyClass}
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
              </Button>
            )}
          </div>
          {active && timeout && (
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  if (
                    window.confirm(
                      "Restart the timeout from its full duration?",
                    )
                  )
                    send("timeout");
                }}
              >
                Reset timeout
              </Button>
              <Button variant="outline" onClick={() => send("cancelTimeout")}>
                End timeout
              </Button>
            </div>
          )}
        </div>
        <div className={styles.possession}>
          <div className="flex items-center justify-between gap-2">
            <span className={label}>Possession</span>
            {mine && (
              <Button
                variant="outline"
                disabled={!active || !c.sound}
                onClick={() => send("buzz")}
              >
                <MegaphoneIcon /> Buzzer
              </Button>
            )}
          </div>
          <div className={styles.choices}>
            {(["home", "clear", "away"] as const).map((side) => {
              const selected = (state.possession ?? "clear") === side;
              return (
                <Button
                  key={side}
                  disabled={!active}
                  aria-pressed={selected}
                  variant={selected ? "default" : "outline"}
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
        </div>
      </div>
      {mine && (
        <p className="hidden text-center text-xs text-muted-foreground md:block">
          Space · start/pause {shot && "  F / R · resets   S · hold shot"}  T ·
          timeout   B · buzzer   ← / → · possession
        </p>
      )}
    </section>
  );
}
