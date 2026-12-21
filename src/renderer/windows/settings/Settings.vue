<script setup lang="ts">
import { computed, ref } from "vue";
import KeybindInput from "../../components/KeybindInput.vue";
import YTMDSetting from "../../components/YTMDSetting.vue";
import { AudioOutputState, StoreSchema, TrayIconStyle } from "~shared/store/schema";
import { AuthToken } from "~shared/integrations/companion-server/types";
import logo from "~assets/icons/ytmd.png";

declare const YTMD_GIT_COMMIT_HASH: string | undefined;
declare const YTMD_GIT_BRANCH: string | undefined;

const ytmdVersion = await window.ytmd.getAppVersion();
const ytmdCommitHash = YTMD_GIT_COMMIT_HASH?.substring(0, 7);
const ytmdBranch = YTMD_GIT_BRANCH;

const processVersions = window.ytmd.processVersions;

const isDarwin = window.ytmd.isDarwin;
const isLinux = window.ytmd.isLinux;

const tabs = [
  { id: 1, label: "General", icon: "settings_applications" },
  { id: 2, label: "Appearance", icon: "brush" },
  { id: 3, label: "Playback", icon: "music_note" },
  { id: 4, label: "Integrations", icon: "wifi_tethering" },
  { id: 5, label: "Shortcuts", icon: "keyboard" },
  { id: 99, label: "About", icon: "info" }
];
const currentTab = ref(1);
const requiresRestart = ref(false);
const checkingForUpdate = ref(false);
const updateAvailable = ref(await window.ytmd.isAppUpdateAvailable());
const updateNotAvailable = ref(false);
const updateDownloaded = ref(await window.ytmd.isAppUpdateDownloaded());

const store = window.ytmd.store;
const memoryStore = window.ytmd.memoryStore;
const safeStorage = window.ytmd.safeStorage;

const safeStorageAvailable = ref<boolean>(await memoryStore.get("safeStorageAvailable"));

const general: StoreSchema["general"] = await store.get("general");
const appearance: StoreSchema["appearance"] = await store.get("appearance");
const playback: StoreSchema["playback"] = await store.get("playback");
const integrations: StoreSchema["integrations"] = await store.get("integrations");
const shortcuts: StoreSchema["shortcuts"] = await store.get("shortcuts");
const lastFM: StoreSchema["lastfm"] = await store.get("lastfm");

const disableHardwareAcceleration = ref<boolean>(general.disableHardwareAcceleration);
const hideToTrayOnClose = ref<boolean>(general.hideToTrayOnClose);
const showNotificationOnSongChange = ref<boolean>(general.showNotificationOnSongChange);
const startOnBoot = ref<boolean>(general.startOnBoot);
const startMinimized = ref<boolean>(general.startMinimized);

const alwaysShowVolumeSlider = ref<boolean>(appearance.alwaysShowVolumeSlider);
const customCSSEnabled = ref<boolean>(appearance.customCSSEnabled);
const customCSSPath = ref<string>(appearance.customCSSPath);
const zoom = ref<number>(appearance.zoom);
const trayIconStyle = ref<number>(appearance.trayIconStyle);

const audioOutputId = ref(playback.audioOutputId ?? "");
const pauseOnOutputDisconnect = ref<boolean>(playback.pauseOnOutputDisconnect ?? false);
const continueWhereYouLeftOff = ref<boolean>(playback.continueWhereYouLeftOff);
const continueWhereYouLeftOffPaused = ref<boolean>(playback.continueWhereYouLeftOffPaused);
const enableSpeakerFill = ref<boolean>(playback.enableSpeakerFill);
const progressInTaskbar = ref<boolean>(playback.progressInTaskbar);
const ratioVolume = ref<boolean>(playback.ratioVolume);

const companionServerEnabled = ref<boolean>(integrations.companionServerEnabled);
// An unreadable token list must never be treated as an empty, editable list.
async function readCompanionTokens(encrypted: string | null): Promise<AuthToken[] | null> {
  if (!safeStorageAvailable.value) return null;
  if (encrypted == null) return [];
  try {
    const tokens = JSON.parse(await safeStorage.decryptString(encrypted));
    const fields = ["appId", "appName", "appVersion", "id", "token"];
    if (!Array.isArray(tokens) || !tokens.every(token => fields.every(field => typeof token?.[field] === "string"))) return null;
    return tokens;
  } catch {
    return null;
  }
}

let companionTokenBlob = integrations.companionServerAuthTokens;
const companionServerAuthTokens = ref<AuthToken[] | null>(await readCompanionTokens(companionTokenBlob));
const companionServerCORSWildcardEnabled = ref<boolean>(integrations.companionServerCORSWildcardEnabled);
const discordPresenceEnabled = ref<boolean>(integrations.discordPresenceEnabled);
const lastFMEnabled = ref<boolean>(integrations.lastFMEnabled);
const enhancedMediaServiceEnabled = ref<boolean>(integrations.enhancedMediaServiceEnabled);

