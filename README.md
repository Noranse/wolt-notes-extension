# Wolt Personal Notes (Chrome Extension)

Chrome extension that adds a button near venue rating on Wolt pages.  
Clicking the button opens a panel with:

- personal rating (1-5)
- personal note for the current venue

Data is stored locally in `chrome.storage.local`, keyed by venue URL.

## Install locally

1. Open Chrome and go to `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this folder: `wolt-notes-extension`.

## How to use

1. Open a Wolt venue page (URL containing `/venue/`).
2. Next to rating, click **Add my note**.
3. Set your rating and note, then click **Save**.
