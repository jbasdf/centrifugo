import { Page } from "playwright";
import { BaseSearcher } from "./base.js";
import { Program, SearchQuery, AwardResult, CabinClass } from "../types.js";
import { waitForNetworkIdle, humanDelay } from "../utils/browser.js";

/**
 * Air France / KLM Flying Blue award search.
 *
 * Flying Blue is great because:
 *   - Amex transfers 1:1 to Flying Blue miles
 *   - "Promo Rewards" offer 25-50% discounts on specific routes
 *   - DEN is frequently targeted by Promo Rewards
 *   - SkyTeam alliance covers lots of transatlantic routes
 *
 * The search uses Air France's website (airfrance.us) which shows
 * Flying Blue award availability for AF, KLM, and SkyTeam partners.
 */
export class FlyingBlueSearcher extends BaseSearcher {
  readonly programName: Program = "flyingblue";
  readonly currencyName = "Miles";

  private readonly cabinMap: Record<CabinClass, string> = {
    economy: "ECONOMY",
    premium_economy: "PREMIUM",
    business: "BUSINESS",
    first: "LA_PREMIERE",
  };

  protected async navigateToSearch(page: Page): Promise<void> {
    // Air France award booking page
    await page.goto(
      "https://www.airfrance.us/search/offers?pax=1:0:0:0:0:0:0:0&cabinClass=ECONOMY&activeConnection=0&tripType=ONE_WAY",
      {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      }
    );
    await waitForNetworkIdle(page, 10000);

    // Handle cookie consent
    try {
      const acceptBtn = await page.$(
        'button:has-text("Accept"), [id*="cookie"] button, #didomi-notice-agree-button'
      );
      if (acceptBtn) {
        await acceptBtn.click();
        await humanDelay(500, 1000);
      }
    } catch {
      // No cookie banner
    }
  }

  protected async fillSearchForm(
    page: Page,
    query: SearchQuery
  ): Promise<void> {
    // Try to switch to "Use Miles" / award mode
    try {
      const milesToggle = await page.$(
        'button:has-text("Miles"), [data-testid="miles-toggle"], [class*="miles-toggle"], label:has-text("Use miles")'
      );
      if (milesToggle) {
        await milesToggle.click();
        await humanDelay(500, 1000);
      }
    } catch {
      console.log("[flyingblue] Could not find miles toggle");
    }

    // Set trip type to one-way
    try {
      const oneWay = await page.$(
        'button:has-text("One way"), [data-testid="one-way"], input[value="ONE_WAY"]'
      );
      if (oneWay) {
        await oneWay.click();
        await humanDelay(300, 500);
      }
    } catch {
      // May already be one-way from URL
    }

    // Fill origin
    try {
      const fromInput = await page.$(
        '[data-testid="origin-input"], input[placeholder*="From"], input[aria-label*="Departure"], [class*="origin"] input'
      );
      if (fromInput) {
        await fromInput.click();
        await humanDelay(200, 400);
        await fromInput.fill("");
        await page.keyboard.type(query.origin, { delay: 60 });
        await humanDelay(1000, 1500);

        // Click autocomplete suggestion
        const suggestion = await page.$(
          `[class*="suggestion"]:has-text("${query.origin}"), [role="option"]:first-child, [class*="autocomplete"] li:first-child`
        );
        if (suggestion) await suggestion.click();
        else await page.keyboard.press("Enter");
        await humanDelay(300, 500);
      }
    } catch (e) {
      console.log(`[flyingblue] Error filling origin: ${e}`);
    }

    // Fill destination
    try {
      const toInput = await page.$(
        '[data-testid="destination-input"], input[placeholder*="To"], input[aria-label*="Arrival"], [class*="destination"] input'
      );
      if (toInput) {
        await toInput.click();
        await humanDelay(200, 400);
        await toInput.fill("");
        await page.keyboard.type(query.destination, { delay: 60 });
        await humanDelay(1000, 1500);

        const suggestion = await page.$(
          `[class*="suggestion"]:has-text("${query.destination}"), [role="option"]:first-child, [class*="autocomplete"] li:first-child`
        );
        if (suggestion) await suggestion.click();
        else await page.keyboard.press("Enter");
        await humanDelay(300, 500);
      }
    } catch (e) {
      console.log(`[flyingblue] Error filling destination: ${e}`);
    }

    // Set date
    try {
      const dateInput = await page.$(
        '[data-testid="departure-date"], input[placeholder*="date"], [aria-label*="Departure date"]'
      );
      if (dateInput) {
        await dateInput.click();
        await humanDelay(300, 500);
        // Try filling directly
        const [year, month, day] = query.date.split("-");
        await dateInput.fill(`${month}/${day}/${year}`);
        await page.keyboard.press("Escape");
        await humanDelay(300, 500);
      }
    } catch (e) {
      console.log(`[flyingblue] Error setting date: ${e}`);
    }

    // Set cabin class
    try {
      const cabinSelect = await page.$(
        'select[name="cabinClass"], [data-testid="cabin-class"]'
      );
      if (cabinSelect) {
        await cabinSelect.selectOption(this.cabinMap[query.cabin]);
        await humanDelay(200, 400);
      }
    } catch {
      console.log("[flyingblue] Could not set cabin class");
    }
  }

  protected async submitAndWaitForResults(page: Page): Promise<void> {
    const searchBtn = await page.$(
      'button:has-text("Search"), button[type="submit"], [data-testid="search-button"]'
    );
    if (searchBtn) {
      await searchBtn.click();
    } else {
      await page.keyboard.press("Enter");
    }

    try {
      await page.waitForSelector(
        '[class*="flight-result"], [class*="FlightCard"], [data-testid="flight-card"], [class*="offer-card"]',
        { timeout: 30000 }
      );
    } catch {
      console.log("[flyingblue] Waiting additional time for results...");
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

        const cards = document.querySelectorAll(
          '[class*="flight-result"], [class*="FlightCard"], [data-testid="flight-card"], [class*="offer-card"], [class*="flight-row"]'
        );

        for (const card of cards) {
          try {
            const text = card.textContent || "";

            // Look for miles pricing
            const milesMatch = text.match(/([\d,]+)\s*(?:Miles|miles|mi\b)/i);
            if (!milesMatch) continue;

            const miles = parseInt(milesMatch[1].replace(/,/g, ""));
            if (miles < 1000 || miles > 500000) continue;

            // Check if this is a Promo Reward (discounted)
            const isPromo =
              text.toLowerCase().includes("promo") ||
              text.toLowerCase().includes("promotion");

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

            awards.push({
              program: programName,
              origin: q.origin,
              destination: q.destination,
              date: q.date,
              cabin: q.cabin,
              airline: flightMatch ? flightMatch[1] : "AF/KL",
              flightNumber: flightMatch ? `${flightMatch[1]}${flightMatch[2]}` : "Unknown",
              departure: times[0] || "",
              arrival: times[1] || "",
              duration: durMatch ? durMatch[1] : "",
              stops,
              miles,
              cashFee: cashMatch ? parseFloat(cashMatch[1].replace(/,/g, "")) : 0,
              currency: isPromo ? "Miles (PROMO)" : currencyName,
              mixedCabin: false,
              seatsAvailable: null,
              bookingClass: null,
              raw: isPromo ? { promo: true } : undefined,
            });
          } catch {
            // Skip
          }
        }

        return awards;
      },
      { programName: this.programName, currencyName: this.currencyName, query }
    );

    return results as AwardResult[];
  }
}
