import { SearchConfig, HubConfig, CabinClass, Program } from "./types.js";

/**
 * Hub cities reachable from SLC with direct flights to Rome FCO.
 * Each hub has notes on why it's strategically useful for award bookings.
 */
export const HUBS: HubConfig[] = [
  {
    code: "SEA",
    name: "Seattle",
    notes:
      "Alaska Airlines launches SEA-FCO direct May 2026. Oneworld inventory bookable via BA Avios. Short hop from SLC.",
    bestPrograms: ["alaska", "ba"],
  },
  {
    code: "IAH",
    name: "Houston",
    notes:
      "ITA Airways launches IAH-FCO direct May 2026. Star Alliance/Aeroplan inventory. United connects SLC-IAH frequently.",
    bestPrograms: ["united", "aeroplan"],
  },
  {
    code: "DEN",
    name: "Denver",
    notes:
      "Short hop from SLC. United hub. Direct LH flights to FRA/MUC. Flying Blue Promo Rewards often target DEN with 25% discounts.",
    bestPrograms: ["united", "flyingblue", "aeroplan"],
  },
  {
    code: "ORD",
    name: "Chicago O'Hare",
    notes:
      "Massive United/AA hub. High volume of transatlantic flights. 3-4h positioning from SLC.",
    bestPrograms: ["united", "ba", "aeroplan"],
  },
  {
    code: "JFK",
    name: "New York JFK",
    notes:
      "Highest volume of nonstop flights to FCO (Delta, ITA, AA, etc). 4-5h positioning from SLC.",
    bestPrograms: ["ba", "flyingblue", "aeroplan"],
  },
  {
    code: "EWR",
    name: "Newark",
    notes:
      "United hub with nonstop to FCO. Star Alliance options. 4-5h positioning from SLC.",
    bestPrograms: ["united", "aeroplan"],
  },
];

/**
 * Generate date strings for a month range.
 * Returns YYYY-MM-DD for each day in the range.
 */
export function generateDates(
  startDate: string,
  endDate: string
): string[] {
  const dates: string[] = [];
  const current = new Date(startDate);
  const end = new Date(endDate);

  while (current <= end) {
    dates.push(current.toISOString().split("T")[0]);
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

/**
 * Generate dates for specific days of the week in a range.
 * Useful for searching only weekdays or weekends.
 * @param daysOfWeek - 0=Sunday, 6=Saturday
 */
export function generateDatesForDays(
  startDate: string,
  endDate: string,
  daysOfWeek: number[]
): string[] {
  return generateDates(startDate, endDate).filter((d) =>
    daysOfWeek.includes(new Date(d).getDay())
  );
}

/**
 * Default search configuration for SLC to Rome in May 2026.
 */
export function getDefaultConfig(overrides?: Partial<SearchConfig>): SearchConfig {
  // Search every 3 days in May 2026 to get a good spread
  const allMayDates = generateDates("2026-05-01", "2026-05-31");
  const sampledDates = allMayDates.filter((_, i) => i % 3 === 0);

  return {
    hubs: HUBS,
    destination: "FCO",
    dates: sampledDates,
    cabins: ["economy", "business"] as CabinClass[],
    passengers: 1,
    programs: ["united", "alaska", "ba", "flyingblue", "aeroplan"] as Program[],
    delayBetweenSearches: 3000, // 3s between searches to be respectful
    headless: false, // headed by default so you can handle CAPTCHAs
    ...overrides,
  };
}

/**
 * Get hub-program combinations that make sense.
 * Not all programs are useful from all hubs.
 */
export function getRelevantSearches(config: SearchConfig) {
  const searches: Array<{ hub: HubConfig; program: Program }> = [];

  for (const hub of config.hubs) {
    for (const program of config.programs) {
      if (hub.bestPrograms.includes(program)) {
        searches.push({ hub, program });
      }
    }
  }

  return searches;
}