const shortcutPlayPause = ref<string>(shortcuts.playPause);
const shortcutNext = ref<string>(shortcuts.next);
const shortcutPrevious = ref<string>(shortcuts.previous);
const shortcutThumbsUp = ref<string>(shortcuts.thumbsUp);
const shortcutThumbsDown = ref<string>(shortcuts.thumbsDown);
const shortcutVolumeUp = ref<string>(shortcuts.volumeUp);
const shortcutVolumeDown = ref<string>(shortcuts.volumeDown);
const shortcutVolumeMute = ref<string>(shortcuts.volumeMute);
const shortcutToggleShuffle = ref<string>(shortcuts.toggleShuffle);
const shortcutToggleRepeat = ref<string>(shortcuts.toggleRepeat);

const lastFMSessionKey = ref<string>(lastFM.sessionKey);
const scrobblePercent = ref<number>(lastFM.scrobblePercent);

store.onDidAnyChange(newState => {
  disableHardwareAcceleration.value = newState.general.disableHardwareAcceleration;
  hideToTrayOnClose.value = newState.general.hideToTrayOnClose;
  showNotificationOnSongChange.value = newState.general.showNotificationOnSongChange;
  startOnBoot.value = newState.general.startOnBoot;
  startMinimized.value = newState.general.startMinimized;

  alwaysShowVolumeSlider.value = newState.appearance.alwaysShowVolumeSlider;
  customCSSEnabled.value = newState.appearance.customCSSEnabled;
  customCSSPath.value = newState.appearance.customCSSPath;
  zoom.value = newState.appearance.zoom;
  trayIconStyle.value = newState.appearance.trayIconStyle;

  audioOutputId.value = newState.playback.audioOutputId ?? "";
  pauseOnOutputDisconnect.value = newState.playback.pauseOnOutputDisconnect ?? false;
  continueWhereYouLeftOff.value = newState.playback.continueWhereYouLeftOff;
  continueWhereYouLeftOffPaused.value = newState.playback.continueWhereYouLeftOffPaused;
  enableSpeakerFill.value = newState.playback.enableSpeakerFill;
  progressInTaskbar.value = newState.playback.progressInTaskbar;
  ratioVolume.value = newState.playback.ratioVolume;

  companionServerEnabled.value = newState.integrations.companionServerEnabled;
  const encrypted = newState.integrations.companionServerAuthTokens;
  if (encrypted !== companionTokenBlob) {
    companionTokenBlob = encrypted;
    companionServerAuthTokens.value = null;
    void readCompanionTokens(encrypted).then(tokens => {
      if (encrypted === companionTokenBlob) companionServerAuthTokens.value = tokens;
    });
  }
  companionServerCORSWildcardEnabled.value = newState.integrations.companionServerCORSWildcardEnabled;
  discordPresenceEnabled.value = newState.integrations.discordPresenceEnabled;
  lastFMEnabled.value = newState.integrations.lastFMEnabled;
  lastFMSessionKey.value = newState.lastfm.sessionKey;
  scrobblePercent.value = newState.lastfm.scrobblePercent;
  enhancedMediaServiceEnabled.value = newState.integrations.enhancedMediaServiceEnabled;

  shortcutPlayPause.value = newState.shortcuts.playPause;
  shortcutNext.value = newState.shortcuts.next;
  shortcutPrevious.value = newState.shortcuts.previous;
  shortcutThumbsUp.value = newState.shortcuts.thumbsUp;
  shortcutThumbsDown.value = newState.shortcuts.thumbsDown;
  shortcutVolumeUp.value = newState.shortcuts.volumeUp;
  shortcutVolumeDown.value = newState.shortcuts.volumeDown;
  shortcutVolumeMute.value = newState.shortcuts.volumeMute;
  shortcutToggleShuffle.value = newState.shortcuts.toggleShuffle;
  shortcutToggleRepeat.value = newState.shortcuts.toggleRepeat;
});

const discordPresenceConnectionFailed = ref<boolean>(await memoryStore.get("discordPresenceConnectionFailed"));

const shortcutsPlayPauseRegisterFailed = ref<boolean>(await memoryStore.get("shortcutsPlayPauseRegisterFailed"));
const shortcutsNextRegisterFailed = ref<boolean>(await memoryStore.get("shortcutsNextRegisterFailed"));
const shortcutsPreviousRegisterFailed = ref<boolean>(await memoryStore.get("shortcutsPreviousRegisterFailed"));
const shortcutsThumbsUpRegisterFailed = ref<boolean>(await memoryStore.get("shortcutsThumbsUpRegisterFailed"));
const shortcutsThumbsDownRegisterFailed = ref<boolean>(await memoryStore.get("shortcutsThumbsDownRegisterFailed"));
const shortcutsVolumeUpRegisterFailed = ref<boolean>(await memoryStore.get("shortcutsVolumeUpRegisterFailed"));
const shortcutsVolumeDownRegisterFailed = ref<boolean>(await memoryStore.get("shortcutsVolumeDownRegisterFailed"));
const shortcutsVolumeMuteRegisterFailed = ref<boolean>(await memoryStore.get("shortcutsVolumeMuteRegisterFailed"));
const shortcutsToggleShuffleRegisterFailed = ref<boolean>(await memoryStore.get("shortcutsToggleShuffleRegisterFailed"));
const shortcutsToggleRepeatRegisterFailed = ref<boolean>(await memoryStore.get("shortcutsToggleRepeatRegisterFailed"));

