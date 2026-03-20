const STORAGE_KEY = "woltPersonalNotes";
const BUTTON_ID = "wolt-personal-note-btn";
const PANEL_ID = "wolt-personal-note-panel";
const LOG_PREFIX = "[WoltNotes]";

let observerStarted = false;
let mutationCounter = 0;
let upsertScheduled = false;
let lastKnownPath = window.location.pathname;
let extensionInvalidated = false;
let didLogMissingAnchor = false;

function log(message, payload) {
  if (payload !== undefined) {
    console.log(`${LOG_PREFIX} ${message}`, payload);
    return;
  }
  console.log(`${LOG_PREFIX} ${message}`);
}

function logWarn(message, payload) {
  if (payload !== undefined) {
    console.warn(`${LOG_PREFIX} ${message}`, payload);
    return;
  }
  console.warn(`${LOG_PREFIX} ${message}`);
}

function logError(message, payload) {
  if (payload !== undefined) {
    console.error(`${LOG_PREFIX} ${message}`, payload);
    return;
  }
  console.error(`${LOG_PREFIX} ${message}`);
}

function isExtensionAlive() {
  try {
    return Boolean(chrome?.runtime?.id) && !extensionInvalidated;
  } catch (_) {
    return false;
  }
}

function markExtensionInvalidated(reason) {
  if (extensionInvalidated) return;
  extensionInvalidated = true;
  logWarn("extension context invalidated, disabling script", { reason });
}

function isVenuePage() {
  const path = window.location.pathname || "";
  return /\/(venue|restaurant)\//.test(path);
}

function getVenueKey() {
  return `${window.location.origin}${window.location.pathname}`;
}

function getVenueTitle() {
  const titleElement = document.querySelector("h1");
  return titleElement?.textContent?.trim() || "This venue";
}

function readStorage() {
  return new Promise((resolve) => {
    if (!isExtensionAlive()) {
      logWarn("readStorage skipped: extension unavailable");
      resolve({});
      return;
    }

    try {
      chrome.storage.local.get([STORAGE_KEY], (result) => {
        if (chrome.runtime.lastError) {
          const msg = chrome.runtime.lastError.message || "unknown";
          if (msg.includes("Extension context invalidated")) {
            markExtensionInvalidated(msg);
          } else {
            logError("readStorage failed", msg);
          }
          resolve({});
          return;
        }

        log("readStorage success", {
          keys: Object.keys(result?.[STORAGE_KEY] || {}).length
        });
        resolve(result[STORAGE_KEY] || {});
      });
    } catch (error) {
      const message = error?.message || String(error);
      if (message.includes("Extension context invalidated")) {
        markExtensionInvalidated(message);
      } else {
        logError("readStorage exception", message);
      }
      resolve({});
    }
  });
}

function writeStorage(data) {
  return new Promise((resolve) => {
    if (!isExtensionAlive()) {
      logWarn("writeStorage skipped: extension unavailable");
      resolve();
      return;
    }

    try {
      chrome.storage.local.set({ [STORAGE_KEY]: data }, () => {
        if (chrome.runtime.lastError) {
          const msg = chrome.runtime.lastError.message || "unknown";
          if (msg.includes("Extension context invalidated")) {
            markExtensionInvalidated(msg);
          } else {
            logError("writeStorage failed", msg);
          }
        } else {
          log("writeStorage success", { keys: Object.keys(data || {}).length });
        }
        resolve();
      });
    } catch (error) {
      const message = error?.message || String(error);
      if (message.includes("Extension context invalidated")) {
        markExtensionInvalidated(message);
      } else {
        logError("writeStorage exception", message);
      }
      resolve();
    }
  });
}

async function getVenueData() {
  const allData = await readStorage();
  return allData[getVenueKey()] || { rating: "", note: "" };
}

async function saveVenueData(data) {
  log("saveVenueData start", { venue: getVenueKey(), data });
  const allData = await readStorage();
  allData[getVenueKey()] = data;
  await writeStorage(allData);
  log("saveVenueData done", { venue: getVenueKey() });
}

