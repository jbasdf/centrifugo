import { Page } from "playwright";
import { BaseSearcher } from "./base.js";
import { Program, SearchQuery, AwardResult, CabinClass } from "../types.js";
import { waitForNetworkIdle, humanDelay, humanType } from "../utils/browser.js";

/**
 * United.com award search.
 *
 * United's website allows searching Star Alliance partner awards.
 * URL pattern: https://www.united.com/en/us/fsr/choose-flights?f=DEN&t=FCO&d=2026-05-15&tt=1&at=1&sc=7&px=1&taxng=1&newHP=True&clm=7&st=bestmatches&fareWheel=True
 *
 * This searcher uses the direct URL approach to avoid complex form filling.
 * United's search results page loads flight data via XHR that we can intercept,
 * or we can parse the rendered DOM.
 */
export class UnitedSearcher extends BaseSearcher {
  readonly programName: Program = "united";
  readonly currencyName = "Miles";

  private readonly cabinCodeMap: Record<CabinClass, string> = {
    economy: "7",      // Economy
    premium_economy: "3", // Premium Economy
    business: "2",     // Business/Polaris
    first: "1",        // First
  };

  protected async navigateToSearch(page: Page): Promise<void> {
    await page.goto("https://www.united.com/en/us", {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    await waitForNetworkIdle(page, 10000);
  }

  protected async fillSearchForm(page: Page, query: SearchQuery): Promise<void> {
    // United supports direct URL-based search which is more reliable
    // than filling their complex React form
    const cabinCode = this.cabinCodeMap[query.cabin];

    const searchUrl = new URL("https://www.united.com/en/us/fsr/choose-flights");
    searchUrl.searchParams.set("f", query.origin);
    searchUrl.searchParams.set("t", query.destination);
    searchUrl.searchParams.set("d", query.date);
    searchUrl.searchParams.set("tt", "1");        // one-way
    searchUrl.searchParams.set("at", "1");         // award travel
    searchUrl.searchParams.set("sc", cabinCode);   // cabin class
    searchUrl.searchParams.set("px", String(query.passengers));
    searchUrl.searchParams.set("taxng", "1");
    searchUrl.searchParams.set("newHP", "True");
    searchUrl.searchParams.set("clm", cabinCode);
    searchUrl.searchParams.set("st", "bestmatches");
    searchUrl.searchParams.set("fareWheel", "True");

    console.log(`[united] Navigating to search URL: ${searchUrl.toString()}`);
    await page.goto(searchUrl.toString(), {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
  }

  protected async submitAndWaitForResults(page: Page): Promise<void> {
    // Wait for the flight results container to appear
    try {
      await page.waitForSelector(
        '[class*="flight-result"], [class*="FlightResult"], [data-test="flight-card"], #flightResults, [class*="flight-list"]',
        { timeout: 30000 }
      );
    } catch {
      // Results may be loaded in a different container or there may be no results
      console.log("[united] Waiting additional time for results to load...");
      await waitForNetworkIdle(page, 15000);
    }

    // Extra wait for all results to render
    await humanDelay(2000, 3000);
  }

  protected async parseResults(
    page: Page,
    query: SearchQuery
  ): Promise<AwardResult[]> {
    // Try to extract results from the page
    // United's DOM structure changes frequently, so we try multiple selectors
    const results = await page.evaluate(
      ({ programName, currencyName, query: q }) => {
        const awards: any[] = [];

        // Strategy 1: Look for flight cards with miles pricing
        const flightCards = document.querySelectorAll(
          '[class*="flight-result"], [class*="FlightResult"], [data-test="flight-card"], [class*="BookingCard"]'
        );

        for (const card of flightCards) {
          try {
            // Extract flight info from the card
            const flightNumEl = card.querySelector(
              '[class*="flight-number"], [class*="FlightNumber"], [class*="carrier-info"]'
            );
            const departEl = card.querySelector(
              '[class*="depart-time"], [class*="DepartureTime"]'
            );
            const arriveEl = card.querySelector(
              '[class*="arrive-time"], [class*="ArrivalTime"]'
            );
            const durationEl = card.querySelector(
              '[class*="duration"], [class*="Duration"]'
            );
            const stopsEl = card.querySelector(
              '[class*="stops"], [class*="Stops"]'
            );
            const milesEl = card.querySelector(
              '[class*="miles"], [class*="Miles"], [class*="price-miles"]'
            );
            const cashEl = card.querySelector(
              '[class*="tax"], [class*="cash"], [class*="fees"]'
            );

            const milesText = milesEl?.textContent?.replace(/[^0-9]/g, "") || "";
            const cashText = cashEl?.textContent?.replace(/[^0-9.]/g, "") || "";
            const stopsText = stopsEl?.textContent || "";

            let stops = 0;
            if (stopsText.toLowerCase().includes("nonstop")) stops = 0;
            else if (stopsText.match(/(\d+)/)) stops = parseInt(stopsText.match(/(\d+)/)![1]);

            if (milesText) {
              awards.push({
                program: programName,
                origin: q.origin,
                destination: q.destination,
                date: q.date,
                cabin: q.cabin,
                airline: flightNumEl?.textContent?.trim().split(/\s/)[0] || "UA",
                flightNumber: flightNumEl?.textContent?.trim() || "Unknown",
                departure: departEl?.textContent?.trim() || "",
                arrival: arriveEl?.textContent?.trim() || "",
                duration: durationEl?.textContent?.trim() || "",
                stops,
                miles: parseInt(milesText),
                cashFee: parseFloat(cashText) || 0,
                currency: currencyName,
                mixedCabin: false,
                seatsAvailable: null,
                bookingClass: null,
              });
            }
          } catch {
            // Skip unparseable cards
          }
        }

        // Strategy 2: If no cards found, try to find any miles pricing on the page
        if (awards.length === 0) {
          const allText = document.body.innerText;
          const milesPattern = /([\d,]+)\s*miles/gi;
          let match;
          while ((match = milesPattern.exec(allText)) !== null) {
            const miles = parseInt(match[1].replace(/,/g, ""));
            if (miles > 1000 && miles < 500000) {
              // Reasonable miles range
              awards.push({
                program: programName,
                origin: q.origin,
                destination: q.destination,
                date: q.date,
                cabin: q.cabin,
                airline: "United/Partner",
                flightNumber: "See browser",
                departure: "",
                arrival: "",
                duration: "",
                stops: -1,
                miles,
                cashFee: 0,
                currency: currencyName,
                mixedCabin: false,
                seatsAvailable: null,
                bookingClass: null,
              });
            }
          }
          // Deduplicate by miles
          const seen = new Set<number>();
          return awards.filter((a) => {
            if (seen.has(a.miles)) return false;
            seen.add(a.miles);
            return true;
          });
        }

        return awards;
      },
      { programName: this.programName, currencyName: this.currencyName, query }
    );

    return results as AwardResult[];
  }
}