const companionServerAuthWindowEnabled = ref<boolean>(await memoryStore.get("companionServerAuthWindowEnabled"));

const autoUpdaterDisabled = ref<boolean>(await memoryStore.get("autoUpdaterDisabled"));

const lastFMAuthenticationStep = ref<number>(await memoryStore.get("lastFMAuthenticationStep"));

const audioOutput = ref<AudioOutputState>();
window.ytmd.onAudioOutput(state => {
  audioOutput.value = state;
});
function refreshAudioOutput() {
  audioOutput.value = undefined;
  window.ytmd.watchAudioOutput(true);
}
const selectedOutput = computed(() => audioOutput.value?.devices.find(device => device.id === audioOutputId.value));
const audioOutputHint = computed(() => {
  if (!audioOutput.value) return "Waiting for YouTube Music to list speakers.";
  if (audioOutput.value.error) return audioOutput.value.error;
  if (audioOutputId.value && !selectedOutput.value) {
    return pauseOnOutputDisconnect.value
      ? "Speaker unavailable. Reconnect it or choose another output, then press Play."
      : "Using the system default until your device reconnects.";
  }
  if (!audioOutput.value.devices.length) return "No other audio outputs found.";
  return "Only affects YouTube Music.";
});

memoryStore.onStateChanged(newState => {
  discordPresenceConnectionFailed.value = newState.discordPresenceConnectionFailed;

  shortcutsPlayPauseRegisterFailed.value = newState.shortcutsPlayPauseRegisterFailed;
  shortcutsNextRegisterFailed.value = newState.shortcutsNextRegisterFailed;
  shortcutsPreviousRegisterFailed.value = newState.shortcutsPreviousRegisterFailed;
  shortcutsThumbsUpRegisterFailed.value = newState.shortcutsThumbsUpRegisterFailed;
  shortcutsThumbsDownRegisterFailed.value = newState.shortcutsThumbsDownRegisterFailed;
  shortcutsVolumeUpRegisterFailed.value = newState.shortcutsVolumeUpRegisterFailed;
  shortcutsVolumeDownRegisterFailed.value = newState.shortcutsVolumeDownRegisterFailed;
  shortcutsVolumeMuteRegisterFailed.value = newState.shortcutsVolumeMuteRegisterFailed;
  shortcutsToggleShuffleRegisterFailed.value = newState.shortcutsToggleShuffleRegisterFailed;
  shortcutsToggleRepeatRegisterFailed.value = newState.shortcutsToggleRepeatRegisterFailed;

  companionServerAuthWindowEnabled.value = newState.companionServerAuthWindowEnabled;

  safeStorageAvailable.value = newState.safeStorageAvailable;

  autoUpdaterDisabled.value = newState.autoUpdaterDisabled;
  checkingForUpdate.value = newState.autoUpdaterChecking;
  updateAvailable.value = newState.autoUpdaterAvailable;
  updateNotAvailable.value = newState.autoUpdaterNotAvailable;
  updateDownloaded.value = newState.autoUpdaterDownloaded;

  lastFMAuthenticationStep.value = newState.lastFMAuthenticationStep;
});

async function memorySettingsChanged() {
  memoryStore.set("companionServerAuthWindowEnabled", companionServerAuthWindowEnabled.value);
}

async function settingsChanged() {
  store.set("general.hideToTrayOnClose", hideToTrayOnClose.value);
  store.set("general.showNotificationOnSongChange", showNotificationOnSongChange.value);
  store.set("general.startOnBoot", startOnBoot.value);
  store.set("general.startMinimized", startMinimized.value);
  store.set("general.disableHardwareAcceleration", disableHardwareAcceleration.value);

  store.set("appearance.alwaysShowVolumeSlider", alwaysShowVolumeSlider.value);
  store.set("appearance.customCSSEnabled", customCSSEnabled.value);
  store.set("appearance.zoom", zoom.value);
  store.set("appearance.trayIconStyle", trayIconStyle.value);

  store.set("playback.continueWhereYouLeftOff", continueWhereYouLeftOff.value);
  store.set("playback.continueWhereYouLeftOffPaused", continueWhereYouLeftOffPaused.value);
  store.set("playback.progressInTaskbar", progressInTaskbar.value);
  store.set("playback.enableSpeakerFill", enableSpeakerFill.value);
  store.set("playback.ratioVolume", ratioVolume.value);

  store.set("integrations.companionServerEnabled", companionServerEnabled.value);
  store.set("integrations.companionServerCORSWildcardEnabled", companionServerCORSWildcardEnabled.value);
  store.set("integrations.discordPresenceEnabled", discordPresenceEnabled.value);
  store.set("integrations.lastFMEnabled", lastFMEnabled.value);
  store.set("lastfm.scrobblePercent", scrobblePercent.value);
  store.set("integrations.enhancedMediaServiceEnabled", enhancedMediaServiceEnabled.value);

  store.set("shortcuts.playPause", shortcutPlayPause.value);
  store.set("shortcuts.next", shortcutNext.value);
  store.set("shortcuts.previous", shortcutPrevious.value);
  store.set("shortcuts.thumbsUp", shortcutThumbsUp.value);
  store.set("shortcuts.thumbsDown", shortcutThumbsDown.value);
  store.set("shortcuts.volumeUp", shortcutVolumeUp.value);
  store.set("shortcuts.volumeDown", shortcutVolumeDown.value);
  store.set("shortcuts.volumeMute", shortcutVolumeMute.value);
  store.set("shortcuts.toggleShuffle", shortcutToggleShuffle.value);
  store.set("shortcuts.toggleRepeat", shortcutToggleRepeat.value);
}

