/**
 * Content script for United.com
 * Parses award flight results from the current page.
 */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "COLLECT_RESULTS") {
    const results = parseUnitedResults();
    sendResponse(results);
  }
  return true;
});

function parseUnitedResults() {
  const results = [];

  // Extract route and date from URL or page content
  const url = new URL(window.location.href);
  const origin = url.searchParams.get("f") || "";
  const destination = url.searchParams.get("t") || "";
  const date = url.searchParams.get("d") || "";
  const cabinCode = url.searchParams.get("sc") || "7";
  const cabin = cabinCode === "2" ? "business" : cabinCode === "1" ? "first" : "economy";

  // Strategy 1: Parse flight cards
  const cards = document.querySelectorAll(
    '[class*="flight-result"], [class*="FlightResult"], [data-test="flight-card"], [class*="BookingCard"], [class*="flight-listing"]'
  );

  for (const card of cards) {
    try {
      const text = card.textContent || "";

      // Extract miles
      const milesMatch = text.match(/([\d,]+)\s*(?:miles|mi\b)/i);
      if (!milesMatch) continue;

      const miles = parseInt(milesMatch[1].replace(/,/g, ""));
      if (miles < 1000 || miles > 500000) continue;

      // Times
      const timePattern = /(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)/g;
      const times = text.match(timePattern) || [];

      // Flight number
      const flightMatch = text.match(/([A-Z]{2})\s*(\d{1,4})/);

      // Stops
      let stops = 0;
      if (text.toLowerCase().includes("nonstop")) stops = 0;
      else {
        const stopsMatch = text.match(/(\d+)\s*stop/i);
        if (stopsMatch) stops = parseInt(stopsMatch[1]);
      }

      // Cash
      const cashMatch = text.match(/\$\s*([\d,.]+)/);

      // Duration
      const durMatch = text.match(/(\d+h\s*\d*m?)/i);

      results.push({
        program: "united",
        origin,
        destination,
        date,
        cabin,
        airline: flightMatch ? flightMatch[1] : "UA",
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
      // Skip unparseable cards
    }
  }

  // Strategy 2: Fallback - scan page text for miles pricing
  if (results.length === 0) {
    const allText = document.body.innerText;
    const milesPattern = /([\d,]+)\s*miles/gi;
    const seen = new Set();
    let match;

    while ((match = milesPattern.exec(allText)) !== null) {
      const miles = parseInt(match[1].replace(/,/g, ""));
      if (miles > 1000 && miles < 500000 && !seen.has(miles)) {
        seen.add(miles);
        results.push({
          program: "united",
          origin,
          destination,
          date,
          cabin,
          airline: "United/Partner",
          flightNumber: "See page",
          departure: "",
          arrival: "",
          duration: "",
          stops: -1,
          miles,
          cashFee: 0,
          currency: "Miles",
          mixedCabin: false,
          seatsAvailable: null,
        });
      }
    }
  }

  return results;
}
