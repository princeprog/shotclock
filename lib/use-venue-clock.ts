"use client";
import { useEffect, useState, useRef, useCallback, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { LiveView } from "./live-scoring";
import { liveRequest } from "./live-request";
import { leagueRequest } from "./league-client";
import { retryableLiveError } from "./live-outbox";
import {
  clockKey,
  clockTime,
  projectCommands,
  readCommands,
  type Command,
} from "./clock-queue";
import { reading, type Action } from "./timers";
import {
  enableVenueAudio,
  expiries,
  playSignal,
  subscribeVenueAudio,
  venueAudio,
  venueAudioLost,
  venueAudioRunning,
  type Signal,
} from "./venue-sounds";

export function useLiveUpdates(gameId: string, user: string, live: boolean) {
  const client = useQueryClient();
  useEffect(() => {
    if (!live) return;
    const path = "games/" + gameId + "/live";
    const key = ["league", path, user];
    const source = new EventSource("/api/league/" + path + "/stream");
    source.addEventListener("snapshot", (event) => {
      if (
        JSON.parse(event.data).version >
        (client.getQueryData<LiveView>(key)?.version ?? -1)
      )
        void client.invalidateQueries({ queryKey: key });
    });
    return () => source.close();
  }, [gameId, user, live, client]);
}

export function useVenueClock(game: LiveView, user: string, device: string) {
  const client = useQueryClient();
  const base = game.timing!;
  const path = "games/" + game.gameId + "/live";
  const storage = clockKey(user, game.gameId, device);
  const owns =
    game.permissions?.clock !== false && base.operator?.userId === user && base.operator.deviceId === device;
  const [exclusive, setExclusive] = useState(false);
  const [commands, setCommands] = useState(() => readCommands(storage));
  const queue = useRef(commands);
  const [problem, setProblem] = useState("");
  const [warning, setWarning] = useState("");
  const [connected, setConnected] = useState(true);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => clockTime(game));
  // Sound follows the browser: if it pauses audio, the console offers Enable sound again and says why.
  const sound = useSyncExternalStore(subscribeVenueAudio, venueAudioRunning, () => false);
  const soundLost = useSyncExternalStore(subscribeVenueAudio, venueAudioLost, () => false);
  const sending = useRef(false);
  const [retry, setRetry] = useState(0);
  const persist = useCallback(
    (next: Command[]) => {
      try {
        if (next.length) localStorage.setItem(storage, JSON.stringify(next));
        else localStorage.removeItem(storage);
      } catch {
        setWarning("Device storage is unavailable. Keep this page open.");
      }
      queue.current = next;
      setCommands(next);
    },
    [storage],
  );
  // Only one tab can drain a device queue or play a horn.
  useEffect(() => {
    if (!owns) return;
    const cancel = new AbortController();
    async function run() {
      if (cancel.signal.aborted) return;
      const stored = readCommands(storage);
      queue.current = stored;
      setCommands(stored);
      setExclusive(true);
      await new Promise<void>((resolve) =>
        cancel.signal.addEventListener("abort", () => resolve(), {
          once: true,
        }),
      );
      setExclusive(false);
    }
    if (navigator.locks)
      void navigator.locks
        .request(storage, { signal: cancel.signal }, run)
        .catch(() => {});
    else void run();
    return () => cancel.abort();
  }, [storage, owns]);

  const mine = owns && exclusive;
  let state = base;
  let linkedTimeout = game.linkedTimeout;
  let charges = { home: 0, away: 0 };
  let conflict = "";
  try {
    if (commands.length && !owns)
      throw new Error("Clock control moved to another device.");
    ({ state, linkedTimeout, charges } = projectCommands(base, commands, game));
  } catch (error) {
    conflict = (error as Error).message;
  }
  const blocked = problem || conflict;
  const current = reading(state, Math.max(now, base.serverNow));
  const running = !!current.game && state.game.since !== null;
  const sync = useCallback(
    async (kind: string, body: object) => {
      const result = await liveRequest(
        path + "/clock/" + kind,
        client,
        user,
        "POST",
        body,
      );
      client.setQueryData(["league", path, user], result);
      setConnected(true);
    },
    [path, user, client],
  );

  const ticking = running || (!!current.timeout && state.timeout?.since != null);
  useEffect(() => {
    const anchor = Date.now() - performance.now();
    const tick = () => {
      if (
        Math.abs(Date.now() - performance.now() - anchor) > 2500 &&
        mine &&
        queue.current.length
      )
        setProblem(
          "Device time changed. Check the venue clock before resuming.",
        );
      setNow(clockTime(game));
    };
    // Keep the sleep check, but a stopped console needs no repeating renders.
    const id = ticking ? setInterval(tick, 80) : undefined;
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [game, mine, ticking]);

  useEffect(() => {
    if (!mine || blocked || commands.length) return;
    const beat = () =>
      void leagueRequest(
        path + "/clock/heartbeat",
        client,
        "POST",
        { deviceId: device, epoch: base.epoch },
        { signal: AbortSignal.timeout(4500) },
      ).then(
        () => setConnected(true),
        () => setConnected(false),
      );
    // While a clock runs, boards treat 6 s of silence as an offline operator, so check in more often.
    const id = setInterval(beat, ticking ? 2000 : 5000);
    return () => clearInterval(id);
  }, [mine, blocked, commands.length, client, path, base.epoch, device, ticking]);

  useEffect(() => {
    if (!mine || blocked || sending.current || !commands.length) return;
    const first = commands[0];
    sending.current = true;
    sync("commands", first)
      .then(
        () => {
          if (queue.current[0]?.commandId === first.commandId)
            persist(queue.current.slice(1));
        },
        (error) => {
          if (retryableLiveError(error)) {
            setConnected(false);
            setTimeout(() => setRetry((n) => n + 1), 2000);
          } else setProblem(error.message);
        },
      )
      .finally(() => {
        sending.current = false;
      });
  }, [commands, blocked, mine, sync, persist, retry]);

  // Horns are scheduled on the audio clock for the moment each running clock reaches zero, so they sound on
  // time even in a background tab, where page timers are throttled. Any clock change reschedules them.
  const schedule =
    mine && !blocked && sound
      ? expiries(state).map(({ signal, at }) => signal + "@" + at).join(",")
      : "";
  const latest = useRef(game);
  useEffect(() => {
    latest.current = game;
  });
  // Waking the device or returning to the tab reschedules, so a horn missed while asleep is not sounded late.
  const [wake, setWake] = useState(0);
  useEffect(() => {
    const visible = () => {
      if (document.visibilityState === "visible") setWake((n) => n + 1);
    };
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, []);
  const sounded = useRef(new Set<string>());
  useEffect(() => {
    const context = venueAudio();
    if (!schedule || !context) return;
    const now = clockTime(latest.current);
    const played = sounded.current;
    const planned = schedule.split(",").flatMap((entry) => {
      const [signal, at] = entry.split("@");
      const delay = (Number(at) - now) / 1000;
      if (played.has(entry) || delay < -1) return [];
      return [{ entry, cancel: playSignal(context, signal as Signal, context.currentTime + Math.max(0, delay)) }];
    });
    // A horn that already started counts as played, so a reschedule never sounds it twice.
    return () => {
      for (const { entry, cancel } of planned) if (!cancel()) played.add(entry);
    };
  }, [schedule, wake]);
  async function enable() {
    try {
      await enableVenueAudio();
      setWarning("");
    } catch {
      setWarning("Enable browser audio to hear the horn.");
    }
  }

  function send(action: Action, ms?: number, seasonTeamId?: string): string | false {
    if (!mine || blocked || busy) return false;
    try {
      const next = projectCommands(base, queue.current, game);
      const command: Command = {
        action,
        ms,
        at: clockTime(game),
        epoch: base.epoch,
        deviceId: device,
        revision: next.state.revision,
        commandId: crypto.randomUUID(),
        ...(action === "chargeTimeout" && game.role !== "timekeeper" && {
          scorerClaimId: game.scorer?.claimId, seasonTeamId, period: game.period,
        }),
        ...((action === "confirmTimeout" || action === "declineTimeout") && {
          timeoutId: linkedTimeout?.id, period: game.period,
        }),
      };
      const updated = [...queue.current, command];
      projectCommands(base, updated, game);
      setWarning("");
      persist(updated);
      const context = venueAudio();
      if (action === "buzz" && context && sound) playSignal(context, "horn");
      return command.commandId;
    } catch (error) {
      setWarning((error as Error).message);
      return false;
    }
  }
  async function control(kind: "claim" | "release") {
    if (commands.length || busy) return;
    const takeover = kind === "claim" && !!base.operator;
    if (
      takeover &&
      !window.confirm(
        "Take over the venue clock? The previous device will lose control.",
      )
    )
      return;
    setBusy(true);
    try {
      await sync(kind, {
        deviceId: device,
        epoch: base.epoch,
        ...(takeover ? { takeover: true } : {}),
      });
      setWarning("");
    } catch (error) {
      setWarning((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function resolve() {
    if (
      !window.confirm(
        "Use server time and discard unsent clock commands? Check and correct the venue time afterwards.",
      )
    )
      return;
    persist([]);
    setProblem("");
    void client.invalidateQueries({ queryKey: ["league", path, user] });
  }
  return {
    state,
    linkedTimeout,
    charges,
    current,
    mine,
    owns,
    busy,
    sound,
    enable,
    send,
    running,
    control,
    connected,
    blocked,
    resolve,
    warning:
      warning ||
      (soundLost && mine
        ? "The browser paused sound, so horns are off. Select Enable sound to turn them back on."
        : ""),
    pending: commands.length,
  };
}
