import { Page } from "playwright";
import { BaseSearcher } from "./base.js";
import { Program, SearchQuery, AwardResult, CabinClass } from "../types.js";
import { waitForNetworkIdle, humanDelay } from "../utils/browser.js";

/**
 * Alaska Airlines Mileage Plan award search.
 *
 * Alaska's website allows searching partner awards (Oneworld, etc).
 * Important for:
 *   - SEA-FCO direct on Alaska (launching May 2026)
 *   - Partner awards on Oneworld carriers
 *
 * Alaska uses a fairly standard search form. We navigate to the booking page,
 * check "Use Miles", fill the form, and parse results.
 */
export class AlaskaSearcher extends BaseSearcher {
  readonly programName: Program = "alaska";
  readonly currencyName = "Miles";

  protected async navigateToSearch(page: Page): Promise<void> {
    // Go directly to the booking page
    await page.goto(
      "https://www.alaskaair.com/booking/flights",
      {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      }
    );
    await waitForNetworkIdle(page, 10000);
  }

  protected async fillSearchForm(
    page: Page,
    query: SearchQuery
  ): Promise<void> {
    // Try to enable "Use Miles" toggle
    try {
      const milesToggle = await page.$(
        '[data-testid="awardToggle"], #prior-award-travel, [class*="award-toggle"], input[name="IsAwardBooking"]'
      );
      if (milesToggle) {
        const isChecked = await milesToggle.isChecked().catch(() => false);
        if (!isChecked) {
          await milesToggle.click();
          await humanDelay(500, 1000);
        }
      } else {
        // Try clicking a label or button that enables award mode
        const awardLabel = await page.$(
          'label:has-text("Use miles"), button:has-text("Use miles"), [class*="award"]'
        );
        if (awardLabel) await awardLabel.click();
      }
    } catch (e) {
      console.log(`[alaska] Could not find miles toggle: ${e}`);
    }

    await humanDelay(500, 800);

    // Select one-way
    try {
      const oneWayOption = await page.$(
        '[data-testid="oneWayRadio"], input[value="oneway"], label:has-text("One-way")'
      );
      if (oneWayOption) {
        await oneWayOption.click();
        await humanDelay(300, 500);
      }
    } catch {
      console.log("[alaska] Could not select one-way");
    }

    // Fill origin
    await this.selectAirport(
      page,
      '#prior-prior-prior-prior-prior-prior-prior-prior-from-prior-prior-input, [data-testid="prior-fromCity"], #prior-prior-from-input, input[name="prior-origin"], [placeholder*="From"]',
      query.origin
    );

    // Fill destination
    await this.selectAirport(
      page,
      '#prior-prior-prior-prior-prior-prior-prior-prior-to-prior-prior-input, [data-testid="prior-toCity"], #prior-prior-to-input, input[name="prior-destination"], [placeholder*="To"]',
      query.destination
    );

    // Set departure date
    const dateInput = await page.$(
      '[data-testid="prior-departDate"], #prior-prior-depart-date, input[name="DepartureDate"], [placeholder*="Depart"]'
    );
    if (dateInput) {
      await dateInput.click();
      await humanDelay(300, 500);
      await dateInput.fill(this.formatAlaskaDate(query.date));
      await page.keyboard.press("Escape");
      await humanDelay(300, 500);
    }

    // Set cabin class if not economy
    if (query.cabin !== "economy") {
      try {
        const cabinDropdown = await page.$(
          'select[name="prior-CabinType"], [data-testid="prior-cabinClass"]'
        );
        if (cabinDropdown) {
          const value = this.cabinToAlaskaValue(query.cabin);
          await cabinDropdown.selectOption(value);
          await humanDelay(200, 400);
        }
      } catch {
        console.log("[alaska] Could not set cabin class");
      }
    }
  }

  protected async submitAndWaitForResults(page: Page): Promise<void> {
    // Click search button
    const searchBtn = await page.$(
      '[data-testid="searchFlights"], button[type="submit"]:has-text("Search"), button:has-text("Find flights"), #prior-prior-submit'
    );
    if (searchBtn) {
      await searchBtn.click();
    } else {
      await page.keyboard.press("Enter");
    }

    // Wait for results page to load
    try {
      await page.waitForSelector(
        '[class*="flight-result"], [data-testid="flightRow"], [class*="FlightCard"], #flight-results',
        { timeout: 30000 }
      );
    } catch {
      console.log("[alaska] Waiting additional time for results...");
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

        // Look for flight result rows
        const rows = document.querySelectorAll(
          '[class*="flight-result"], [data-testid="flightRow"], [class*="FlightCard"], [class*="flight-option"]'
        );

        for (const row of rows) {
          try {
            const text = row.textContent || "";

            // Extract miles - look for number followed by "miles"
            const milesMatch = text.match(/([\d,]+)\s*(?:miles|mi\b)/i);
            if (!milesMatch) continue;

            const miles = parseInt(milesMatch[1].replace(/,/g, ""));
            if (miles < 1000 || miles > 500000) continue;

            // Extract times
            const timePattern = /(\d{1,2}:\d{2}\s*(?:AM|PM)?)/gi;
            const times = text.match(timePattern) || [];

            // Extract flight number
            const flightMatch = text.match(/([A-Z]{2})\s*(\d{1,4})/);

            // Extract stops
            let stops = 0;
            if (text.toLowerCase().includes("nonstop") || text.toLowerCase().includes("non-stop")) {
              stops = 0;
            } else {
              const stopsMatch = text.match(/(\d+)\s*stop/i);
              if (stopsMatch) stops = parseInt(stopsMatch[1]);
            }

            // Extract cash fees
            const cashMatch = text.match(/\$\s*([\d,.]+)/);

            // Extract duration
            const durMatch = text.match(/(\d+h\s*\d*m?|\d+\s*hr\s*\d*\s*min)/i);

            awards.push({
              program: programName,
              origin: q.origin,
              destination: q.destination,
              date: q.date,
              cabin: q.cabin,
              airline: flightMatch ? flightMatch[1] : "AS",
              flightNumber: flightMatch ? `${flightMatch[1]}${flightMatch[2]}` : "Unknown",
              departure: times[0] || "",
              arrival: times[1] || "",
              duration: durMatch ? durMatch[1] : "",
              stops,
              miles,
              cashFee: cashMatch ? parseFloat(cashMatch[1].replace(/,/g, "")) : 0,
              currency: currencyName,
              mixedCabin: false,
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

  private formatAlaskaDate(dateStr: string): string {
    // Alaska expects MM/DD/YYYY
    const [year, month, day] = dateStr.split("-");
    return `${month}/${day}/${year}`;
  }

  private cabinToAlaskaValue(cabin: CabinClass): string {
    switch (cabin) {
      case "business":
      case "first":
        return "Business";
      case "premium_economy":
        return "Premium";
      default:
        return "Coach";
    }
  }
}