function findRatingAnchor() {
  const exactRatingNode = document.querySelector('[data-test-id="venue-rating-value-icon-component"]');
  const stableRatingChip = exactRatingNode?.closest('[data-nosnippet="true"]');
  if (stableRatingChip) {
    log("findRatingAnchor: stable selector matched", {
      testId: "venue-rating-value-icon-component",
      strategy: "closest data-nosnippet chip"
    });
    return stableRatingChip;
  }

  if (exactRatingNode?.parentElement) {
    log("findRatingAnchor: stable selector matched", {
      testId: "venue-rating-value-icon-component",
      strategy: "parentElement fallback"
    });
    return exactRatingNode.parentElement;
  }
  if (!didLogMissingAnchor) {
    didLogMissingAnchor = true;
    log("findRatingAnchor: rating is not in DOM yet");
  }
  return null;
}

function findPreferredRatingAnchorQuick() {
  const exactRatingNode = document.querySelector('[data-test-id="venue-rating-value-icon-component"]');
  if (!exactRatingNode) return null;
  return exactRatingNode.closest('[data-nosnippet="true"]') || exactRatingNode.parentElement || null;
}

function shouldRepositionButton() {
  const wrapper = document.querySelector(".wolt-personal-note-anchor");
  if (!wrapper) return true;

  const preferredAnchor = findPreferredRatingAnchorQuick();
  if (!preferredAnchor || !preferredAnchor.parentElement) {
    // Rating chip was unmounted (SPA re-render). Remove stale wrapper so we can
    // recreate it in the correct place once rating appears again.
    if (wrapper.parentElement) {
      wrapper.remove();
      log("shouldRepositionButton: removed stale wrapper, waiting for rating");
    }
    return false;
  }

  return (
    wrapper.parentElement !== preferredAnchor.parentElement ||
    wrapper.previousElementSibling !== preferredAnchor
  );
}

function makeButtonLabel(personalRating) {
  return personalRating ? `My: ${personalRating}/5` : "Add my note";
}

async function upsertButton() {
  if (!isExtensionAlive()) {
    return;
  }

  if (!isVenuePage()) {
    log("upsertButton skipped: not venue page", { path: window.location.pathname });
    return;
  }

  const anchor = findRatingAnchor();
  if (!anchor) {
    log("upsertButton skipped: waiting for rating anchor");
    return;
  }

  didLogMissingAnchor = false;

  let wrapper = document.querySelector(".wolt-personal-note-anchor");
  if (!wrapper) {
    wrapper = document.createElement("span");
    wrapper.className = "wolt-personal-note-anchor";
    log("upsertButton: wrapper created");
  }

  const anchorParent = anchor.parentElement;
  if (anchorParent) {
    const isPlacedCorrectly =
      wrapper.parentElement === anchorParent && wrapper.previousElementSibling === anchor;

    if (!isPlacedCorrectly) {
      anchor.insertAdjacentElement("afterend", wrapper);
      log("upsertButton: wrapper positioned after rating");
    }
  } else if (!wrapper.parentElement) {
    anchor.appendChild(wrapper);
    logWarn("upsertButton: anchor has no parent, appended inside anchor");
  }

  let button = document.getElementById(BUTTON_ID);
  if (!button) {
    button = document.createElement("button");
    button.id = BUTTON_ID;
    button.className = "wolt-personal-note-btn";
    button.type = "button";
    button.addEventListener("click", openPanel);
    wrapper.appendChild(button);
    log("upsertButton: button created");
  }

  const venueData = await getVenueData();
  const newLabel = makeButtonLabel(venueData.rating);
  if (button.textContent !== newLabel) {
    button.textContent = newLabel;
    log("upsertButton: button label updated", { label: button.textContent });
  }
}

function scheduleUpsert(reason) {
  if (upsertScheduled || !isExtensionAlive()) return;
  upsertScheduled = true;
  requestAnimationFrame(() => {
    upsertScheduled = false;
    if (!isExtensionAlive()) return;
    upsertButton();
    if (reason) {
      log("scheduleUpsert executed", { reason });
    }
  });
}

