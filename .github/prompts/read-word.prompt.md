---
agent: agent
---
You are an expert Chrome Extension developer.

Your task is to generate a complete, working Chrome Extension (Manifest V3) with the following requirements:

GOAL
-----
Create a Chrome Extension that:
1. Detects when the user selects English text on any webpage
2. Displays a small speaker (🔊) icon at the bottom-right corner of the selected text
3. When the user clicks the speaker icon, the selected text is read aloud using British English pronunciation (en-GB)
4. The extension must NOT require right-click or popup interaction
5. The extension must work via content scripts only

FUNCTIONAL REQUIREMENTS
------------------------
- Use a content script to:
  - Listen for text selection (mouse up)
  - Validate that the selected text looks like English (letters, spaces, punctuation only)
  - Calculate the bounding rectangle of the selected text
  - Inject a floating speaker icon near the selection
  - Remove the icon when the user clicks elsewhere or scrolls
- Clicking the icon should:
  - Use the Web Speech API (speechSynthesis)
  - Prefer a British English voice (lang === 'en-GB')
  - Gracefully fall back to any English voice if en-GB is unavailable
- Handle the asynchronous nature of speechSynthesis.getVoices()

TECHNICAL CONSTRAINTS
----------------------
- Chrome Manifest Version: 3
- No external libraries
- No background UI
- Clean DOM injection (no global pollution)
- High z-index to ensure visibility
- Compatible with modern Chrome

PROJECT STRUCTURE
------------------
Generate the following files:

/manifest.json
/content.js
/README.md

manifest.json:
- Use manifest_version 3
- Register content.js as a content script
- Match all URLs

content.js:
- All logic must live here
- Include:
  - selection detection
  - icon creation & positioning
  - cleanup logic
  - British English speech synthesis

README.md:
- Brief description of what the extension does
- Instructions on how to load it via chrome://extensions
- Short usage guide

CODE QUALITY
-------------
- Use clear variable and function names
- Add comments explaining key logic
- Avoid unnecessary complexity
- Make the code ready to run without modification

OUTPUT FORMAT
--------------
- Create all files directly in the workspace
- Do NOT explain the code in chat
- Only generate the files and their contents

BEGIN NOW.
