/**
 * Content script for Air France / KLM (Flying Blue).
 * Parses award flight results from airfrance.us/airfrance.com/klm.com.
 */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "COLLECT_RESULTS") {
    const results = parseFlyingBlueResults();
    sendResponse(results);
  }
  return true;
});

function parseFlyingBlueResults() {
  const results = [];

  const routeInfo = extractRouteInfo();

  const cards = document.querySelectorAll(
    '[class*="flight-result"], [class*="FlightCard"], [data-testid="flight-card"], [class*="offer-card"], [class*="flight-row"], [class*="journey-card"]'
  );

  for (const card of cards) {
    try {
      const text = card.textContent || "";

      const milesMatch = text.match(/([\d,\s]+)\s*(?:Miles|miles|mi\b)/i);
      if (!milesMatch) continue;

      const miles = parseInt(milesMatch[1].replace(/[,\s]/g, ""));
      if (miles < 1000 || miles > 500000) continue;

      const isPromo =
        text.toLowerCase().includes("promo") ||
        text.toLowerCase().includes("promotion") ||
        card.querySelector('[class*="promo"]') !== null;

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

      const cashMatch = text.match(/[€$£]\s*([\d,.]+)/);
      const durMatch = text.match(/(\d+h\s*\d*m?|\d+:\d+)/);

      results.push({
        program: "flyingblue",
        origin: routeInfo.origin,
        destination: routeInfo.destination,
        date: routeInfo.date,
        cabin: routeInfo.cabin,
        airline: flightMatch ? flightMatch[1] : "AF/KL",
        flightNumber: flightMatch ? `${flightMatch[1]}${flightMatch[2]}` : "Unknown",
        departure: times[0] || "",
        arrival: times[1] || "",
        duration: durMatch ? durMatch[1] : "",
        stops,
        miles,
        cashFee: cashMatch ? parseFloat(cashMatch[1].replace(/,/g, "")) : 0,
        currency: isPromo ? "Miles (PROMO)" : "Miles",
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
  const url = new URL(window.location.href);
  let origin = "";
  let destination = "";
  let date = "";
  let cabin = "economy";

  // Try URL params
  const params = url.searchParams;
  // Air France uses various URL patterns
  if (params.has("origin")) origin = params.get("origin");
  if (params.has("destination")) destination = params.get("destination");

  // Try page content
  if (!origin) {
    const routeEl = document.querySelector(
      '[class*="route"], [class*="journey"], [class*="itinerary"]'
    );
    if (routeEl) {
      const match = routeEl.textContent?.match(/([A-Z]{3})\s*(?:to|→|-|–)\s*([A-Z]{3})/);
      if (match) {
        origin = match[1];
        destination = match[2];
      }
    }
  }

  const cabinParam = params.get("cabinClass") || "";
  if (cabinParam.includes("BUSINESS")) cabin = "business";
  else if (cabinParam.includes("PREMIUM")) cabin = "premium_economy";
  else if (cabinParam.includes("PREMIERE")) cabin = "first";

  return { origin, destination, date, cabin };
}
