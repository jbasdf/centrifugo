import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { AwardResult, SearchResults, Program } from "../types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RESULTS_DIR = path.resolve(__dirname, "../../results");

/**
 * Save search results to a JSON file.
 */
export async function saveResults(results: SearchResults): Promise<string> {
  await mkdir(RESULTS_DIR, { recursive: true });

  const filename = `${results.program}-${results.query.origin}-${results.query.destination}-${results.query.date}-${results.query.cabin}.json`;
  const filePath = path.join(RESULTS_DIR, filename);

  await writeFile(filePath, JSON.stringify(results, null, 2));
  return filePath;
}

/**
 * Save aggregated results across all programs to a single comparison file.
 */
export async function saveComparisonReport(
  allResults: SearchResults[]
): Promise<string> {
  await mkdir(RESULTS_DIR, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filePath = path.join(RESULTS_DIR, `comparison-${timestamp}.json`);

  // Flatten all results and sort by miles cost
  const flatResults = allResults.flatMap((sr) =>
    sr.results.map((r) => ({
      ...r,
      queryDate: sr.query.date,
      queryCabin: sr.query.cabin,
    }))
  );

  flatResults.sort((a, b) => a.miles - b.miles);

  const report = {
    generatedAt: new Date().toISOString(),
    totalSearches: allResults.length,
    totalResults: flatResults.length,
    errors: allResults.filter((r) => r.error).map((r) => ({
      program: r.program,
      query: r.query,
      error: r.error,
    })),
    bestDeals: flatResults.slice(0, 20),
    byProgram: groupBy(flatResults, "program"),
    byHub: groupBy(flatResults, "origin"),
    byCabin: groupBy(flatResults, "cabin"),
    allResults: flatResults,
  };

  await writeFile(filePath, JSON.stringify(report, null, 2));
  return filePath;
}

/**
 * Print a summary table to the console.
 */
export function printResultsSummary(allResults: SearchResults[]): void {
  const flatResults = allResults.flatMap((sr) => sr.results);

  if (flatResults.length === 0) {
    console.log("\nNo award flights found.");
    return;
  }

  console.log("\n" + "=".repeat(120));
  console.log("AWARD FLIGHT SEARCH RESULTS");
  console.log("=".repeat(120));

  // Group by cabin class
  for (const cabin of ["economy", "business", "first"]) {
    const cabinResults = flatResults
      .filter((r) => r.cabin === cabin)
      .sort((a, b) => a.miles - b.miles);

    if (cabinResults.length === 0) continue;

    console.log(`\n--- ${cabin.toUpperCase()} ---`);
    console.log(
      padRight("Program", 14) +
      padRight("Route", 12) +
      padRight("Date", 12) +
      padRight("Flight", 10) +
      padRight("Depart", 8) +
      padRight("Arrive", 8) +
      padRight("Duration", 10) +
      padRight("Stops", 6) +
      padRight("Miles", 10) +
      padRight("Cash", 8) +
      padRight("Seats", 6)
    );
    console.log("-".repeat(120));

    for (const r of cabinResults.slice(0, 25)) {
      console.log(
        padRight(r.program, 14) +
        padRight(`${r.origin}-${r.destination}`, 12) +
        padRight(r.date, 12) +
        padRight(r.flightNumber, 10) +
        padRight(r.departure, 8) +
        padRight(r.arrival, 8) +
        padRight(r.duration, 10) +
        padRight(String(r.stops), 6) +
        padRight(r.miles.toLocaleString(), 10) +
        padRight(`$${r.cashFee}`, 8) +
        padRight(r.seatsAvailable !== null ? String(r.seatsAvailable) : "?", 6)
      );
    }

    if (cabinResults.length > 25) {
      console.log(`  ... and ${cabinResults.length - 25} more results`);
    }
  }

  // Summary stats
  console.log("\n" + "=".repeat(120));
  console.log("SUMMARY");
  console.log("-".repeat(60));

  const byProgram = groupBy(flatResults, "program");
  for (const [program, results] of Object.entries(byProgram)) {
    const miles = results.map((r: AwardResult) => r.miles);
    const minMiles = Math.min(...miles);
    const minResult = results.find((r: AwardResult) => r.miles === minMiles)!;
    console.log(
      `  ${padRight(program, 12)} ${results.length} results, best: ${minMiles.toLocaleString()} miles (${minResult.origin}-${minResult.destination} ${minResult.date} ${minResult.cabin})`
    );
  }

  const errors = allResults.filter((r) => r.error);
  if (errors.length > 0) {
    console.log(`\n  ${errors.length} searches had errors.`);
  }

  console.log("=".repeat(120));
}

/**
 * Export results to CSV format.
 */
export async function exportToCsv(allResults: SearchResults[]): Promise<string> {
  await mkdir(RESULTS_DIR, { recursive: true });

  const flatResults = allResults.flatMap((sr) => sr.results);
  const headers = [
    "Program", "Origin", "Destination", "Date", "Cabin",
    "Airline", "Flight", "Departure", "Arrival", "Duration",
    "Stops", "Miles", "Cash Fee", "Currency", "Seats Available",
  ];

  const rows = flatResults.map((r) => [
    r.program, r.origin, r.destination, r.date, r.cabin,
    r.airline, r.flightNumber, r.departure, r.arrival, r.duration,
    r.stops, r.miles, r.cashFee, r.currency, r.seatsAvailable ?? "",
  ]);

  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filePath = path.join(RESULTS_DIR, `results-${timestamp}.csv`);
  await writeFile(filePath, csv);
  return filePath;
}

function padRight(str: string, len: number): string {
  return str.toString().padEnd(len);
}

function groupBy<T>(arr: T[], key: keyof T): Record<string, T[]> {
  return arr.reduce(
    (acc, item) => {
      const k = String(item[key]);
      (acc[k] = acc[k] || []).push(item);
      return acc;
    },
    {} as Record<string, T[]>
  );
}
