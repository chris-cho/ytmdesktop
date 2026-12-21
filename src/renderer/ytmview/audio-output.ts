import type { MemoryStoreSchema, StoreSchema } from "~shared/store/schema";
import type Store from "../store-ipc/store";

type OutputState = NonNullable<MemoryStoreSchema["audioOutput"]>;

async function switchPlayer(
  player: HTMLMediaElement,
  id: string,
): Promise<string | null> {
  if (player.sinkId === id) return null;
  try {
    await player.setSinkId(id);
    return null;
  } catch {
    if (!player.isConnected) return null;
    // A listed device can disappear between enumeration and the actual switch.
    if (id && player.sinkId) {
      try {
        await player.setSinkId("");
      } catch {
        return "Could not reset the audio output. Reload YouTube Music.";
      }
    }
    return "Could not switch speakers. Choose another output.";
  }
}

// Device IDs belong to the player origin. Keep enumeration and routing together
// in the isolated preload, and send only output devices to Settings.
export function startAudioOutput(
  store: Store<StoreSchema>,
  report: (state: OutputState) => void,
) {
  const mediaDevices = navigator.mediaDevices;
  if (
    !mediaDevices?.enumerateDevices ||
    !HTMLMediaElement.prototype.setSinkId
  ) {
    report({
      devices: [],
      error: "This system does not support audio output selection.",
    });
    return;
  }

  let preferred: string | undefined;
  let devices: OutputState["devices"] | undefined;
  let enumerationError: string | null = null;
  let lastReport: OutputState | undefined;
  let refreshId = 0;
  let pending = Promise.resolve();

  function route() {
    // A device switch is asynchronous. Serialize changes and use the latest
    // choice, even when the user returns to default during a pending switch.
    pending = pending.then(async () => {
      if (preferred === undefined) return;
      const outputs = devices;
      const id = preferred;
      const sink =
        !outputs || outputs.some((device) => device.id === id) ? id : "";
      let error = enumerationError;
      for (const player of document.querySelectorAll<HTMLMediaElement>(
        "video, audio",
      )) {
        error = (await switchPlayer(player, sink)) ?? error;
        if (preferred !== id || devices !== outputs) return;
      }
      if (!outputs && !error) return;
      if (
        lastReport &&
        lastReport.devices === outputs &&
        lastReport.error === error
      )
        return;
      lastReport = { devices: outputs ?? [], error };
      report(lastReport);
    });
  }

  async function refresh() {
    const request = ++refreshId;
    try {
      const all = await mediaDevices.enumerateDevices();
      if (request !== refreshId) return;
      devices = all
        .filter(
          (d) =>
            d.kind === "audiooutput" &&
            d.deviceId &&
            d.deviceId !== "default" &&
            d.deviceId !== "communications",
        )
        .map((d, i) => ({
          id: d.deviceId,
          label: d.label || `Speaker ${i + 1}`,
        }));
      enumerationError = null;
    } catch {
      if (request !== refreshId) return;
      enumerationError =
        "Could not list speakers. Reconnect the device or reload YouTube Music.";
    }
    route();
  }

  mediaDevices.addEventListener("devicechange", refresh);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void refresh();
  });
  // These media events do not bubble. Capture them for replacement players
  // and source changes without observing all of YouTube Music's DOM updates.
  document.addEventListener("loadstart", route, true);
  document.addEventListener("play", route, true);

  store.onDidAnyChange(({ playback }) => {
    const next = playback.audioOutputId ?? "";
    if (next === preferred) return;
    preferred = next;
    route();
  });
  void store.get("playback").then(
    (playback) => {
      preferred ??= playback.audioOutputId ?? "";
      route();
    },
    () =>
      report({
        devices: [],
        error: "Could not load your saved output. Reload YouTube Music.",
      }),
  );
  void refresh();
}
