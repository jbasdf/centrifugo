import { BrowserContext, Page } from "playwright";
import { Program, SearchQuery, AwardResult, SearchResults } from "../types.js";
import {
  createBrowserContext,
  waitForNetworkIdle,
  humanDelay,
  screenshot,
} from "../utils/browser.js";

/**
 * Base class for all award flight searchers.
 *
 * Each searcher implements the search flow for a specific loyalty program website.
 * The flow is:
 *   1. Launch browser with persistent profile (keeps login sessions)
 *   2. Navigate to the award search page
 *   3. Fill in search parameters
 *   4. Wait for results to load
 *   5. Parse results from the DOM
 *   6. Return structured AwardResult[]
 *
 * Subclasses must implement:
 *   - programName: the Program identifier
 *   - currencyName: e.g. "Avios", "Miles", "Points"
 *   - navigateToSearch(page): go to the award search form
 *   - fillSearchForm(page, query): fill in origin/dest/date/cabin
 *   - submitAndWaitForResults(page): click search and wait for results
 *   - parseResults(page, query): extract results from the DOM
 *
 * The base class handles browser lifecycle, error handling, screenshots,
 * and retry logic.
 */
export abstract class BaseSearcher {
  abstract readonly programName: Program;
  abstract readonly currencyName: string;

  protected context: BrowserContext | null = null;
  protected headless: boolean;

  constructor(options: { headless: boolean } = { headless: false }) {
    this.headless = options.headless;
  }

  /**
   * Main entry point: search for award flights.
   */
  async search(query: SearchQuery): Promise<SearchResults> {
    const startTime = Date.now();

    try {
      if (!this.context) {
        this.context = await createBrowserContext(this.programName, {
          headless: this.headless,
        });
      }

      const page = await this.context.newPage();

      try {
        console.log(
          `[${this.programName}] Searching ${query.origin} → ${query.destination} on ${query.date} (${query.cabin})`
        );

        await this.navigateToSearch(page);
        await humanDelay(1000, 2000);

        await this.fillSearchForm(page, query);
        await humanDelay(500, 1000);

        await this.submitAndWaitForResults(page);

        const results = await this.parseResults(page, query);

        console.log(
          `[${this.programName}] Found ${results.length} results in ${Date.now() - startTime}ms`
        );

        return {
          program: this.programName,
          query,
          results,
          searchedAt: new Date().toISOString(),
        };
      } catch (error) {
        const screenshotPath = await screenshot(
          page,
          `error-${this.programName}`
        ).catch(() => "screenshot failed");

        console.error(
          `[${this.programName}] Error searching: ${error}. Screenshot: ${screenshotPath}`
        );

        return {
          program: this.programName,
          query,
          results: [],
          searchedAt: new Date().toISOString(),
          error: String(error),
        };
      } finally {
        await page.close();
      }
    } catch (error) {
      return {
        program: this.programName,
        query,
        results: [],
        searchedAt: new Date().toISOString(),
        error: `Browser error: ${error}`,
      };
    }
  }

  /**
   * Run multiple searches sequentially with delays between them.
   */
  async searchMultiple(
    queries: SearchQuery[],
    delayMs = 3000
  ): Promise<SearchResults[]> {
    const results: SearchResults[] = [];

    for (let i = 0; i < queries.length; i++) {
      const result = await this.search(queries[i]);
      results.push(result);

      // Delay between searches (skip after last one)
      if (i < queries.length - 1) {
        const jitter = Math.random() * 2000;
        await new Promise((r) => setTimeout(r, delayMs + jitter));
      }
    }

    return results;
  }

  /**
   * Close the browser context.
   */
  async close(): Promise<void> {
    if (this.context) {
      await this.context.close();
      this.context = null;
    }
  }

  // --- Abstract methods for subclasses ---

  /** Navigate to the award search page. */
  protected abstract navigateToSearch(page: Page): Promise<void>;

  /** Fill in the search form with origin, destination, date, cabin. */
  protected abstract fillSearchForm(
    page: Page,
    query: SearchQuery
  ): Promise<void>;

  /** Submit the search and wait for results to appear. */
  protected abstract submitAndWaitForResults(page: Page): Promise<void>;

  /** Parse award flight results from the loaded page. */
  protected abstract parseResults(
    page: Page,
    query: SearchQuery
  ): Promise<AwardResult[]>;

  // --- Helper methods available to subclasses ---

  /**
   * Select an airport from a typeahead/autocomplete dropdown.
   * Common pattern across airline sites: type code, wait for dropdown, click match.
   */
  protected async selectAirport(
    page: Page,
    inputSelector: string,
    code: string,
    dropdownItemSelector?: string
  ): Promise<void> {
    await page.click(inputSelector);
    await humanDelay(200, 400);
    await page.fill(inputSelector, "");
    await humanDelay(100, 200);

    // Type the airport code
    for (const char of code) {
      await page.keyboard.type(char, {
        delay: Math.floor(Math.random() * 60 + 30),
      });
    }

    await humanDelay(800, 1500);

    // Try to click the first matching dropdown item
    if (dropdownItemSelector) {
      try {
        await page.waitForSelector(dropdownItemSelector, { timeout: 5000 });
        await page.click(dropdownItemSelector);
      } catch {
        // Dropdown may not appear, try pressing Enter instead
        await page.keyboard.press("Enter");
      }
    } else {
      await page.keyboard.press("Enter");
    }

    await humanDelay(300, 600);
  }

  /**
   * Set a date in a date picker.
   * Many airline sites use custom date pickers. This tries common approaches.
   */
  protected async setDate(
    page: Page,
    inputSelector: string,
    dateStr: string
  ): Promise<void> {
    await page.click(inputSelector);
    await humanDelay(200, 400);

    // Try to clear and type the date directly
    await page.fill(inputSelector, dateStr);
    await humanDelay(200, 400);
    await page.keyboard.press("Escape");
  }
}
