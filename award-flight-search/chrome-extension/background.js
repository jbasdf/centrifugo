/**
 * Background service worker for Award Flight Tracker.
 *
 * Manages collected results across tabs, handles storage,
 * and coordinates between content scripts and the popup.
 */

// Initialize storage on install
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    collectedResults: [],
    searchConfig: {
      destination: "FCO",
      hubs: ["SEA", "IAH", "DEN", "ORD", "JFK", "EWR"],
      dateRange: { start: "2026-05-01", end: "2026-05-31" },
      cabins: ["economy", "business"],
    },
  });
});

// Handle messages from content scripts and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case "SAVE_RESULTS":
      handleSaveResults(message.data).then(sendResponse);
      return true; // async response

    case "GET_ALL_RESULTS":
      chrome.storage.local.get("collectedResults", (data) => {
        sendResponse(data.collectedResults || []);
      });
      return true;

    case "CLEAR_RESULTS":
      chrome.storage.local.set({ collectedResults: [] }, () => {
        sendResponse({ success: true });
      });
      return true;

    case "EXPORT_RESULTS":
      handleExport(message.format).then(sendResponse);
      return true;

    case "OPEN_SEARCH_TABS":
      handleOpenSearchTabs(message.config).then(sendResponse);
      return true;

    case "GET_CONFIG":
      chrome.storage.local.get("searchConfig", (data) => {
        sendResponse(data.searchConfig);
      });
      return true;

    case "SAVE_CONFIG":
      chrome.storage.local.set({ searchConfig: message.config }, () => {
        sendResponse({ success: true });
      });
      return true;
  }
});

async function handleSaveResults(results) {
  const data = await chrome.storage.local.get("collectedResults");
  const existing = data.collectedResults || [];

  // Add timestamp and deduplicate
  const newResults = results.map((r) => ({
    ...r,
    collectedAt: new Date().toISOString(),
  }));

  // Deduplicate by program + flight + date + cabin
  const key = (r) =>
    `${r.program}-${r.flightNumber}-${r.date}-${r.cabin}`;
  const existingKeys = new Set(existing.map(key));
  const unique = newResults.filter((r) => !existingKeys.has(key(r)));

  const updated = [...existing, ...unique];
  await chrome.storage.local.set({ collectedResults: updated });

  // Update badge
  chrome.action.setBadgeText({ text: String(updated.length) });
  chrome.action.setBadgeBackgroundColor({ color: "#4CAF50" });

  return { added: unique.length, total: updated.length };
}

async function handleExport(format) {
  const data = await chrome.storage.local.get("collectedResults");
  const results = data.collectedResults || [];

  if (format === "csv") {
    const headers = [
      "Program", "Origin", "Destination", "Date", "Cabin",
      "Airline", "Flight", "Departure", "Arrival", "Duration",
      "Stops", "Miles", "Cash Fee", "Currency", "Collected At",
    ];
    const rows = results.map((r) => [
      r.program, r.origin, r.destination, r.date, r.cabin,
      r.airline, r.flightNumber, r.departure, r.arrival, r.duration,
      r.stops, r.miles, r.cashFee, r.currency, r.collectedAt,
    ]);
    return [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  }

  return JSON.stringify(results, null, 2);
}

/**
 * Open search tabs for each configured hub/program combination.
 * This lets you quickly open all the right airline search pages.
 */
async function handleOpenSearchTabs(config) {
  const urls = buildSearchUrls(config);
  for (const { url, label } of urls) {
    await chrome.tabs.create({ url, active: false });
    // Small delay to not overwhelm the browser
    await new Promise((r) => setTimeout(r, 500));
  }
  return { opened: urls.length };
}

function buildSearchUrls(config) {
  const { destination, hubs, date, cabin } = config;
  const urls = [];

  for (const hub of hubs) {
    // United (Star Alliance)
    if (["DEN", "ORD", "IAH", "EWR"].includes(hub)) {
      const cabinCode =
        cabin === "business" ? "2" : cabin === "first" ? "1" : "7";
      urls.push({
        url: `https://www.united.com/en/us/fsr/choose-flights?f=${hub}&t=${destination}&d=${date}&tt=1&at=1&sc=${cabinCode}&px=1&taxng=1&newHP=True&clm=${cabinCode}&st=bestmatches&fareWheel=True`,
        label: `United: ${hub}-${destination}`,
      });
    }

    // Alaska
    if (hub === "SEA") {
      urls.push({
        url: `https://www.alaskaair.com/booking/flights?prior=true&prior-origin=${hub}&prior-destination=${destination}`,
        label: `Alaska: ${hub}-${destination}`,
      });
    }

    // British Airways (Oneworld)
    if (["SEA", "ORD", "JFK"].includes(hub)) {
      urls.push({
        url: `https://www.britishairways.com/travel/redeem/execclub/`,
        label: `BA Avios: ${hub}-${destination}`,
      });
    }

    // Air France / Flying Blue
    if (["DEN", "JFK", "ORD"].includes(hub)) {
      urls.push({
        url: `https://www.airfrance.us/search/offers?pax=1:0:0:0:0:0:0:0&cabinClass=ECONOMY&activeConnection=0&tripType=ONE_WAY`,
        label: `Flying Blue: ${hub}-${destination}`,
      });
    }

    // Aeroplan
    if (["DEN", "ORD", "IAH", "EWR", "JFK"].includes(hub)) {
      urls.push({
        url: `https://www.aircanada.com/aeroplan/redeem/availability/outbound?org0=${hub}&dest0=${destination}&departureDate0=${date}&lang=en-US&tripType=O&ADT=1&YTH=0&CHD=0&INF=0&INS=0&marketCode=US`,
        label: `Aeroplan: ${hub}-${destination}`,
      });
    }
  }

  return urls;
}