async function settingChangedRequiresRestart() {
  requiresRestart.value = true;
  settingsChanged();
}

async function settingChangedFile(event: Event) {
  const target = event.target as HTMLInputElement;

  const setting = target.dataset.setting;
  if (!setting) {
    throw new Error("No setting specified in File Input");
  }

  store.set(setting, target.files.length > 0 ? window.ytmd.getTrueFilePath(target.files[0]) : null);

  target.value = null;
}

async function restartDiscordPresence() {
  discordPresenceEnabled.value = false;
  await settingsChanged();
  discordPresenceEnabled.value = true;
  await settingsChanged();
}

async function deleteCompanionAuthToken(appId: string) {
  const tokens = companionServerAuthTokens.value;
  if (!tokens || !safeStorageAvailable.value) return;
  const remaining = tokens.filter(token => token.appId !== appId);
  if (remaining.length === tokens.length) return;
  const encrypted = await safeStorage.encryptString(JSON.stringify(remaining));
  if (tokens === companionServerAuthTokens.value && safeStorageAvailable.value) store.set("integrations.companionServerAuthTokens", encrypted);
}

function removeCustomCSSPath() {
  store.set("appearance.customCSSPath", null);
}

function changeTab(newTab: number) {
  if (newTab === 3) refreshAudioOutput();
  else if (currentTab.value === 3) window.ytmd.watchAudioOutput(false);
  currentTab.value = newTab;
}

function restartApplication() {
  window.ytmd.restartApplication();
}

function restartApplicationForUpdate() {
  window.ytmd.restartApplicationForUpdate();
}

function checkForUpdates() {
  window.ytmd.checkForUpdates();
  checkingForUpdate.value = true;
}

async function logoutLastFM() {
  store.set("lastfm.sessionKey", null);
  lastFMEnabled.value = false;
  lastFMSessionKey.value = null;
  await settingsChanged();
}

function stepLastFMAuth() {
  window.ytmd.lastFMStepAuthenticate();
}
</script>

