(() => {
  "use strict";

  // Root container for DOM injection (keeps the page clean and avoids global pollution).
  const ROOT_ATTR = "data-read-word-root";
  const BUTTON_ATTR = "data-read-word-button";

  // Minimal selection validation: English-looking text (letters, spaces, common punctuation).
  // This intentionally rejects numbers and non-Latin characters to match the prompt.
  const ENGLISH_LIKE_RE = /^[A-Za-z\s\n\r\t.,!?;:'"()\[\]{}\-–—/\\]+$/;

  const UI = {
    root: null,
    button: null,
    lastText: "",
    lastRect: null,
    cleanupTimer: null,
    isSpeaking: false
  };

  const STORAGE_KEY_VOICE_MODE = "readWordVoiceMode";
  const STORAGE_KEY_VOICE_URI = "readWordVoiceURI";
  const STORAGE_KEY_VOICE_NAME = "readWordVoiceName";
  const STORAGE_KEY_VOICE_LANG = "readWordVoiceLang";

  async function getStoredVoicePreference() {
    // Returns: { voiceURI: string|null, voiceName: string|null, voiceLang: string|null, mode: 'auto'|'en-GB'|'en-US' }
    // mode is kept for backward compatibility with older versions that stored VoiceMode.
    try {
      if (typeof chrome === "undefined" || !chrome?.storage?.local) {
        return { voiceURI: null, voiceName: null, voiceLang: null, mode: "auto" };
      }
      const result = await chrome.storage.local.get([
        STORAGE_KEY_VOICE_URI,
        STORAGE_KEY_VOICE_NAME,
        STORAGE_KEY_VOICE_LANG,
        STORAGE_KEY_VOICE_MODE
      ]);
      const voiceURI = typeof result?.[STORAGE_KEY_VOICE_URI] === "string" && result[STORAGE_KEY_VOICE_URI].trim()
        ? result[STORAGE_KEY_VOICE_URI]
        : null;

      const voiceName = typeof result?.[STORAGE_KEY_VOICE_NAME] === "string" && result[STORAGE_KEY_VOICE_NAME].trim()
        ? result[STORAGE_KEY_VOICE_NAME]
        : null;

      const voiceLang = typeof result?.[STORAGE_KEY_VOICE_LANG] === "string" && result[STORAGE_KEY_VOICE_LANG].trim()
        ? result[STORAGE_KEY_VOICE_LANG]
        : null;

      const modeRaw = result?.[STORAGE_KEY_VOICE_MODE];
      const mode = modeRaw === "en-GB" || modeRaw === "en-US" || modeRaw === "auto" ? modeRaw : "auto";
      return { voiceURI, voiceName, voiceLang, mode };
    } catch (_) {
      return { voiceURI: null, voiceName: null, voiceLang: null, mode: "auto" };
    }
  }

  function ensureRoot() {
    if (UI.root && document.contains(UI.root)) return UI.root;

    const root = document.createElement("div");
    root.setAttribute(ROOT_ATTR, "");

    // High z-index and fixed positioning so it stays visible regardless of page styles.
    // No custom colors/shadows/fonts beyond simple defaults.
    root.style.position = "fixed";
    root.style.left = "0";
    root.style.top = "0";
    root.style.width = "0";
    root.style.height = "0";
    root.style.zIndex = "2147483647";
    root.style.pointerEvents = "none";

    document.documentElement.appendChild(root);
    UI.root = root;
    return root;
  }

  function removeButton() {
    if (UI.cleanupTimer) {
      clearTimeout(UI.cleanupTimer);
      UI.cleanupTimer = null;
    }

    if (UI.button && UI.button.parentNode) UI.button.parentNode.removeChild(UI.button);
    UI.button = null;
    UI.lastRect = null;
    UI.lastText = "";
  }

  function getSelectionText() {
    const selection = window.getSelection();
    if (!selection) return "";
    if (selection.rangeCount === 0) return "";
    return String(selection.toString() || "").trim();
  }

  function getSelectionRect() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;

    const range = selection.getRangeAt(0);

    // Prefer client rects (handles multi-line selections). Use the last rect to place icon near end.
    const rects = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0);
    if (rects.length > 0) return rects[rects.length - 1];

    const rect = range.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return rect;
  }

  function looksLikeEnglish(text) {
    if (!text) return false;
    if (text.length < 1) return false;

    // Keep it simple and strict per prompt.
    return ENGLISH_LIKE_RE.test(text);
  }

  function positionButton(rect) {
    if (!UI.button) return;

    // Place at bottom-right corner of the selected text, with a small offset.
    const offset = 6;
    const btnRect = UI.button.getBoundingClientRect();
    const btnW = btnRect.width || 28;
    const btnH = btnRect.height || 22;

    let left = rect.right + offset;
    let top = rect.bottom + offset;

    left = Math.min(window.innerWidth - 8 - btnW, Math.max(8, left));
    top = Math.min(window.innerHeight - 8 - btnH, Math.max(8, top));

    UI.button.style.left = `${left}px`;
    UI.button.style.top = `${top}px`;
  }

  function createButton() {
    ensureRoot();

    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute(BUTTON_ATTR, "");
    btn.setAttribute("aria-label", "Read selection aloud");

    // Pointer events enabled only on the button itself.
    btn.style.pointerEvents = "auto";
    btn.style.position = "fixed";
    btn.style.transform = "none";

    // Keep UI minimal; don’t assume fonts/colors from the page.
    btn.style.padding = "4px 6px";
    btn.style.border = "1px solid rgba(0,0,0,0.25)";
    btn.style.borderRadius = "10px";
    btn.style.background = "rgba(255,255,255,0.95)";
    btn.style.color = "#000";
    btn.style.cursor = "pointer";
    btn.style.fontSize = "14px";
    btn.style.lineHeight = "1";

    btn.textContent = "🔊";

    // Prevent selection changes when clicking the button.
    btn.addEventListener(
      "mousedown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
      },
      true
    );

    btn.addEventListener(
      "click",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        speakWithStoredMode(UI.lastText);
      },
      true
    );

    UI.root.appendChild(btn);
    UI.button = btn;
    return btn;
  }

  function showButtonForSelection(text, rect) {
    UI.lastText = text;
    UI.lastRect = rect;

    if (!UI.button) createButton();
    positionButton(rect);

    // Some pages may reflow immediately after selection; re-position once shortly after.
    if (UI.cleanupTimer) clearTimeout(UI.cleanupTimer);
    UI.cleanupTimer = setTimeout(() => {
      if (!UI.lastRect) return;
      positionButton(UI.lastRect);
    }, 50);
  }

  // --- Speech synthesis (en-GB preferred) ---

  function getVoicesAsync() {
    return new Promise((resolve) => {
      const voicesNow = speechSynthesis.getVoices();
      if (voicesNow && voicesNow.length) {
        resolve(voicesNow);
        return;
      }

      const onVoicesChanged = () => {
        speechSynthesis.removeEventListener("voiceschanged", onVoicesChanged);
        resolve(speechSynthesis.getVoices() || []);
      };

      speechSynthesis.addEventListener("voiceschanged", onVoicesChanged);

      // Fallback: resolve anyway if voiceschanged doesn't fire.
      setTimeout(() => {
        speechSynthesis.removeEventListener("voiceschanged", onVoicesChanged);
        resolve(speechSynthesis.getVoices() || []);
      }, 800);
    });
  }

  function pickBestVoice(voices, preference) {
    if (!Array.isArray(voices) || voices.length === 0) return null;

    const prefVoiceURI = preference?.voiceURI ? String(preference.voiceURI) : "";
    if (prefVoiceURI) {
      const exact = voices.find(v => String(v.voiceURI || "") === prefVoiceURI);
      if (exact) return exact;
    }

    // Fallback: match by name + lang (voiceURI can be inconsistent across contexts).
    const prefName = preference?.voiceName ? String(preference.voiceName) : "";
    const prefLang = preference?.voiceLang ? String(preference.voiceLang) : "";
    if (prefName && prefLang) {
      const exactByNameLang = voices.find(v => String(v.name || "") === prefName && String(v.lang || "") === prefLang);
      if (exactByNameLang) return exactByNameLang;
    }

    const mode = preference?.mode === "en-US" || preference?.mode === "en-GB" ? preference.mode : "auto";
    const preferredLang = mode === "en-US" ? "en-us" : "en-gb";

    // Prefer en-GB by default; allow en-US when explicitly set.
    const exactPreferred = voices.find(v => String(v.lang || "").toLowerCase() === preferredLang);
    if (exactPreferred) return exactPreferred;

    // Fall back to any English voice.
    const anyEn = voices.find(v => String(v.lang || "").toLowerCase().startsWith("en"));
    if (anyEn) return anyEn;

    return voices[0] || null;
  }

  async function speak(text, preference) {
    if (!text) return;

    try {
      // Stop any current speech first.
      speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      const mode = preference?.mode === "en-US" || preference?.mode === "en-GB" ? preference.mode : "en-GB";
      utterance.lang = mode;

      const voices = await getVoicesAsync();
      const voice = pickBestVoice(voices, preference);
      if (voice) {
        utterance.voice = voice;
        // Some engines ignore utterance.voice if utterance.lang conflicts.
        if (voice.lang) utterance.lang = voice.lang;
      }

      utterance.onstart = () => {
        UI.isSpeaking = true;
      };
      utterance.onend = () => {
        UI.isSpeaking = false;
      };
      utterance.onerror = () => {
        UI.isSpeaking = false;
      };

      speechSynthesis.speak(utterance);
    } catch (_) {
      // If speech synthesis fails for any reason, fail silently.
    }
  }

  async function speakWithStoredMode(text) {
    const preference = await getStoredVoicePreference();
    await speak(text, preference);
  }

  async function speakWithOverride(text, voiceURI) {
    const preference = await getStoredVoicePreference();
    const uri = typeof voiceURI === "string" && voiceURI.trim() ? voiceURI : null;
    if (uri) preference.voiceURI = uri;
    await speak(text, preference);
  }

  // --- Events: selection detection + cleanup ---

  function isEventInsideButton(eventTarget) {
    if (!UI.button) return false;
    if (!(eventTarget instanceof Node)) return false;
    return UI.button.contains(eventTarget);
  }

  function onMouseUp(e) {
    // If the user clicks the button, do nothing (button click handler handles it).
    if (isEventInsideButton(e.target)) return;

    const text = getSelectionText();
    if (!looksLikeEnglish(text)) {
      removeButton();
      return;
    }

    const rect = getSelectionRect();
    if (!rect) {
      removeButton();
      return;
    }

    showButtonForSelection(text, rect);
  }

  function onMouseDown(e) {
    // Clicking elsewhere should remove the icon.
    if (isEventInsideButton(e.target)) return;
    removeButton();
  }

  function onScroll() {
    // Prompt requires removing on scroll.
    removeButton();
  }

  function onSelectionChange() {
    // If selection is cleared, remove the icon.
    const text = getSelectionText();
    if (!text) removeButton();
  }

  // Attach listeners.
  document.addEventListener("mouseup", onMouseUp, true);
  document.addEventListener("mousedown", onMouseDown, true);
  document.addEventListener("selectionchange", onSelectionChange, true);
  window.addEventListener("scroll", onScroll, true);
  window.addEventListener("blur", removeButton, true);

  // Allow the toolbar (action) button to trigger speaking the current selection.
  if (typeof chrome !== "undefined" && chrome?.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener(async (message) => {
      if (!message) return;

      if (message.type === "READ_WORD_SPEAK_SELECTION") {
        const text = getSelectionText();
        if (!looksLikeEnglish(text)) return;
        // Allow popup to send a full preference override.
        if (message.voiceName && message.voiceLang) {
          const pref = await getStoredVoicePreference();
          pref.voiceURI = typeof message.voiceURI === "string" && message.voiceURI.trim() ? message.voiceURI : pref.voiceURI;
          pref.voiceName = String(message.voiceName);
          pref.voiceLang = String(message.voiceLang);
          await speak(text, pref);
          return;
        }

        speakWithOverride(text, message.voiceURI);
      }
    });
  }
})();
