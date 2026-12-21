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

// Play through the media element itself so setSinkId is exercised during playback.
async function playTone(contents) {
  await contents.executeJavaScript(
    `
    (async () => {
      const context = new AudioContext();
      const tone = context.createOscillator();
      const gain = context.createGain();
      gain.gain.value = 0.005;
      const output = context.createMediaStreamDestination();
      tone.connect(gain).connect(output);
      tone.start();
      await context.resume();
      const video = document.querySelector("video");
      video.srcObject = output.stream;
      await video.play();
    })()
  `,
    true,
  );
}

const position = (contents) =>
  contents.executeJavaScript('document.querySelector("video").currentTime');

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
  let playbackRead = playback;
  let output;
  ipcMain.handle("configStore:get", (_, key) =>
    key === "playback" ? playbackRead : {},
  );
  ipcMain.on("audioOutput:state", (_, value) => {
    output = value;
  });
  const refresh = () => player.send("audioOutput:watch", true);
  const choose = (id) => {
    playback.audioOutputId = id;
    player.send("configStore:stateChanged", { playback });
  };
  const setPauseOnDisconnect = (enabled) => {
    playback.pauseOnOutputDisconnect = enabled;
    player.send("configStore:stateChanged", { playback });
  };
  const paused = () =>
    player.executeJavaScript(
      '[...document.querySelectorAll("video, audio")].every(el => el.paused)',
    );
  const routedTo = (id) =>
    player.executeJavaScript(`
    (() => {
      const players = [...document.querySelectorAll("audio, video")];
      return players.length === 2 && players.every(el => el.sinkId === ${JSON.stringify(id)});
    })()
  `);

  await win.loadURL("https://music.youtube.com/");
  assert.equal(output, undefined);
  refresh();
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

  // A second, unrelated window in the same session must keep playing on the default device.
  const control = new BrowserWindow({
    show: false,
    webPreferences: { session: ses },
  });
  await control.loadURL("https://control.test/");
  const other = control.webContents;
  await Promise.all([playTone(player), playTone(other)]);
  await waitFor(
    "both streams are playing",
    async () => (await position(player)) > 0 && (await position(other)) > 0,
  );

  choose(a);
  await waitFor("both media elements switch to A", () => routedTo(a));
  choose(b);
  await waitFor("switch to B", () => routedTo(b));
  const t1 = await position(player);
  const t2 = await position(other);
  await waitFor(
    "both streams advance after switching",
    async () => (await position(player)) > t1 && (await position(other)) > t2,
  );
  assert.equal(
    await other.executeJavaScript('document.querySelector("video").sinkId'),
    "",
  );
  // A framework may start playback off-DOM. Its loadstart and play events
  // have already fired when the new subtree becomes visible to the preload.
  await player.executeJavaScript(
    `
    (async () => {
      const previous = document.querySelector("video");
      const container = document.createElement("div");
      const next = document.createElement("video");
      container.append(next);
      next.srcObject = previous.srcObject;
      await next.play();
      previous.replaceWith(container);
    })()
  `,
    true,
  );
  await waitFor("an already-playing replacement inherits B", () => routedTo(b));

  // Simulate device changes in the preload's isolated world.
  const isolated = (code) =>
    player.executeJavaScriptInIsolatedWorld(999, [{ code }]);
  await isolated(`
    window.enumerate = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
    navigator.mediaDevices.enumerateDevices = async () => (await window.enumerate()).map(d =>
      ({ kind: d.kind, deviceId: d.deviceId, label: "HDMI" })
    );
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  `);
  await waitFor(
    "identical speaker labels are distinguishable",
    () => output.devices.map((d) => d.label).join() === "HDMI (1),HDMI (2)",
  );
  assert.deepEqual(
    output.devices.map((d) => d.id),
    [a, b],
  );
  await isolated(`
    navigator.mediaDevices.enumerateDevices = async () => { throw new Error("temporary failure"); };
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  `);
  await waitFor(
    "a failed scan preserves the working speaker",
    () =>
      output.error?.includes("speaker list") &&
      output.devices.length === 2 &&
      routedTo(b),
  );
  await isolated(`
    navigator.mediaDevices.enumerateDevices = () => new Promise(resolve => { window.stale = () => resolve([]); });
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
    navigator.mediaDevices.enumerateDevices = window.enumerate;
    void 0;
  `);
  refresh();
  await waitFor(
    "manual refresh retries discovery",
    () => !output.error && !output.devices[0].label.startsWith("HDMI"),
  );
  await isolated("window.stale()");
  await sleep(150);
  assert.equal(output.devices.length, 2);
  assert.ok(await routedTo(b));
  const disconnect = (id) =>
    isolated(`
    navigator.mediaDevices.enumerateDevices = async () => (await window.enumerate()).filter(d => d.deviceId !== ${JSON.stringify(id)});
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  `);
  const reconnect = () =>
    isolated(`
    navigator.mediaDevices.enumerateDevices = window.enumerate;
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  `);
  await disconnect(b);
  await waitFor("disconnect falls back to default", () => routedTo(""));
  assert.equal(await paused(), false);
  await reconnect();
  await waitFor("reconnect restores B", () => routedTo(b));

  // Changing only the checkbox must take effect on the current track.
  setPauseOnDisconnect(true);
  await disconnect(a);
  await waitFor(
    "removing another speaker leaves playback alone",
    async () =>
      output.devices.length === 1 && !(await paused()) && (await routedTo(b)),
  );
  await player.executeJavaScript(
    `
    const audio = document.querySelector("audio");
    audio.srcObject = document.querySelector("video").srcObject;
    audio.play();
  `,
    true,
  );
  player.send("audioOutput:watch", false);
  const beforeLoss = await position(other);
  await disconnect(b);
  await waitFor("both players pause with Settings closed", paused);
  assert.ok(await routedTo(b));
  await waitFor(
    "the independent stream keeps playing on its original output",
    async () =>
      (await position(other)) > beforeLoss &&
      (await other.executeJavaScript(
        'document.querySelector("video").sinkId',
      )) === "",
  );
  control.destroy();
  await player.executeJavaScript(
    `
    document.querySelector("video").play().catch(error => {
      if (error.name !== "AbortError") throw error;
    });
  `,
    true,
  );
  await waitFor(
    "Play cannot send music to default while the speaker is absent",
    paused,
  );
  await reconnect();
  refresh();
  await waitFor(
    "reconnecting leaves music paused",
    async () =>
      output.devices.length === 2 && (await routedTo(b)) && (await paused()),
  );
  await player.executeJavaScript(
    'document.querySelector("video").play()',
    true,
  );
  await waitFor(
    "manual Play works after reconnection",
    async () => !(await paused()) && (await routedTo(b)),
  );
  await disconnect(b);
  await waitFor("a second unplug pauses again", paused);
  choose("");
  await waitFor(
    "choosing System default releases the unavailable speaker",
    () => routedTo(""),
  );
  await player.executeJavaScript(
    'document.querySelector("video").play()',
    true,
  );
  await waitFor(
    "System default allows manual playback",
    async () => !(await paused()),
  );
  await reconnect();
  await waitFor(
    "returning speaker does not override System default",
    async () =>
      output.devices.length === 2 && (await routedTo("")) && !(await paused()),
  );
  choose(b);
  await waitFor("switching back to B succeeds", () => routedTo(b));

  // Fail just one element, then retry the same preference without changing it.
  await isolated(`
    window.setSink = HTMLMediaElement.prototype.setSinkId;
    HTMLMediaElement.prototype.setSinkId = function(id) {
      if (this.tagName === "VIDEO" && id === ${JSON.stringify(a)}) return Promise.reject(new Error("device busy"));
      return window.setSink.call(this, id);
    };
    void 0;
  `);
  choose(a);
  await waitFor(
    "protected switch failure pauses without falling back",
    async () =>
      output.error?.includes("press Play") &&
      (await paused()) &&
      (await player.executeJavaScript(
        'document.querySelector("video").sinkId',
      )) === b,
  );
  setPauseOnDisconnect(false);
  await waitFor(
    "partial failure returns both elements to default",
    () => output.error?.includes("retry") && routedTo(""),
  );
  await isolated(
    "HTMLMediaElement.prototype.setSinkId = window.setSink; void 0;",
  );
  refresh();
  await waitFor(
    "refresh retries the saved choice",
    () => !output.error && routedTo(a),
  );

  // Hold a driver request beyond the timeout and finish it after a newer choice.
  await isolated(`
    HTMLMediaElement.prototype.setSinkId = function(id) {
      if (this.tagName === "VIDEO" && id === ${JSON.stringify(b)}) {
        return new Promise((resolve, reject) => {
          window.finish = () => window.setSink.call(this, id).then(resolve, reject);
        });
      }
      return window.setSink.call(this, id);
    };
    void 0;
  `);
  choose(b);
  await waitFor("pending driver switch", () => isolated("!!window.finish"));
  choose("");
  await waitFor("a stalled switch cannot block a newer choice", () =>
    routedTo(""),
  );
  await isolated(
    "HTMLMediaElement.prototype.setSinkId = window.setSink; window.finish()",
  );
  await waitFor("late switch cannot override system default", () =>
    routedTo(""),
  );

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
  // Hold startup configuration until the first scan is set up to fail.
  const delayed = Promise.withResolvers();
  playbackRead = delayed.promise;
  await win.loadURL("https://music.youtube.com/watch?v=scan");
  await isolated(`
    navigator.mediaDevices.enumerateDevices = async () => { throw new Error("startup failure"); };
    void 0;
  `);
  output = undefined;
  refresh();
  playbackRead = playback;
  delayed.resolve(playback);
  await waitFor(
    "startup scan failure keeps a usable saved speaker",
    () => output?.error?.includes("speaker list") && routedTo(b),
  );
  player.send("audioOutput:watch", false);
  await win.loadURL("https://music.youtube.com/watch?v=test");
  await waitFor("reloaded player restores B", () => routedTo(b));
  refresh();
  await waitFor(
    "device reporting recovers after reload",
    () => !output.error && output.devices.length === 2,
  );

  await player.executeJavaScript(
    'window.saved = document.querySelector("video"); window.saved.remove()',
  );
  choose("");
  await waitFor("default selected with one player detached", () =>
    player.executeJavaScript('document.querySelector("audio").sinkId === ""'),
  );
  await player.executeJavaScript("document.body.append(window.saved)");
  await playTone(player);
  await waitFor("a reused player respects the reset on play", () =>
    routedTo(""),
  );
  choose(b);
  await waitFor("both elements switch again", () => routedTo(b));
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