<template>
  <div class="settings-container">
    <div class="content-container">
      <nav class="sidebar" aria-label="Settings">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          :aria-current="currentTab === tab.id ? 'page' : undefined"
          @click="changeTab(tab.id)"
        >
          <span class="material-symbols-outlined" aria-hidden="true">{{ tab.icon }}</span>{{ tab.label }}
        </button>
      </nav>
      <div class="content">
        <div
          v-if="requiresRestart"
          class="restart-banner"
        >
          <p class="message">
            <span class="material-symbols-outlined">autorenew</span> Restart app to apply changes
          </p>
          <button
            class="restart-button"
            @click="restartApplication"
          >
            Restart
          </button>
        </div>
        <div
          v-if="currentTab === 1"
          class="general-tab"
        >
          <YTMDSetting
            v-if="!isDarwin"
            v-model="hideToTrayOnClose"
            type="checkbox"
            name="Hide to tray on close"
            @change="settingsChanged"
          />
          <YTMDSetting
            v-model="showNotificationOnSongChange"
            type="checkbox"
            name="Show notification on song change"
            @change="settingsChanged"
          />
          <YTMDSetting
            v-model="startOnBoot"
            type="checkbox"
            name="Start on boot"
            @change="settingsChanged"
          />
          <!--<div class="setting">
            <p>Start minimized</p>
            <input v-model="startMinimized" @change="settingsChanged" class="toggle" type="checkbox" />
          </div>-->
          <YTMDSetting
            v-model="disableHardwareAcceleration"
            type="checkbox"
            restart-required
            name="Disable hardware acceleration"
            @change="settingChangedRequiresRestart"
          />
        </div>

        <div
          v-if="currentTab === 2"
          class="appearance-tab"
        >
          <YTMDSetting
            v-model="alwaysShowVolumeSlider"
            type="checkbox"
            name="Always show volume slider"
            description="This feature only works on the old player bar and may not work for you"
            @change="settingsChanged"
          />
          <YTMDSetting
            v-model="customCSSEnabled"
            type="checkbox"
            name="Custom CSS"
            @change="settingsChanged"
          />
          <YTMDSetting
            v-if="customCSSEnabled"
            v-model="customCSSPath"
            type="file"
            indented
            bind-setting="appearance.customCSSPath"
            name="Custom CSS file path"
            @file-change="settingChangedFile"
            @clear="removeCustomCSSPath"
          />
          <YTMDSetting
            v-model="zoom"
            type="range"
            max="300"
            min="30"
            step="10"
            name="Zoom"
            @change="settingsChanged"
          />
          <YTMDSetting
            v-if="isLinux"
            v-model="trayIconStyle"
            :options-map="{ [TrayIconStyle.Auto]: 'Auto', [TrayIconStyle.White]: 'White', [TrayIconStyle.Black]: 'Black' }"
            type="select"
            name="Tray icon style"
            @change="settingsChanged"
          />
        </div>

        <div
          v-if="currentTab === 3"
          class="playback-tab"
        >
          <div class="setting audio-output">
            <div class="name-with-description">
              <p class="name"><label for="audio-output">Audio output</label></p>
              <p
                id="audio-output-hint"
                class="description"
                role="status"
              >{{ audioOutputHint }}</p>
            </div>
            <div class="output-controls">
              <select
                id="audio-output"
                v-model="audioOutputId"
                aria-describedby="audio-output-hint"
                :title="selectedOutput?.label"
                @change="store.set('playback.audioOutputId', audioOutputId)"
              >
                <option value="">System default</option>
                <option
                  v-if="audioOutputId && !selectedOutput"
                  :value="audioOutputId"
                  disabled
                >{{ audioOutput ? "Saved device (unavailable)" : "Saved device" }}</option>
                <option
                  v-for="device in audioOutput?.devices"
                  :key="device.id"
                  :value="device.id"
                >{{ device.label }}</option>
              </select>
              <button
                type="button"
                class="refresh-output material-symbols-outlined"
                aria-label="Refresh speakers and retry selection"
                title="Refresh speakers and retry selection"
                @click="refreshAudioOutput"
              >refresh</button>
            </div>
          </div>
          <YTMDSetting
            v-if="audioOutputId"
            v-model="pauseOnOutputDisconnect"
            type="checkbox"
            indented
            name="Pause when selected speaker disconnects"
            description="Music stays paused after reconnection until you press Play."
            @change="store.set('playback.pauseOnOutputDisconnect', pauseOnOutputDisconnect)"
          />
          <YTMDSetting
            v-model="continueWhereYouLeftOff"
            name="Continue where you left off"
            description="If you're signed in this feature can be turned off"
            type="checkbox"
            @change="settingsChanged"
          />
          <YTMDSetting
            v-if="continueWhereYouLeftOff"
            v-model="continueWhereYouLeftOffPaused"
            type="checkbox"
            indented
            name="Pause on application launch"
            @change="settingsChanged"
          />
          <YTMDSetting
            v-model="progressInTaskbar"
            type="checkbox"
            name="Show track progress on taskbar"
            @change="settingsChanged"
          />
          <YTMDSetting
            v-model="enableSpeakerFill"
            type="checkbox"
            restart-required
            name="Enable speaker fill"
            @change="settingChangedRequiresRestart"
          />
          <YTMDSetting
            v-model="ratioVolume"
            type="checkbox"
            name="Ratio volume"
            @change="settingsChanged"
          />
        </div>

        <div
          v-if="currentTab === 4"
          class="integrations-tab"
        >
          <YTMDSetting
            v-model="companionServerEnabled"
            type="checkbox"
            name="Companion server"
            :disabled="!safeStorageAvailable"
            disabled-message="This integration cannot be enabled due to safeStorage being unavailable"
            @change="settingsChanged"
          />
          <YTMDSetting
            v-if="companionServerEnabled && safeStorageAvailable"
            v-model="companionServerCORSWildcardEnabled"
            type="checkbox"
            indented
            name="Allow browser communication"
            description="This setting could be dangerous as it allows any website you visit to communicate with the companion server"
            @change="settingsChanged"
          />
          <YTMDSetting
            v-if="companionServerEnabled && safeStorageAvailable"
            v-model="companionServerAuthWindowEnabled"
            type="checkbox"
            indented
            name="Enable companion authorization"
            :disabled="companionServerAuthTokens === null"
            disabled-message="Saved companion authorizations could not be read. Reopen Settings to try again."
            description="Automatically disables after the first successful authorization or 5 minutes has passed"
            @change="memorySettingsChanged"
          />
          <YTMDSetting
            v-if="companionServerEnabled && safeStorageAvailable && companionServerAuthTokens !== null"
            type="custom"
            flex-column
            indented
            name="Authorized companions"
            description="This is a list of companions that currently have access to the companion server"
            @change="settingsChanged"
          >
            <table class="authorized-companions-table">
              <thead>
                <tr>
                  <th class="companion">
                    Companion
                  </th>
                  <th class="version">
                    Version
                  </th>
                  <th class="controls" />
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="authToken in companionServerAuthTokens"
                  :key="authToken.appId"
                >
                  <td class="companion">
                    <span class="name">{{ authToken.appName }}</span><br>
                    <span class="id">{{ authToken.appId }}</span>
                  </td>
                  <td class="version">
                    {{ authToken.appVersion }}
                  </td>
                  <td class="controls">
                    <button @click="deleteCompanionAuthToken(authToken.appId)">
                      <span class="material-symbols-outlined">delete</span>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
            <div
              v-if="companionServerAuthTokens.length === 0"
              class="no-authorized-companions"
            >
              No authorized companions
            </div>
          </YTMDSetting>
          <YTMDSetting
            v-model="discordPresenceEnabled"
            type="checkbox"
            name="Discord rich presence"
            @change="settingsChanged"
          />
          <div
            v-if="discordPresenceEnabled && discordPresenceConnectionFailed"
            class="setting indented"
          >
            <p class="discord-failure">
              Discord connection could not be established after 30 attempts
            </p>
            <button @click="restartDiscordPresence">
              Retry
            </button>
          </div>
          <YTMDSetting
            v-model="lastFMEnabled"
            type="checkbox"
            name="Last.fm scrobbling"
            :disabled="!safeStorageAvailable"
            disabled-message="This integration cannot be enabled due to safeStorage being unavailable"
            @change="settingsChanged"
          />
          <div
            v-if="lastFMEnabled"
            class="setting indented"
          >
            <div class="name-with-description">
              <p class="description">
                User is Authenticated:
                <span
                  v-if="lastFMSessionKey"
                  style="color: #4caf50"
                >Yes</span>
                <span
                  v-else
                  style="color: #ff1100"
                >No</span>
              </p>
            </div>
            <button
              v-if="lastFMSessionKey"
              @click="logoutLastFM"
            >
              Logout
            </button>
          </div>
          <div
            v-if="lastFMEnabled && lastFMAuthenticationStep === 0"
            class="setting indented"
          >
            <p>
              Continue setup in your browser then come back here when you're done
            </p>
            <button @click="stepLastFMAuth">
              Authorize Last.fm in browser
            </button>
          </div>
          <div
            v-if="lastFMEnabled && lastFMAuthenticationStep === 1"
            class="setting indented"
          >
            <p>
              After you're done in the browser click "Finish Last.fm authentication"
            </p>
            <button @click="stepLastFMAuth">
              Finish Last.fm authentication
            </button>
          </div>
          <YTMDSetting
            v-if="lastFMEnabled"
            v-model="scrobblePercent"
            class="settings indented"
            type="range"
            name="Scrobble percent"
            description="Determines when a song is scrobbled"
            min="50"
            max="95"
            step="5"
            @change="settingsChanged"
          />
          <YTMDSetting
            v-model="enhancedMediaServiceEnabled"
            type="checkbox"
            restart-required
            name="Enhanced media service"
            description="An enhanced media service that can provide better media button controls"
            :disabled="isDarwin"
            disabled-message="This integration is not available on your platform"
            beta
            @change="settingChangedRequiresRestart"
          />
        </div>

        <div
          v-if="currentTab === 5"
          class="shortcuts-tab"
        >
          <div class="setting">
            <p class="shortcut-title">
              Play/Pause<span
                v-if="shortcutsPlayPauseRegisterFailed"
                class="material-symbols-outlined register-error"
                title="Failed to register keybind. Does another application have this keybind?"
              >error</span>
            </p>
            <KeybindInput
              v-model="shortcutPlayPause"
              @change="settingsChanged"
            />
          </div>
          <div class="setting">
            <p class="shortcut-title">
              Next<span
                v-if="shortcutsNextRegisterFailed"
                class="material-symbols-outlined register-error"
                title="Failed to register keybind. Does another application have this keybind?"
              >error</span>
            </p>
            <KeybindInput
              v-model="shortcutNext"
              @change="settingsChanged"
            />
          </div>
          <div class="setting">
            <p class="shortcut-title">
              Previous<span
                v-if="shortcutsPreviousRegisterFailed"
                class="material-symbols-outlined register-error"
                title="Failed to register keybind. Does another application have this keybind?"
              >error</span>
            </p>
            <KeybindInput
              v-model="shortcutPrevious"
              @change="settingsChanged"
            />
          </div>
          <div class="setting">
            <p class="shortcut-title">
              Thumbs Up<span
                v-if="shortcutsThumbsUpRegisterFailed"
                class="material-symbols-outlined register-error"
                title="Failed to register keybind. Does another application have this keybind?"
              >error</span>
            </p>
            <KeybindInput
              v-model="shortcutThumbsUp"
              @change="settingsChanged"
            />
          </div>
          <div class="setting">
            <p class="shortcut-title">
              Thumbs Down<span
                v-if="shortcutsThumbsDownRegisterFailed"
                class="material-symbols-outlined register-error"
                title="Failed to register keybind. Does another application have this keybind?"
              >error</span>
            </p>
            <KeybindInput
              v-model="shortcutThumbsDown"
              @change="settingsChanged"
            />
          </div>
          <div class="setting">
            <p class="shortcut-title">
              Increase Volume<span
                v-if="shortcutsVolumeUpRegisterFailed"
                class="material-symbols-outlined register-error"
                title="Failed to register keybind. Does another application have this keybind?"
              >error</span>
            </p>
            <KeybindInput
              v-model="shortcutVolumeUp"
              @change="settingsChanged"
            />
          </div>
          <div class="setting">
            <p class="shortcut-title">
              Decrease Volume<span
                v-if="shortcutsVolumeDownRegisterFailed"
                class="material-symbols-outlined register-error"
                title="Failed to register keybind. Does another application have this keybind?"
              >error</span>
            </p>
            <KeybindInput
              v-model="shortcutVolumeDown"
              @change="settingsChanged"
            />
          </div>
          <div class="setting">
            <p class="shortcut-title">
              Mute Volume<span
                v-if="shortcutsVolumeMuteRegisterFailed"
                class="material-symbols-outlined register-error"
                title="Failed to register keybind. Does another application have this keybind?"
              >error</span>
            </p>
            <KeybindInput
              v-model="shortcutVolumeMute"
              @change="settingsChanged"
            />
          </div>
          <div class="setting">
            <p class="shortcut-title">
              Toggle Shuffle<span
                v-if="shortcutsToggleShuffleRegisterFailed"
                class="material-symbols-outlined register-error"
                title="Failed to register keybind. Does another application have this keybind?"
              >error</span>
            </p>
            <KeybindInput
              v-model="shortcutToggleShuffle"
              @change="settingsChanged"
            />
          </div>
          <div class="setting">
            <p class="shortcut-title">
              Toggle Repeat<span
                v-if="shortcutsToggleRepeatRegisterFailed"
                class="material-symbols-outlined register-error"
                title="Failed to register keybind. Does another application have this keybind?"
              >error</span>
            </p>
            <KeybindInput
              v-model="shortcutToggleRepeat"
              @change="settingsChanged"
            />
          </div>
        </div>

        <div
          v-if="currentTab === 99"
          class="about-tab"
        >
          <img
            class="icon"
            :src="logo"
          >
          <h2 class="app-name">
            YTMDesktop
          </h2>
          <p class="made-by">
            Made by YTMDesktop Team
          </p>
          <template v-if="!autoUpdaterDisabled">
            <button
              v-if="!updateDownloaded"
              :disabled="!(!checkingForUpdate && !updateAvailable && !updateDownloaded)"
              class="update-check-button"
              @click="checkForUpdates"
            >
              <span class="material-symbols-outlined">update</span>Check for updates
            </button>
            <button
              v-if="updateDownloaded"
              class="update-button"
              @click="restartApplicationForUpdate"
            >
              <span class="material-symbols-outlined">upgrade</span>Restart to update
            </button>
            <p
              v-if="checkingForUpdate && !updateAvailable && !updateDownloaded"
              class="updating"
            >
              <span class="material-symbols-outlined">progress_activity</span>Checking for updates...
            </p>
            <p
              v-if="updateAvailable && !updateDownloaded"
              class="updating"
            >
              <span class="material-symbols-outlined">progress_activity</span>Downloading update...
            </p>
            <p
              v-if="updateNotAvailable"
              class="no-update"
            >
              Update not available
            </p>
          </template>
          <template v-if="autoUpdaterDisabled">
            <button
              disabled
              class="update-check-button"
            >
              <span class="material-symbols-outlined">update</span>Check for updates
            </button>
            <p class="no-auto-updater">
              Auto updater disabled
            </p>
            <p class="no-auto-updater">
              Platform or build does not support automatic updates
            </p>
          </template>
          <span class="version-info">
            <p>Version: {{ ytmdVersion }}</p>
            <p>Branch: {{ ytmdBranch ?? "None" }}</p>
            <p>Commit: {{ ytmdCommitHash ?? "None" }}</p>
            <div class="divider"></div>
            <p>Electron: {{ processVersions.electron }}</p>
            <p>Chrome: {{ processVersions.chrome }}</p>
          </span>
          <div class="links">
            <a
              href="https://github.com/ytmdesktop/ytmdesktop"
              target="_blank"
            >GitHub</a>
            <a
              href="https://ytmdesktop.github.io/"
              target="_blank"
            >Website</a>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings-container {
  user-select: none;
}

