import { chromium, BrowserContext, Page } from "playwright";
import path from "path";
import { fileURLToPath } from "url";
import { Program } from "../types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROFILES_DIR = path.resolve(__dirname, "../../.browser-profiles");

/**
 * Create a persistent browser context for a given program.
 * Persistent contexts keep cookies/sessions across runs, so you
 * only need to log in once per program.
 */
export async function createBrowserContext(
  program: Program,
  options: { headless: boolean } = { headless: false }
): Promise<BrowserContext> {
  const userDataDir = path.join(PROFILES_DIR, program);

  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: options.headless,
    viewport: { width: 1440, height: 900 },
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    locale: "en-US",
    timezoneId: "America/Denver",
    geolocation: { latitude: 40.7608, longitude: -111.891 }, // SLC
    permissions: ["geolocation"],
    args: [
      "--disable-blink-features=AutomationControlled",
      "--disable-features=IsolateOrigins,site-per-process",
      "--no-sandbox",
    ],
    ignoreDefaultArgs: ["--enable-automation"],
  });

  // Remove webdriver flag that sites use to detect automation
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", {
      get: () => undefined,
    });
    // Overwrite the chrome.runtime to avoid detection
    (window as any).chrome = { runtime: {} };
  });

  return context;
}

/**
 * Wait for a page to be "settled" - no pending network requests.
 */
export async function waitForNetworkIdle(
  page: Page,
  timeout = 15000
): Promise<void> {
  try {
    await page.waitForLoadState("networkidle", { timeout });
  } catch {
    // Network idle timeout is not critical, page may still be usable
  }
}

/**
 * Human-like delay between actions.
 */
export function humanDelay(min = 500, max = 1500): Promise<void> {
  const ms = Math.floor(Math.random() * (max - min) + min);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Type text with human-like timing.
 */
export async function humanType(
  page: Page,
  selector: string,
  text: string
): Promise<void> {
  await page.click(selector);
  await humanDelay(200, 400);
  // Clear existing text
  await page.fill(selector, "");
  await humanDelay(100, 200);
  // Type character by character with varying speed
  for (const char of text) {
    await page.keyboard.type(char, {
      delay: Math.floor(Math.random() * 80 + 30),
    });
  }
}

/**
 * Take a screenshot for debugging.
 */
export async function screenshot(
  page: Page,
  name: string
): Promise<string> {
  const screenshotDir = path.resolve(__dirname, "../../results/screenshots");
  const filePath = path.join(
    screenshotDir,
    `${name}-${Date.now()}.png`
  );

  // Ensure directory exists
  const { mkdir } = await import("fs/promises");
  await mkdir(screenshotDir, { recursive: true });

  await page.screenshot({ path: filePath, fullPage: true });
  return filePath;
}

/**
 * Wait for user intervention (e.g., CAPTCHA solving).
 * Shows a message and waits for a specific element to appear.
 */
export async function waitForUserIntervention(
  page: Page,
  message: string,
  readySelector: string,
  timeout = 120000
): Promise<void> {
  console.log(`\n⏳ ${message}`);
  console.log("   Waiting for you to complete the action in the browser...\n");

  try {
    await page.waitForSelector(readySelector, { timeout });
  } catch {
    console.log("   Timeout waiting for user action. Continuing anyway...");
  }
}
