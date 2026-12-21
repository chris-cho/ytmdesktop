import type { AudioOutputState, StoreSchema } from "~shared/store/schema";
import type Store from "../store-ipc/store";

function listOutputs(all: MediaDeviceInfo[]) {
  const devices = all
    .filter(d => d.kind === "audiooutput" && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications")
    .map((d, i) => ({ id: d.deviceId, label: d.label.trim() || `Speaker ${i + 1}` }));

  // Two monitors of the same model often expose identical names.
  const counts = new Map<string, number>();
  for (const { label } of devices) counts.set(label, (counts.get(label) ?? 0) + 1);
  const seen = new Map<string, number>();
  for (const device of devices) {
    const label = device.label;
    if (counts.get(label) === 1) continue;
    const index = (seen.get(label) ?? 0) + 1;
    seen.set(label, index);
    device.label = `${label} (${index})`;
  }
  return devices;
}

// Device IDs belong to the player origin. Only discover outputs while the
// Playback tab is open or a specific device needs to be restored.
export function startAudioOutput(store: Store<StoreSchema>, report: (state: AudioOutputState) => void) {
  const mediaDevices = navigator.mediaDevices;
  if (!mediaDevices?.enumerateDevices || !HTMLMediaElement.prototype.setSinkId) {
    return (active: boolean) => {
      if (active) report({ devices: [], error: "This system does not support audio output selection." });
    };
  }

  let watching = false;
  let preferred: string | undefined;
  let pauseOnDisconnect = false;
  let devices: AudioOutputState["devices"] | undefined;
  let enumerationError: string | null = null;
  let lastReport: AudioOutputState | undefined;
  let refreshId = 0;
  let pending = Promise.resolve();
  let queued = false;

  // The empty string explicitly selects the OS default. Null forbids fallback.
  function target(): string | null {
    if (!preferred) return "";
    if (!devices || devices.some(device => device.id === preferred)) return preferred;
    return pauseOnDisconnect ? null : "";
  }

  function pausePlayers() {
    for (const player of document.querySelectorAll<HTMLMediaElement>("video, audio")) {
      if (!player.paused) player.pause();
    }
  }

  async function switchPlayer(player: HTMLMediaElement, id: string) {
    if (player.sinkId === id) return;
    let timer: number | undefined;
    let expired = false;
    // Some drivers never finish a switch. Don't block future requests, and
    // correct the route if an old request finally completes after a timeout.
    const change = player.setSinkId(id).then(() => {
      // Another element may already have fallen back to the default.
      if (expired && player.isConnected) route();
    });
    try {
      await Promise.race([
        change,
        new Promise<void>((_, reject) => {
          timer = window.setTimeout(() => {
            expired = true;
            reject(new Error("Speaker switch timed out"));
          }, 3000);
        })
      ]);
    } finally {
      window.clearTimeout(timer);
    }
  }

  function route() {
    // Pause immediately, even while another sink change is still in flight.
    // Reconnecting only restores the route. Playback resumes at the user's request.
    if (target() === null) pausePlayers();
    // Coalesce media events while preserving the latest requested output.
    if (queued || preferred === undefined) return;
    queued = true;
    pending = pending.then(async () => {
      queued = false;
      const id = target();
      const players = [...document.querySelectorAll<HTMLMediaElement>("video, audio")];
      const changes = id === null ? [] : await Promise.allSettled(players.map(player => switchPlayer(player, id)));
      if (queued) return;
      let error = enumerationError;
      if (changes.some((result, i) => result.status === "rejected" && players[i].isConnected)) {
        if (id && pauseOnDisconnect) {
          // The device can disappear between discovery and setSinkId.
          pausePlayers();
          error = "Could not use the selected speaker. Refresh or choose another output, then press Play.";
        } else {
          // Don't leave a mix of outputs if only one element failed.
          if (id) await Promise.allSettled(players.map(player => switchPlayer(player, "")));
          error = players.some(player => player.isConnected && player.sinkId !== "")
            ? "Could not change all outputs. Refresh to retry."
            : "Using the system default. Refresh to retry your selected speaker.";
        }
      }
      if (queued || !watching || (!devices && !enumerationError)) return;
      if (lastReport && lastReport.devices === devices && lastReport.error === error) return;
      lastReport = { devices: devices ?? [], error };
      report(lastReport);
    });
  }

  // A player may already be playing when YouTube inserts it into the page.
  // Only observe insertions while a custom output is selected.
  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof HTMLMediaElement || (node instanceof Element && node.childElementCount && node.querySelector("video, audio"))) {
          route();
          return;
        }
      }
    }
  });

  function select(playback: StoreSchema["playback"]) {
    const id = playback.audioOutputId ?? "";
    const pause = playback.pauseOnOutputDisconnect ?? false;
    if (preferred === id && pauseOnDisconnect === pause) return false;
    preferred = id;
    pauseOnDisconnect = pause;
    if (id) observer.observe(document, { childList: true, subtree: true });
    else observer.disconnect();
    route();
    return true;
  }

  async function refresh() {
    const request = ++refreshId;
    if (preferred === undefined) {
      try {
        const playback = await store.get("playback");
        if (request !== refreshId) return;
        if (preferred === undefined) select(playback);
      } catch {
        if (request === refreshId && watching) report({ devices: [], error: "Could not load your saved output. Refresh to retry." });
        return;
      }
    }
    if (!preferred && !watching) {
      devices = undefined;
      enumerationError = null;
      return;
    }
    try {
      const all = await mediaDevices.enumerateDevices();
      if (request !== refreshId) return;
      devices = listOutputs(all);
      enumerationError = null;
    } catch {
      if (request !== refreshId) return;
      // A failed first scan doesn't mean that the saved device is absent.
      enumerationError = "Could not update the speaker list. Refresh to retry.";
    }
    route();
  }

  mediaDevices.addEventListener("devicechange", refresh);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void refresh();
  });
  const onMedia = (event: Event) => {
    // An element detached during a reset can still have its old sink.
    if (preferred || (event.target instanceof HTMLMediaElement && event.target.sinkId)) route();
  };
  document.addEventListener("loadstart", onMedia, true);
  document.addEventListener("play", onMedia, true);

  store.onDidAnyChange(({ playback }) => {
    if (select(playback) && (!watching || !devices)) void refresh();
  });
  void refresh();

  return (active: boolean) => {
    watching = active;
    lastReport = undefined;
    if (active || !preferred) void refresh();
  };
}
