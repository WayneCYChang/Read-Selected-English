"use strict";

const STORAGE_KEY_VOICE_URI = "readWordVoiceURI";
const STORAGE_KEY_VOICE_NAME = "readWordVoiceName";
const STORAGE_KEY_VOICE_LANG = "readWordVoiceLang";

function getVoicesAsync() {
  return new Promise((resolve) => {
    const now = speechSynthesis.getVoices();
    if (now && now.length) {
      resolve(now);
      return;
    }

    const onChanged = () => {
      speechSynthesis.removeEventListener("voiceschanged", onChanged);
      resolve(speechSynthesis.getVoices() || []);
    };

    speechSynthesis.addEventListener("voiceschanged", onChanged);

    setTimeout(() => {
      speechSynthesis.removeEventListener("voiceschanged", onChanged);
      resolve(speechSynthesis.getVoices() || []);
    }, 800);
  });
}

async function getStoredVoiceURI() {
  try {
    const result = await chrome.storage.local.get([STORAGE_KEY_VOICE_URI]);
    const value = result?.[STORAGE_KEY_VOICE_URI];
    return typeof value === "string" && value.trim() ? value : "";
  } catch {
    return "";
  }
}

async function setStoredVoicePreference(preference) {
  try {
    const voiceURI = preference?.voiceURI ? String(preference.voiceURI) : "";
    const voiceName = preference?.voiceName ? String(preference.voiceName) : "";
    const voiceLang = preference?.voiceLang ? String(preference.voiceLang) : "";

    await chrome.storage.local.set({
      [STORAGE_KEY_VOICE_URI]: voiceURI,
      [STORAGE_KEY_VOICE_NAME]: voiceName,
      [STORAGE_KEY_VOICE_LANG]: voiceLang
    });
  } catch {
    // ignore
  }
}

async function getActiveTabId() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs && tabs[0];
  return tab && typeof tab.id === "number" ? tab.id : null;
}

async function sendSpeakSelection(tabId, preference) {
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: "READ_WORD_SPEAK_SELECTION",
      voiceURI: preference?.voiceURI || "",
      voiceName: preference?.voiceName || "",
      voiceLang: preference?.voiceLang || ""
    });
  } catch {
    // Content script may not run on restricted pages.
  }
}

(async () => {
  const voiceSelect = document.getElementById("voiceSelect");
  const saveBtn = document.getElementById("saveBtn");
  const speakBtn = document.getElementById("speakBtn");

  const savedVoiceURI = await getStoredVoiceURI();

  const voices = await getVoicesAsync();

  const voiceByUri = new Map();
  for (const v of voices) {
    const uri = String(v.voiceURI || "");
    if (uri) voiceByUri.set(uri, v);
  }

  voiceSelect.textContent = "";

  const autoOption = document.createElement("option");
  autoOption.value = "";
  autoOption.textContent = "Auto (English; en-GB preferred)";
  voiceSelect.appendChild(autoOption);

  for (const v of voices) {
    const opt = document.createElement("option");
    opt.value = String(v.voiceURI || "");
    const lang = String(v.lang || "").trim();
    const name = String(v.name || "Voice").trim();
    opt.textContent = lang ? `${name} (${lang})` : name;
    voiceSelect.appendChild(opt);
  }

  voiceSelect.value = savedVoiceURI || "";
  voiceSelect.disabled = false;

  function getCurrentPreferenceFromUI() {
    const voiceURI = String(voiceSelect.value || "");
    if (!voiceURI) {
      return { voiceURI: "", voiceName: "", voiceLang: "" };
    }
    const v = voiceByUri.get(voiceURI);
    return {
      voiceURI,
      voiceName: v ? String(v.name || "") : "",
      voiceLang: v ? String(v.lang || "") : ""
    };
  }

  saveBtn.addEventListener("click", async () => {
    await setStoredVoicePreference(getCurrentPreferenceFromUI());
    window.close();
  });

  speakBtn.addEventListener("click", async () => {
    const tabId = await getActiveTabId();
    if (tabId == null) return;
    await sendSpeakSelection(tabId, getCurrentPreferenceFromUI());
    window.close();
  });
})();
