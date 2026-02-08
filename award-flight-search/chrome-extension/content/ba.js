/**
 * Content script for BritishAirways.com
 * Parses Avios reward flight results from the current page.
 */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "COLLECT_RESULTS") {
    const results = parseBaResults();
    sendResponse(results);
  }
  return true;
});

function parseBaResults() {
  const results = [];

  // Extract route from page
  const routeInfo = extractRouteInfo();

  // BA shows results in rows/cards with Avios pricing
  const rows = document.querySelectorAll(
    '[class*="flight-result"], [class*="FlightList"] > *, [data-test="flight-option"], tr[class*="flight"], [class*="reward-flight"]'
  );

  for (const row of rows) {
    try {
      const text = row.textContent || "";

      // Look for Avios
      const aviosMatch = text.match(/([\d,]+)\s*Avios/i);
      if (!aviosMatch) continue;

      const miles = parseInt(aviosMatch[1].replace(/,/g, ""));
      if (miles < 1000 || miles > 500000) continue;

      const timePattern = /(\d{1,2}:\d{2})/g;
      const times = text.match(timePattern) || [];

      const flightMatch = text.match(/([A-Z]{2})\s*(\d{1,4})/);

      let stops = 0;
      if (text.toLowerCase().includes("direct") || text.toLowerCase().includes("nonstop")) {
        stops = 0;
      } else {
        const stopsMatch = text.match(/(\d+)\s*stop/i);
        if (stopsMatch) stops = parseInt(stopsMatch[1]);
      }

      // BA shows cash in GBP or local currency
      const cashMatch = text.match(/[£$€]\s*([\d,.]+)/);
      const durMatch = text.match(/(\d+h\s*\d*m?|\d+:\d+)/);

      results.push({
        program: "ba",
        origin: routeInfo.origin,
        destination: routeInfo.destination,
        date: routeInfo.date,
        cabin: detectCabin(text),
        airline: flightMatch ? flightMatch[1] : "BA",
        flightNumber: flightMatch ? `${flightMatch[1]}${flightMatch[2]}` : "Unknown",
        departure: times[0] || "",
        arrival: times[1] || "",
        duration: durMatch ? durMatch[1] : "",
        stops,
        miles,
        cashFee: cashMatch ? parseFloat(cashMatch[1].replace(/,/g, "")) : 0,
        currency: "Avios",
        mixedCabin: text.toLowerCase().includes("mixed"),
        seatsAvailable: null,
      });
    } catch (e) {
      // Skip
    }
  }

  return results;
}

function extractRouteInfo() {
  let origin = "";
  let destination = "";
  let date = "";

  // Try to find route in header/breadcrumb
  const routeEl = document.querySelector(
    '[class*="route"], [class*="journey"], h1, h2'
  );
  if (routeEl) {
    const match = routeEl.textContent?.match(/([A-Z]{3})\s*(?:to|→|-)\s*([A-Z]{3})/);
    if (match) {
      origin = match[1];
      destination = match[2];
    }
  }

  // Try date from page
  const dateEl = document.querySelector('[class*="date"], [class*="departure-date"]');
  if (dateEl) {
    date = dateEl.textContent?.trim() || "";
  }

  return { origin, destination, date, cabin: "economy" };
}

function detectCabin(text) {
  const lower = text.toLowerCase();
  if (lower.includes("first")) return "first";
  if (lower.includes("business") || lower.includes("club")) return "business";
  if (lower.includes("premium")) return "premium_economy";
  return "economy";
}
