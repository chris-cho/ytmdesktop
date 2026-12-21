// Run after pnpm package, with pnpm exec electron scripts/test-audio-output.cjs.
// Use the packaged player preload with Chromium's virtual speakers. No network or sign-in.
const { app, BrowserWindow, ipcMain, session } = require("electron");
const assert = require("node:assert/strict");
const path = require("node:path");
const { setTimeout: sleep } = require("node:timers/promises");

app.commandLine.appendSwitch("use-fake-device-for-media-stream");

async function waitFor(description, condition) {
  for (let i = 0; i < 100; i++) {
    if (await condition()) return console.log("PASS", description);
    await sleep(50);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

async function run() {
  const ses = session.fromPartition("audio-output-test");
  ses.setPermissionCheckHandler(
    (_, permission) => permission === "speaker-selection",
  );
  ses.setPermissionRequestHandler((_, permission, reply) =>
    reply(permission === "speaker-selection"),
  );
  ses.protocol.handle(
    "https",
    () =>
      new Response("<video></video><audio></audio>", {
        headers: { "Content-Type": "text/html" },
      }),
  );

  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      session: ses,
      sandbox: true,
      contextIsolation: true,
      preload: path.resolve(
        __dirname,
        "../.vite/preload/windows/ytmview/preload.cjs",
      ),
    },
  });
  const player = win.webContents;
  const playback = {};
  let output;
  ipcMain.handle("configStore:get", (_, key) =>
    key === "playback" ? playback : {},
  );
  ipcMain.on("memoryStore:set", (_, key, value) => {
    if (key === "audioOutput") output = value;
  });
  const choose = (id) => {
    playback.audioOutputId = id;
    player.send("configStore:stateChanged", { playback });
  };
  const routedTo = (id) =>
    player.executeJavaScript(`
    (() => {
      const players = [...document.querySelectorAll("audio, video")];
      return players.length === 2 && players.every(el => el.sinkId === ${JSON.stringify(id)});
    })()
  `);

  await win.loadURL("https://music.youtube.com/");
  await waitFor(
    "two named speakers without microphone access",
    () => output?.devices.length === 2,
  );
  assert.equal(
    await player.executeJavaScript(
      'navigator.permissions.query({name: "microphone"}).then(p => p.state)',
    ),
    "denied",
  );
  assert.ok(output.devices.every((device) => device.label));
  const [a, b] = output.devices.map((device) => device.id);
  assert.ok(a && b && a !== b && ![a, b].includes("default"));
  assert.equal(output.error, null);
  assert.ok(await routedTo("")); // Old configs have no audioOutputId.

  choose(a);
  await waitFor("both media elements switch to A", () => routedTo(a));
  choose(b);
  await waitFor("switch to B", () => routedTo(b));
  await player.executeJavaScript(`
    document.querySelector("video").replaceWith(document.createElement("video"));
    document.querySelector("video").dispatchEvent(new Event("loadstart"));
  `);
  await waitFor("replacement player inherits B", () => routedTo(b));

  // Only the device list is stubbed. setSinkId still goes through Chromium.
  const isolated = (code) =>
    player.executeJavaScriptInIsolatedWorld(999, [{ code }]);
  await isolated(`
    window.enumerate = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
    navigator.mediaDevices.enumerateDevices = async () => (await window.enumerate()).filter(d => d.deviceId !== ${JSON.stringify(b)});
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  `);
  await waitFor("disconnect falls back to default", () => routedTo(""));
  await isolated(`
    navigator.mediaDevices.enumerateDevices = window.enumerate;
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  `);
  await waitFor("reconnect restores B", () => routedTo(b));
  // A listed speaker may disappear between enumeration and setSinkId.
  await isolated(`
    navigator.mediaDevices.enumerateDevices = async () => [
      ...await window.enumerate(), {kind: "audiooutput", label: "Missing", deviceId: "invalid"}
    ];
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  `);
  await waitFor("device list updates", () => output.devices.length === 3);
  choose("invalid");
  await waitFor(
    "failed switch reports an error and resets output",
    () => output.error && routedTo(""),
  );
  choose(b);
  await waitFor(
    "switching recovers from an error",
    () => !output.error && routedTo(b),
  );
  await win.loadURL("https://music.youtube.com/watch?v=test");
  await waitFor("reloaded player restores B", () => routedTo(b));
  choose(a);
  choose("");
  await waitFor("latest choice wins during a switch", () => routedTo(""));
  assert.equal(output.error, null);
}

app
  .whenReady()
  .then(run)
  .then(
    () => app.exit(0),
    (error) => {
      console.error(error);
      app.exit(1);
    },
  );