.content-container {
  display: flex;
  height: 100%;
}

.content {
  overflow: auto;
  flex-grow: 1;
  padding: 4px 16px;
}

.content::-webkit-scrollbar {
  width: 12px;
}

.content::-webkit-scrollbar-track {
  background: #212121;
}

.content::-webkit-scrollbar-thumb {
  background-color: #414141;
}

.sidebar {
  width: 25%;
  min-width: 25%;
  margin: unset;
  padding: unset;
  height: 100%;
  border-right: 1px solid #212121;
  display: flex;
  flex-direction: column;
}

.sidebar button {
  margin: 0;
  background: transparent;
  border-radius: 0;
  font: inherit;
  display: flex;
  align-items: center;
  padding: 16px;
  cursor: pointer;
  color: #bbbbbb;
}

.sidebar button .material-symbols-outlined {
  font-size: 28px;
  font-variation-settings:
    "FILL" 0,
    "wght" 100,
    "GRAD" 0,
    "opsz" 28;
}

.sidebar button:hover {
  background-color: #111111;
}

.sidebar button[aria-current] {
  background-color: #212121;
  color: #eeeeee;
}

.sidebar button .material-symbols-outlined {
  margin-right: 8px;
}

.sidebar button:last-child {
  margin-top: auto;
}

