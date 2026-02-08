import { Page } from "playwright";
import { BaseSearcher } from "./base.js";
import { Program, SearchQuery, AwardResult, CabinClass } from "../types.js";
import { waitForNetworkIdle, humanDelay } from "../utils/browser.js";

/**
 * British Airways Avios award search (ba.com).
 *
 * BA is one of the best tools for searching Oneworld award availability because:
 *   - Shows exact Avios pricing per segment
 *   - Shows partner airline availability (AA, Finnair, Iberia, etc.)
 *   - Amex points transfer 1:1 to Avios
 *
 * BA's Reward Flight Finder (ba.com/travel/redeem) is the main search tool.
 * They also have a calendar view that shows availability across a month.
 *
 * Note: BA requires login to search reward flights. The persistent browser
 * profile handles this - you log in once and the session persists.
 */
export class BritishAirwaysSearcher extends BaseSearcher {
  readonly programName: Program = "ba";
  readonly currencyName = "Avios";

  private readonly cabinMap: Record<CabinClass, string> = {
    economy: "M",
    premium_economy: "W",
    business: "C",
    first: "F",
  };

  protected async navigateToSearch(page: Page): Promise<void> {
    await page.goto("https://www.britishairways.com/travel/redeem/execclub/", {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    await waitForNetworkIdle(page, 10000);

    // Handle cookie consent banner
    try {
      const acceptCookies = await page.$(
        'button:has-text("Accept"), [id*="cookie"] button, [class*="cookie"] button:has-text("Accept")'
      );
      if (acceptCookies) {
        await acceptCookies.click();
        await humanDelay(500, 1000);
      }
    } catch {
      // Cookie banner may not appear
    }
  }

  protected async fillSearchForm(
    page: Page,
    query: SearchQuery
  ): Promise<void> {
    // BA's reward search form

    // Select one-way
    try {
      const oneWay = await page.$(
        'input[value="oneWay"], label:has-text("One way"), [data-test="oneWay"]'
      );
      if (oneWay) {
        await oneWay.click();
        await humanDelay(300, 500);
      }
    } catch {
      console.log("[ba] Could not select one-way trip type");
    }

    // Fill origin
    try {
      const fromInput = await page.$(
        '#planTripFrom, input[name="from"], [data-test="origin-input"], [placeholder*="From"], [aria-label*="From"]'
      );
      if (fromInput) {
        await fromInput.click();
        await humanDelay(200, 400);
        await fromInput.fill("");
        await page.keyboard.type(query.origin, { delay: 60 });
        await humanDelay(1000, 1500);

        // Select from autocomplete
        const suggestion = await page.$(
          `[class*="suggestion"]:has-text("${query.origin}"), [class*="autocomplete"] li:first-child, [role="option"]:first-child`
        );
        if (suggestion) {
          await suggestion.click();
        } else {
          await page.keyboard.press("Enter");
        }
        await humanDelay(300, 500);
      }
    } catch (e) {
      console.log(`[ba] Error filling origin: ${e}`);
    }

    // Fill destination
    try {
      const toInput = await page.$(
        '#planTripTo, input[name="to"], [data-test="destination-input"], [placeholder*="To"], [aria-label*="To"]'
      );
      if (toInput) {
        await toInput.click();
        await humanDelay(200, 400);
        await toInput.fill("");
        await page.keyboard.type(query.destination, { delay: 60 });
        await humanDelay(1000, 1500);

        const suggestion = await page.$(
          `[class*="suggestion"]:has-text("${query.destination}"), [class*="autocomplete"] li:first-child, [role="option"]:first-child`
        );
        if (suggestion) {
          await suggestion.click();
        } else {
          await page.keyboard.press("Enter");
        }
        await humanDelay(300, 500);
      }
    } catch (e) {
      console.log(`[ba] Error filling destination: ${e}`);
    }

    // Set date
    try {
      const dateInput = await page.$(
        '#planTripDate, input[name="departureDate"], [data-test="departure-date"], [placeholder*="date"]'
      );
      if (dateInput) {
        await dateInput.click();
        await humanDelay(300, 500);
        // BA typically uses DD/MM/YYYY format
        const [year, month, day] = query.date.split("-");
        await dateInput.fill(`${day}/${month}/${year}`);
        await page.keyboard.press("Escape");
        await humanDelay(300, 500);
      }
    } catch (e) {
      console.log(`[ba] Error setting date: ${e}`);
    }

    // Set cabin class
    try {
      const cabinSelect = await page.$(
        'select[name="CabinCode"], [data-test="cabin-class"], #cabin-class-select'
      );
      if (cabinSelect) {
        await cabinSelect.selectOption(this.cabinMap[query.cabin]);
        await humanDelay(200, 400);
      }
    } catch {
      console.log("[ba] Could not set cabin class");
    }
  }

  protected async submitAndWaitForResults(page: Page): Promise<void> {
    // Click search button
    const searchBtn = await page.$(
      'button:has-text("Search"), input[type="submit"], [data-test="search-submit"], button[type="submit"]'
    );
    if (searchBtn) {
      await searchBtn.click();
    } else {
      await page.keyboard.press("Enter");
    }

    // Wait for results
    try {
      await page.waitForSelector(
        '[class*="flight-result"], [class*="FlightList"], [data-test="flight-option"], table[class*="flight"]',
        { timeout: 30000 }
      );
    } catch {
      console.log("[ba] Waiting additional time for results...");
      await waitForNetworkIdle(page, 15000);
    }

    await humanDelay(2000, 3000);
  }

  protected async parseResults(
    page: Page,
    query: SearchQuery
  ): Promise<AwardResult[]> {
    const results = await page.evaluate(
      ({ programName, currencyName, query: q }) => {
        const awards: any[] = [];

        // BA typically shows results in a table or card format
        const rows = document.querySelectorAll(
          '[class*="flight-result"], [class*="FlightList"] > *, [data-test="flight-option"], tr[class*="flight"]'
        );

        for (const row of rows) {
          try {
            const text = row.textContent || "";

            // Look for Avios pricing
            const aviosMatch = text.match(/([\d,]+)\s*Avios/i);
            if (!aviosMatch) continue;

            const miles = parseInt(aviosMatch[1].replace(/,/g, ""));
            if (miles < 1000 || miles > 500000) continue;

            // Extract times
            const timePattern = /(\d{1,2}:\d{2})/g;
            const times = text.match(timePattern) || [];

            // Extract flight number
            const flightMatch = text.match(/([A-Z]{2})\s*(\d{1,4})/);

            // Extract stops
            let stops = 0;
            if (text.toLowerCase().includes("direct") || text.toLowerCase().includes("nonstop")) {
              stops = 0;
            } else {
              const stopsMatch = text.match(/(\d+)\s*stop/i);
              if (stopsMatch) stops = parseInt(stopsMatch[1]);
            }

            // Extract cash fees (BA shows in GBP or USD)
            const cashMatch = text.match(/[£$€]\s*([\d,.]+)/);

            // Duration
            const durMatch = text.match(/(\d+h\s*\d*m?|\d+:\d+)/);

            awards.push({
              program: programName,
              origin: q.origin,
              destination: q.destination,
              date: q.date,
              cabin: q.cabin,
              airline: flightMatch ? flightMatch[1] : "BA",
              flightNumber: flightMatch ? `${flightMatch[1]}${flightMatch[2]}` : "Unknown",
              departure: times[0] || "",
              arrival: times[1] || "",
              duration: durMatch ? durMatch[1] : "",
              stops,
              miles,
              cashFee: cashMatch ? parseFloat(cashMatch[1].replace(/,/g, "")) : 0,
              currency: currencyName,
              mixedCabin: text.toLowerCase().includes("mixed"),
              seatsAvailable: null,
              bookingClass: null,
            });
          } catch {
            // Skip unparseable rows
          }
        }

        return awards;
      },
      { programName: this.programName, currencyName: this.currencyName, query }
    );

    return results as AwardResult[];
  }
}
