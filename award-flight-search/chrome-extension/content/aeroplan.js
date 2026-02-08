/**
 * Content script for Air Canada / Aeroplan.
 * Parses award flight results from aircanada.com/aeroplan pages.
 */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "COLLECT_RESULTS") {
    const results = parseAeroplanResults();
    sendResponse(results);
  }
  return true;
});

function parseAeroplanResults() {
  const results = [];

  const routeInfo = extractRouteInfo();

  const rows = document.querySelectorAll(
    '[class*="flight-result"], [class*="FlightCard"], [data-testid="flight-row"], [class*="bound-row"], [class*="availability-row"], [class*="journey-option"]'
  );

  for (const row of rows) {
    try {
      const text = row.textContent || "";

      // Aeroplan shows "points"
      const pointsMatch = text.match(/([\d,\s]+)\s*(?:points|pts)/i);
      if (!pointsMatch) continue;

      const miles = parseInt(pointsMatch[1].replace(/[,\s]/g, ""));
      if (miles < 1000 || miles > 500000) continue;

      const isDynamic =
        text.toLowerCase().includes("market") ||
        text.toLowerCase().includes("dynamic");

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

      const cashMatch = text.match(/(?:CA?)\$\s*([\d,.]+)|(?:USD|CA)\s*\$\s*([\d,.]+)/);
      const durMatch = text.match(/(\d+h\s*\d*m?|\d+:\d+)/);

      results.push({
        program: "aeroplan",
        origin: routeInfo.origin,
        destination: routeInfo.destination,
        date: routeInfo.date,
        cabin: routeInfo.cabin,
        airline: flightMatch ? flightMatch[1] : "AC/Partner",
        flightNumber: flightMatch ? `${flightMatch[1]}${flightMatch[2]}` : "Unknown",
        departure: times[0] || "",
        arrival: times[1] || "",
        duration: durMatch ? durMatch[1] : "",
        stops,
        miles,
        cashFee: cashMatch ? parseFloat((cashMatch[1] || cashMatch[2]).replace(/,/g, "")) : 0,
        currency: isDynamic ? "Points (Dynamic)" : "Points",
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
  const url = new URL(window.location.href);
  let origin = url.searchParams.get("org0") || "";
  let destination = url.searchParams.get("dest0") || "";
  let date = url.searchParams.get("departureDate0") || "";

  if (!origin) {
    const routeEl = document.querySelector(
      '[class*="route"], [class*="journey"], [class*="city-pair"]'
    );
    if (routeEl) {
      const match = routeEl.textContent?.match(/([A-Z]{3})\s*(?:to|→|-|–)\s*([A-Z]{3})/);
      if (match) {
        origin = match[1];
        destination = match[2];
      }
    }
  }

  return { origin, destination, date, cabin: "economy" };
}
