/**
 * Popup script for Award Flight Tracker.
 * Handles UI interactions and communicates with background/content scripts.
 */

// --- Tab navigation ---
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(tab.dataset.panel).classList.add("active");

    if (tab.dataset.panel === "results") loadResults();
  });
});

// --- Search Panel ---
document.getElementById("openTabsBtn").addEventListener("click", async () => {
  const config = getSearchConfig();
  const response = await chrome.runtime.sendMessage({
    type: "OPEN_SEARCH_TABS",
    config,
  });
  const btn = document.getElementById("openTabsBtn");
  btn.textContent = `Opened ${response.opened} tabs`;
  setTimeout(() => {
    btn.textContent = "Open Search Tabs";
  }, 2000);
});

function getSearchConfig() {
  const hubs = [];
  document.querySelectorAll("#hubCheckboxes input:checked").forEach((cb) => {
    hubs.push(cb.value);
  });

  return {
    destination: document.getElementById("destination").value,
    date: document.getElementById("searchDate").value,
    cabin: document.getElementById("cabin").value,
    hubs,
  };
}

// --- Collect Panel ---
document.getElementById("collectBtn").addEventListener("click", async () => {
  const btn = document.getElementById("collectBtn");
  btn.textContent = "Collecting...";
  btn.disabled = true;

  try {
    // Send message to the active tab's content script to collect results
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    const results = await chrome.tabs.sendMessage(tab.id, {
      type: "COLLECT_RESULTS",
    });

    if (results && results.length > 0) {
      const saveResponse = await chrome.runtime.sendMessage({
        type: "SAVE_RESULTS",
        data: results,
      });

      btn.textContent = `Collected ${results.length} flights (${saveResponse.added} new)`;
      document.getElementById("collectCount").textContent = saveResponse.total;
      document.getElementById("totalBadge").textContent = saveResponse.total;
    } else {
      btn.textContent = "No flights found on this page";
    }
  } catch (error) {
    btn.textContent = "Error - is this an airline site?";
    console.error("Collect error:", error);
  }

  setTimeout(() => {
    btn.textContent = "Collect from Current Tab";
    btn.disabled = false;
  }, 3000);
});

// --- Results Panel ---
let currentSort = "miles";

document.querySelectorAll(".sort-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".sort-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentSort = btn.dataset.sort;
    loadResults();
  });
});

async function loadResults() {
  const results = await chrome.runtime.sendMessage({ type: "GET_ALL_RESULTS" });
  const list = document.getElementById("resultsList");
  document.getElementById("totalBadge").textContent = results.length;

  if (!results || results.length === 0) {
    list.innerHTML = '<div class="empty-state">No flights collected yet.<br>Search airline sites and click Collect.</div>';
    return;
  }

  // Sort
  const sorted = [...results].sort((a, b) => {
    if (currentSort === "miles") return a.miles - b.miles;
    if (currentSort === "date") return a.date.localeCompare(b.date);
    if (currentSort === "program") return a.program.localeCompare(b.program);
    return 0;
  });

  list.innerHTML = sorted
    .map(
      (r) => `
    <div class="result-card">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span class="route">${r.origin} → ${r.destination}</span>
        <span class="miles">${Number(r.miles).toLocaleString()} ${r.currency || "miles"}</span>
      </div>
      <div class="details">
        <span class="program-badge">${r.program}</span>
        ${r.flightNumber} · ${r.date} · ${r.cabin}
        ${r.departure ? `· ${r.departure}-${r.arrival}` : ""}
        ${r.stops !== undefined ? `· ${r.stops === 0 ? "Nonstop" : r.stops + " stop(s)"}` : ""}
        ${r.cashFee ? ` · +$${r.cashFee}` : ""}
      </div>
    </div>
  `
    )
    .join("");
}

// --- Export / Clear ---
document.getElementById("exportJsonBtn").addEventListener("click", async () => {
  const json = await chrome.runtime.sendMessage({
    type: "EXPORT_RESULTS",
    format: "json",
  });
  downloadFile(json, "award-flights.json", "application/json");
});

document.getElementById("exportCsvBtn").addEventListener("click", async () => {
  const csv = await chrome.runtime.sendMessage({
    type: "EXPORT_RESULTS",
    format: "csv",
  });
  downloadFile(csv, "award-flights.csv", "text/csv");
});

document.getElementById("clearBtn").addEventListener("click", async () => {
  if (confirm("Clear all collected flight data?")) {
    await chrome.runtime.sendMessage({ type: "CLEAR_RESULTS" });
    document.getElementById("totalBadge").textContent = "0";
    document.getElementById("collectCount").textContent = "0";
    loadResults();
  }
});

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Load initial state
chrome.runtime.sendMessage({ type: "GET_ALL_RESULTS" }).then((results) => {
  if (results) {
    document.getElementById("totalBadge").textContent = results.length;
    document.getElementById("collectCount").textContent = results.length;
  }
});
