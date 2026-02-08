/**
 * Content script for AlaskaAir.com
 * Parses award flight results from the current page.
 */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "COLLECT_RESULTS") {
    const results = parseAlaskaResults();
    sendResponse(results);
  }
  return true;
});

function parseAlaskaResults() {
  const results = [];

  // Try to extract route info from page
  const routeInfo = extractRouteInfo();

  // Parse flight result rows
  const rows = document.querySelectorAll(
    '[class*="flight-result"], [data-testid="flightRow"], [class*="FlightCard"], [class*="flight-option"], [class*="flight-listing"]'
  );

  for (const row of rows) {
    try {
      const text = row.textContent || "";

      const milesMatch = text.match(/([\d,]+)\s*(?:miles|mi\b)/i);
      if (!milesMatch) continue;

      const miles = parseInt(milesMatch[1].replace(/,/g, ""));
      if (miles < 1000 || miles > 500000) continue;

      const timePattern = /(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)/g;
      const times = text.match(timePattern) || [];

      const flightMatch = text.match(/([A-Z]{2})\s*(\d{1,4})/);

      let stops = 0;
      if (text.toLowerCase().includes("nonstop") || text.toLowerCase().includes("non-stop")) {
        stops = 0;
      } else {
        const stopsMatch = text.match(/(\d+)\s*stop/i);
        if (stopsMatch) stops = parseInt(stopsMatch[1]);
      }

      const cashMatch = text.match(/\$\s*([\d,.]+)/);
      const durMatch = text.match(/(\d+h\s*\d*m?|\d+\s*hr\s*\d*\s*min)/i);

      results.push({
        program: "alaska",
        origin: routeInfo.origin,
        destination: routeInfo.destination,
        date: routeInfo.date,
        cabin: routeInfo.cabin,
        airline: flightMatch ? flightMatch[1] : "AS",
        flightNumber: flightMatch ? `${flightMatch[1]}${flightMatch[2]}` : "Unknown",
        departure: times[0] || "",
        arrival: times[1] || "",
        duration: durMatch ? durMatch[1] : "",
        stops,
        miles,
        cashFee: cashMatch ? parseFloat(cashMatch[1].replace(/,/g, "")) : 0,
        currency: "Miles",
        mixedCabin: false,
        seatsAvailable: null,
      });
    } catch (e) {
      // Skip
    }
  }

  return results;
}

function extractRouteInfo() {
  // Try URL params
  const url = new URL(window.location.href);
  let origin = url.searchParams.get("prior-origin") || url.searchParams.get("origin") || "";
  let destination = url.searchParams.get("prior-destination") || url.searchParams.get("destination") || "";
  let date = url.searchParams.get("departureDate") || "";

  // Try page content
  if (!origin) {
    const routeEl = document.querySelector('[class*="route"], [class*="city-pair"]');
    if (routeEl) {
      const match = routeEl.textContent?.match(/([A-Z]{3})\s*(?:to|→|-)\s*([A-Z]{3})/);
      if (match) {
        origin = match[1];
        destination = match[2];
      }
    }
  }

  return {
    origin: origin.toUpperCase(),
    destination: destination.toUpperCase(),
    date,
    cabin: "economy",
  };
}
