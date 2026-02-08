import { Page } from "playwright";
import { BaseSearcher } from "./base.js";
import { Program, SearchQuery, AwardResult, CabinClass } from "../types.js";
import { waitForNetworkIdle, humanDelay } from "../utils/browser.js";

/**
 * Air Canada Aeroplan award search.
 *
 * Aeroplan is excellent for:
 *   - Star Alliance partner awards (United, Lufthansa, Swiss, ITA Airways, etc.)
 *   - Fixed award charts for partner airlines (predictable pricing)
 *   - Amex transfers 1:1 to Aeroplan
 *   - ITA Airways IAH-FCO bookable through Aeroplan
 *   - Lufthansa DEN-FRA/MUC bookable through Aeroplan
 *
 * Aeroplan's website (aircanada.com) shows availability for all Star Alliance
 * partners and some additional partners.
 */
export class AeroplanSearcher extends BaseSearcher {
  readonly programName: Program = "aeroplan";
  readonly currencyName = "Points";

  private readonly cabinMap: Record<CabinClass, string> = {
    economy: "economy",
    premium_economy: "premiumEconomy",
    business: "business",
    first: "first",
  };

  protected async navigateToSearch(page: Page): Promise<void> {
    // Aeroplan's flight search page
    await page.goto(
      "https://www.aircanada.com/aeroplan/redeem/availability/outbound",
      {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      }
    );
    await waitForNetworkIdle(page, 10000);

    // Handle cookie consent
    try {
      const acceptBtn = await page.$(
        'button:has-text("Accept"), [id*="cookie"] button, [class*="cookie-consent"] button'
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
    // Aeroplan's search - try URL-based approach first (more reliable)
    const searchUrl = this.buildSearchUrl(query);
    console.log(`[aeroplan] Navigating to: ${searchUrl}`);

    await page.goto(searchUrl, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
  }

  protected async submitAndWaitForResults(page: Page): Promise<void> {
    // URL-based search auto-submits, just wait for results
    try {
      await page.waitForSelector(
        '[class*="flight-result"], [class*="FlightCard"], [data-testid="flight-row"], [class*="bound-row"]',
        { timeout: 30000 }
      );
    } catch {
      console.log("[aeroplan] Waiting additional time for results...");
      await waitForNetworkIdle(page, 15000);
    }

    await humanDelay(2000, 3000);
  }

  protected async parseResults(
    page: Page,
    query: SearchQuery
  ): Promise<AwardResult[]> {
    // Also try to capture network responses that contain flight data
    const results = await page.evaluate(
      ({ programName, currencyName, query: q }) => {
        const awards: any[] = [];

        // Look for flight result elements
        const rows = document.querySelectorAll(
          '[class*="flight-result"], [class*="FlightCard"], [data-testid="flight-row"], [class*="bound-row"], [class*="availability-row"]'
        );

        for (const row of rows) {
          try {
            const text = row.textContent || "";

            // Aeroplan shows points
            const pointsMatch = text.match(/([\d,]+)\s*(?:points|pts)/i);
            if (!pointsMatch) continue;

            const miles = parseInt(pointsMatch[1].replace(/,/g, ""));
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

            const cashMatch = text.match(/[C$€£]\s*\$?\s*([\d,.]+)/);
            const durMatch = text.match(/(\d+h\s*\d*m?|\d+:\d+)/);

            // Check for "lowest" or "market" fare type
            const isMarketFare =
              text.toLowerCase().includes("market") ||
              text.toLowerCase().includes("dynamic");

            awards.push({
              program: programName,
              origin: q.origin,
              destination: q.destination,
              date: q.date,
              cabin: q.cabin,
              airline: flightMatch ? flightMatch[1] : "AC/Partner",
              flightNumber: flightMatch ? `${flightMatch[1]}${flightMatch[2]}` : "Unknown",
              departure: times[0] || "",
              arrival: times[1] || "",
              duration: durMatch ? durMatch[1] : "",
              stops,
              miles,
              cashFee: cashMatch ? parseFloat(cashMatch[1].replace(/,/g, "")) : 0,
              currency: isMarketFare ? "Points (Dynamic)" : currencyName,
              mixedCabin: text.toLowerCase().includes("mixed"),
              seatsAvailable: null,
              bookingClass: null,
              raw: isMarketFare ? { dynamicPricing: true } : undefined,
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

  private buildSearchUrl(query: SearchQuery): string {
    // Aeroplan URL pattern for award search
    const url = new URL(
      "https://www.aircanada.com/aeroplan/redeem/availability/outbound"
    );
    url.searchParams.set("org0", query.origin);
    url.searchParams.set("dest0", query.destination);
    url.searchParams.set("departureDate0", query.date);
    url.searchParams.set("lang", "en-US");
    url.searchParams.set("tripType", "O"); // One-way
    url.searchParams.set("ADT", String(query.passengers));
    url.searchParams.set("YTH", "0");
    url.searchParams.set("CHD", "0");
    url.searchParams.set("INF", "0");
    url.searchParams.set("INS", "0");
    url.searchParams.set("marketCode", "US");

    return url.toString();
  }
}