.sidebar button:focus-visible,
.output-controls :focus-visible {
  outline: 2px solid #eeeeee;
  outline-offset: -2px;
}

.setting {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.setting.indented {
  margin-left: 12px;
  padding-left: 12px;
  border-left: 1px solid #212121;
}

.name-with-description .name {
  margin-bottom: unset;
}

.name-with-description .description {
  margin-top: 4px;
  color: #969696;
}

.audio-output {
  gap: 12px;
}

.output-controls {
  display: flex;
  gap: 6px;
  width: 260px;
  max-width: 50%;
  flex-shrink: 0;
}

.audio-output select {
  color-scheme: dark;
  flex: 1;
  min-width: 0;
  background-color: #212121;
  color: inherit;
  font: inherit;
  padding: 8px;
  border: 1px solid #414141;
  border-radius: 4px;
  text-overflow: ellipsis;
  cursor: pointer;
}

.refresh-output {
  margin: 0;
  padding: 0;
  display: grid;
  place-items: center;
  width: 36px;
  background: transparent;
  border: 1px solid #414141;
  border-radius: 4px;
  color: inherit;
  cursor: pointer;
}

.refresh-output:hover {
  background: #212121;
}

.about-tab {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-direction: column;
  height: 100%;
}

.icon {
  width: 128px;
  height: 128px;
  margin-bottom: 16px;
}

.app-name {
  margin: 0;
}

.version-info p {
  margin: 4px 0;
  color: #bbbbbb;
}

.version-info .divider {
  background-color: #414141;
  height: 1px;
  margin: 8px 0;
}

.made-by {
  margin: 16px 0;
}

.links {
  margin-top: 32px;
  width: 100%;
  display: flex;
  justify-content: space-evenly;
}

.links a {
  color: #bbbbbb;
}

.restart-banner {
  background-color: #f44336;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.restart-banner .message {
  display: flex;
  align-items: center;
}

.restart-banner .message .material-symbols-outlined {
  margin: 0 8px;
}

.restart-banner .restart-button {
  margin: 0 8px;
  background-color: transparent;
  border: 1px solid #ffffff;
  border-radius: 4px;
  padding: 8px 16px;
  cursor: pointer;
}

.update-check-button {
  display: flex;
  align-items: center;
  background-color: transparent;
  border: 1px solid #ffffff;
  border-radius: 4px;
  padding: 4px 8px;
  margin-bottom: 8px;
  cursor: pointer;
}

.update-check-button:disabled {
  border: 1px solid #888888;
  cursor: not-allowed;
}

.updating,
.no-update {
  display: flex;
  align-items: center;
  color: #888888;
  margin: 0 0 8px 0;
}

.no-auto-updater {
  display: flex;
  align-items: center;
  color: #888888;
  margin: 0 0 8px 0;
}

.updating .material-symbols-outlined {
  animation: rotation 1s infinite linear;
}

@keyframes rotation {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(359deg);
  }
}

