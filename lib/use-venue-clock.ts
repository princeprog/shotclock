"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { LiveView } from "./live-scoring";
import { liveRequest } from "./live-request";
import { leagueRequest } from "./league-client";
import { retryableLiveError } from "./live-outbox";
import {
  clockKey,
  clockTime,
  project,
  readCommands,
  type Command,
} from "./clock-queue";
import { reading, type Action } from "./timers";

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

function horn(context: AudioContext) {
  const oscillator = context.createOscillator(),
    gain = context.createGain();
  oscillator.type = "sawtooth";
  oscillator.frequency.value = 260;
  gain.gain.value = 0.13;
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.9);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.9);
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
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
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
  let conflict = "";
  try {
    if (commands.length && !owns)
      throw new Error("Clock control moved to another device.");
    state = project(base, commands);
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
    const id = setInterval(beat, 5000);
    return () => clearInterval(id);
  }, [mine, blocked, commands.length, client, path, base.epoch, device]);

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

  const sounded=useRef(new Set<string>())
  const last = useRef({ epoch: base.epoch, ...current });
  useEffect(() => {
    const before = last.current;
    last.current = { epoch: base.epoch, ...current };
    if (!mine || blocked || !audio.current || before.epoch !== base.epoch)
      return;
    for(const key of ['game','shot','timeout'] as const){
      const timer=state[key]
      if(!before[key] || current[key]!==0 || timer?.since==null) continue
      const expiry=[base.epoch,key,timer.since+timer.ms].join(':')
      if(!sounded.current.has(expiry)){
        sounded.current.add(expiry)
        horn(audio.current)
      }
      break
    }
  }, [current, mine, blocked, base.epoch,state]);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );
  async function enable() {
    try {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      setSound(true);
    } catch {
      setWarning("Enable browser audio to hear the horn.");
    }
  }

  function send(action: Action, ms?: number) {
    if (!mine || blocked || busy) return;
    try {
      const next = project(base, queue.current);
      const command = {
        action,
        ms,
        at: clockTime(game),
        epoch: base.epoch,
        deviceId: device,
        revision: next.revision,
        commandId: crypto.randomUUID(),
      };
      project(next, [command]);
      persist([...queue.current, command]);
      if (action === "buzz" && audio.current) horn(audio.current);
      setWarning("");
    } catch (error) {
      setWarning((error as Error).message);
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
    warning,
    pending: commands.length,
  };
}