async function openPanel() {
  if (!isExtensionAlive()) {
    logWarn("openPanel skipped: extension unavailable");
    return;
  }
  log("openPanel: click handled");
  let panel = document.getElementById(PANEL_ID);
  const current = await getVenueData();

  if (!panel) {
    panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.className = "wolt-personal-note-panel";
    panel.innerHTML = `
      <h3></h3>
      <label for="wolt-note-rating">Personal rating</label>
      <select id="wolt-note-rating">
        <option value="">No rating</option>
        <option value="1">1</option>
        <option value="2">2</option>
        <option value="3">3</option>
        <option value="4">4</option>
        <option value="5">5</option>
      </select>
      <label for="wolt-note-text">Personal note</label>
      <textarea id="wolt-note-text" placeholder="Write your notes about this venue"></textarea>
      <div class="wolt-personal-note-actions">
        <button class="wolt-personal-note-close" type="button">Close</button>
        <button class="wolt-personal-note-save" type="button">Save</button>
      </div>
    `;
    document.body.appendChild(panel);
    log("openPanel: panel created");

    const closeBtn = panel.querySelector(".wolt-personal-note-close");
    const saveBtn = panel.querySelector(".wolt-personal-note-save");
    closeBtn?.addEventListener("click", () => {
      log("openPanel: close clicked");
      panel?.remove();
    });
    saveBtn?.addEventListener("click", async () => {
      const rating = panel.querySelector("#wolt-note-rating")?.value || "";
      const note = panel.querySelector("#wolt-note-text")?.value?.trim() || "";

      log("openPanel: save clicked", { rating, noteLength: note.length });
      await saveVenueData({ rating, note });
      await upsertButton();
      panel.remove();
      log("openPanel: panel removed after save");
    });
  }

  const title = panel.querySelector("h3");
  const ratingSelect = panel.querySelector("#wolt-note-rating");
  const noteInput = panel.querySelector("#wolt-note-text");

  if (title) title.textContent = getVenueTitle();
  if (ratingSelect) ratingSelect.value = current.rating || "";
  if (noteInput) noteInput.value = current.note || "";
  log("openPanel: form hydrated", {
    title: title?.textContent,
    rating: current.rating || "",
    noteLength: (current.note || "").length
  });
}

function startObserver() {
  if (observerStarted) {
    log("startObserver skipped: already started");
    return;
  }
  observerStarted = true;
  log("startObserver: started");

  const observer = new MutationObserver(() => {
    mutationCounter += 1;
    const currentPath = window.location.pathname;
    const hasButton = Boolean(document.getElementById(BUTTON_ID));
    const needsReposition = shouldRepositionButton();
    const pathChanged = currentPath !== lastKnownPath;
    if (pathChanged) {
      log("route changed", { from: lastKnownPath, to: currentPath });
      lastKnownPath = currentPath;
    }

    if (mutationCounter <= 5 || mutationCounter % 100 === 0) {
      log("MutationObserver fired", { mutationCounter });
    }

    if (!hasButton || pathChanged || needsReposition) {
      const reason = !hasButton
        ? "button-missing"
        : pathChanged
          ? "path-changed"
          : "needs-reposition";
      scheduleUpsert(reason);
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

function init() {
  const path = window.location.pathname || "";
  const venueMatch = path.match(/\/(venue|restaurant)\//);
  log("init", {
    url: window.location.href,
    path,
    isVenuePage: isVenuePage(),
    matchedSegment: venueMatch?.[1] || null
  });
  if (!isVenuePage()) return;
  scheduleUpsert("init");
  startObserver();
}

window.woltNotesDebug = {
  runUpsert: () => upsertButton(),
  openPanel: () => openPanel(),
  findRatingAnchor: () => findRatingAnchor(),
  isVenuePage: () => isVenuePage(),
  getVenueKey: () => getVenueKey()
};
log("debug helpers exposed at window.woltNotesDebug");

init();