.update-button {
  display: flex;
  align-items: center;
  background-color: #f44336;
  border: none;
  border-radius: 4px;
  padding: 4px 8px;
  margin-bottom: 8px;
  cursor: pointer;
}

.update-check-button .material-symbols-outlined,
.updating .material-symbols-outlined,
.update-button .material-symbols-outlined {
  margin-right: 4px;
}

.version-info {
  user-select: text;
}

.setting.disabled {
  color: #c6c6c6;
}

.authorized-companions-table {
  width: 100%;
  table-layout: fixed;
}

.authorized-companions-table tr .companion {
  width: 70%;
  word-wrap: break-word;
}

.authorized-companions-table tr .companion .id {
  color: #969696;
  font-size: 14px;
}

.authorized-companions-table tbody tr .version {
  word-wrap: break-word;
}

.authorized-companions-table tr th,
.authorized-companions-table tr td {
  padding: 4px;
}

.authorized-companions-table th {
  text-align: left;
}

.authorized-companions-table thead tr th {
  border-bottom: 1px solid #212121;
}
.authorized-companions-table thead tr .controls {
  width: 48px;
}

.authorized-companions-table tbody button {
  border-radius: 4px;
  padding: 4px;
  display: flex;
  align-items: center;
  background-color: #212121;
  cursor: pointer;
  border: none;
}

.no-authorized-companions {
  color: #bbbbbb;
  padding: 4px;
}

.discord-failure {
  margin: 0;
  color: #969696;
}

button {
  margin: 3px 3px 3px 4px;
  border-radius: 4px;
  padding: 8px;
  display: flex;
  align-items: center;
  background-color: #212121;
  cursor: pointer;
  border: none;
}

.shortcuts-tab .shortcut-title {
  display: flex;
  justify-content: center;
  align-items: center;
}

.shortcuts-tab .shortcut-title .register-error {
  margin-left: 4px;
  color: #f44336;
}
</style>
