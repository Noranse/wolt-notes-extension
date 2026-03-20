const STORAGE_KEY = "woltPersonalNotes";

function shortText(input, maxLen = 60) {
  if (!input) return "";
  return input.length > maxLen ? `${input.slice(0, maxLen)}...` : input;
}

function render(items) {
  const list = document.getElementById("venues-list");
  const empty = document.getElementById("empty");

  list.innerHTML = "";
  const entries = Object.entries(items || {});

  if (entries.length === 0) {
    empty.hidden = false;
    return;
  }

  empty.hidden = true;

  entries.forEach(([url, value]) => {
    const li = document.createElement("li");
    const rating = value.rating ? `My: ${value.rating}/5` : "No rating";
    const note = value.note ? ` - ${shortText(value.note)}` : "";
    li.textContent = `${rating}${note}`;
    li.title = url;
    list.appendChild(li);
  });
}

chrome.storage.local.get([STORAGE_KEY], (result) => {
  render(result[STORAGE_KEY] || {});
});
