"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, Volume2Icon, TimerIcon } from "lucide-react";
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
import { deviceId, periodLabel, type LiveState } from "@/lib/live-scoring";
import { liveRequest } from "@/lib/live-request";
import { clockText } from "@/lib/clock-queue";
import { useLiveUpdates, useVenueClock } from "@/lib/use-venue-clock";
import type { Action } from "@/lib/timers";

type PanelProps = {
  game: LiveState;
  user: string;
  device: string;
  compact?: boolean;
};
type Controller = ReturnType<typeof useVenueClock>;
const keyClass =
  "min-h-12 rounded-xl px-4 text-base font-semibold tabular-nums";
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
  return (
    <main className="min-h-dvh bg-muted/40 pb-8 text-foreground">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 p-4">
          <Link
            className="mr-auto inline-flex min-h-10 items-center gap-2 text-sm font-semibold"
            href="/scorekeeping"
          >
            <ArrowLeftIcon size={18} />
            Games
          </Link>
          <Button
            size="sm"
            variant="outline"
            nativeButton={false}
            render={<Link href={"/scorekeeping/games/" + gameId} />}
          >
            Statistics
          </Button>
          {game?.status === "live" && game.timingAvailable && <VenueDisplays gameId={gameId} />}
        </div>
      </header>
      <div className="mx-auto max-w-5xl space-y-4 px-4 pt-5">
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
          <p>Clock control is available during timed games.</p>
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
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 rounded-2xl border bg-card p-4 text-center shadow-xs">
              {(["home", "away"] as const).map((side) => (
                <div
                  key={side}
                  className={side === "away" ? "col-start-3" : ""}
                >
                  <div className="break-words text-sm font-semibold sm:text-xl">
                    {game[side].name}
                  </div>
                  <p className="text-4xl font-bold tabular-nums sm:text-5xl">
                    {game[side].score}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Fouls {game[side].teamFouls} · TO used {game[side].timeouts}
                  </p>
                </div>
              ))}
              <strong className="col-start-2 row-start-1 rounded-full bg-muted px-4 py-2">
                {periodLabel(game.period, game.format.periodCount)}
              </strong>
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
        if (v) setMs(Math.round(current / 100) * 100);
      }}
    >
      <DialogTrigger render={<Button variant="outline" disabled={disabled} />}>
        Adjust {shot ? "shot" : "game"} time
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust {shot ? "shot" : "game"} clock</DialogTitle>
          <DialogDescription>
            Enter the time remaining on the venue clock.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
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
            <Button disabled={disabled}>Apply time</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ClockPanel({ game, user, device, compact }: PanelProps) {
  const c = useVenueClock(game, user, device);
  const { state, current, mine, running, send } = c;
  const shot = state.shot;
  const timeout = !!current.timeout;
  const active = mine && !c.blocked && !c.busy;
  const canStart = !timeout && !!current.game;
  const toggle = () => send(running ? "pause" : "start");
  useEffect(() => {
    if (compact || !active) return;
    function handle(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.repeat ||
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
      const shortcuts: Record<string, Action | undefined> = {
        " ": canStart ? (running ? "pause" : "start") : undefined,
        f: shot ? "full" : undefined,
        r: shot ? "short" : undefined,
        s: shot ? (shot.armed ? "holdShot" : "resumeShot") : undefined,
        t: timeout ? undefined : "timeout",
        b: c.sound ? "buzz" : undefined,
        arrowleft: "home",
        arrowright: "away",
      };
      const action = shortcuts[e.key.toLowerCase()];
      if (action) {
        e.preventDefault();
        send(action);
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [active, compact, canStart, running, shot, timeout, c.sound, send]);
  const ownership = c.owns
    ? mine
      ? "You control the clocks"
      : "Controlled in another tab"
    : (state.operator?.name ?? "Clock unclaimed");
  const status = (
    <span className="text-xs font-medium" role="status">
      {state.operatorOffline && !mine ? "Operator offline · check venue time" : !c.connected
        ? "Offline · local timing"
        : c.pending
          ? c.pending + " pending"
          : ownership}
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
        (compact ? "min-h-11" : "h-16 w-full rounded-xl text-xl") +
        (running
          ? " bg-amber-400 text-black hover:bg-amber-300"
          : " bg-emerald-600 text-white hover:bg-emerald-700")
      }
      onClick={toggle}
    >
      {running ? "Pause" : "Start"}
    </Button>
  );
  const resets =
    shot &&
    (["full", "short"] as const).map((kind) => (
      <Button
        key={kind}
        disabled={!active}
        className={compact ? "min-h-11" : keyClass}
        variant="secondary"
        onClick={() => send(kind)}
      >
        Reset {shot[kind] / 1000}
      </Button>
    ));
  if (compact)
    return (
      <section
        aria-label="Live clocks"
        className="flex flex-wrap items-center justify-center gap-3 rounded-xl border bg-card px-3 py-2"
      >
        <strong className="text-2xl tabular-nums">
          {clockText(current.game)}
        </strong>
        {shot?.visible && (
          <span className="font-bold text-orange-600 tabular-nums">
            Shot {clockText(current.shot!, true)}
          </span>
        )}
        {timeout && <strong>Timeout {clockText(current.timeout!)}</strong>}
        {status}
        {mine && (
          <>
            {play}
            {resets}
            {!c.sound && (
              <Button variant="outline" onClick={c.enable}>
                Enable sound
              </Button>
            )}
          </>
        )}
        <Button
          variant="outline"
          nativeButton={false}
          render={
            <Link href={"/scorekeeping/games/" + game.gameId + "/clock"} />
          }
        >
          Clock control
        </Button>
        {alerts}
      </section>
    );
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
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
      <div className={"grid gap-4 " + (shot ? "md:grid-cols-[1.3fr_1fr]" : "")}>
        <div className="grid gap-4 rounded-2xl bg-[#111923] p-5 text-center text-white">
          <div className="text-xs font-semibold tracking-[.18em] uppercase text-slate-300">
            Game clock
          </div>
          <div role="timer"
            className={
              "self-center text-[clamp(4rem,10vw,7rem)] leading-none font-bold tracking-tight tabular-nums " +
              (!current.game ? "text-red-400" : "")
            }
          >
            {clockText(current.game)}
          </div>
          {play}
          {active && (
            <div className="flex flex-wrap justify-center gap-2 text-foreground">
              <Adjustment clock={c} />
              <Button
                variant="outline"
                disabled={running}
                onClick={() => {
                  if (window.confirm("Restore the full period duration?"))
                    send("setGame", state.periodMs);
                }}
              >
                Reset period time
              </Button>
            </div>
          )}
        </div>
        {shot && (
          <div className="grid gap-4 rounded-2xl border bg-card p-5 text-center">
            <div className={label}>
              Shot clock {!shot.visible && "· hidden"}
            </div>
            <div role="timer" className="text-[clamp(4rem,9vw,6rem)] leading-none font-bold text-orange-600 tabular-nums">
              {clockText(current.shot!, true)}
            </div>
            <div className="grid grid-cols-2 gap-2">{resets}</div>
            {active && (
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  variant="outline"
                  disabled={!current.shot}
                  onClick={() => send(shot.armed ? "holdShot" : "resumeShot")}
                >
                  {shot.armed ? "Hold shot" : "Resume shot"}
                </Button>
                <Adjustment clock={c} shot />
                <Button
                  variant="outline"
                  onClick={() => send(shot.visible ? "hideShot" : "showShot")}
                >
                  {shot.visible ? "Hide" : "Show"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
        <span className={label}>Timeout</span>
        <strong className="mr-auto text-3xl tabular-nums">
          {clockText(current.timeout || state.timeoutMs)}
        </strong>
        {active &&
          (timeout ? (
            <>
              <Button
                className={keyClass}
                onClick={() =>
                  send(state.timeout?.since ? "holdTimeout" : "resumeTimeout")
                }
              >
                {state.timeout?.since ? "Pause timeout" : "Resume timeout"}
              </Button>
              <Button variant="outline" onClick={() => send("timeout")}>
                Reset
              </Button>
              <Button variant="outline" onClick={() => send("cancelTimeout")}>
                End timeout
              </Button>
            </>
          ) : (
            <Button className={keyClass} onClick={() => send("timeout")}>
              Start timeout
            </Button>
          ))}
        {mine && (
          <Button
            variant="outline"
            className={keyClass}
            disabled={!active || !c.sound}
            onClick={() => send("buzz")}
          >
            Buzzer
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-4">
        <span className={label + " mr-auto"}>Possession</span>
        {(["home", "clear", "away"] as const).map((side) => (
          <Button
            key={side}
            className={keyClass}
            disabled={!active}
            aria-pressed={(state.possession ?? "clear") === side}
            variant={
              (state.possession ?? "clear") === side ? "default" : "outline"
            }
            onClick={() => send(side)}
          >
            {side === "clear" ? "None" : game[side].name}
          </Button>
        ))}
      </div>
      <p className="hidden text-center text-xs text-muted-foreground md:block">
        Space · start/pause {shot && "  F / R · resets   S · hold shot"}  T ·
        timeout   B · buzzer   ← / → · possession
      </p>
    </section>
  );
}
