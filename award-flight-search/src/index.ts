import yargs from "yargs";
import { hideBin } from "yargs/helpers";
import {
  SearchConfig,
  SearchQuery,
  SearchResults,
  Program,
  CabinClass,
} from "./types.js";
import { getDefaultConfig, getRelevantSearches } from "./config.js";
import { BaseSearcher } from "./searchers/base.js";
import { UnitedSearcher } from "./searchers/united.js";
import { AlaskaSearcher } from "./searchers/alaska.js";
import { BritishAirwaysSearcher } from "./searchers/british-airways.js";
import { FlyingBlueSearcher } from "./searchers/flying-blue.js";
import { AeroplanSearcher } from "./searchers/aeroplan.js";
import {
  saveResults,
  saveComparisonReport,
  printResultsSummary,
  exportToCsv,
} from "./utils/results.js";

function createSearcher(
  program: Program,
  headless: boolean
): BaseSearcher {
  const opts = { headless };
  switch (program) {
    case "united":
      return new UnitedSearcher(opts);
    case "alaska":
      return new AlaskaSearcher(opts);
    case "ba":
      return new BritishAirwaysSearcher(opts);
    case "flyingblue":
      return new FlyingBlueSearcher(opts);
    case "aeroplan":
      return new AeroplanSearcher(opts);
  }
}

async function main() {
  const argv = await yargs(hideBin(process.argv))
    .option("program", {
      alias: "p",
      type: "string",
      describe: "Search a specific program only (united, alaska, ba, flyingblue, aeroplan)",
    })
    .option("hub", {
      alias: "h",
      type: "string",
      describe: "Search from a specific hub only (e.g., SEA, DEN, IAH)",
    })
    .option("date", {
      alias: "d",
      type: "string",
      describe: "Search a specific date (YYYY-MM-DD)",
    })
    .option("date-start", {
      type: "string",
      describe: "Start of date range (YYYY-MM-DD). Default: 2026-05-01",
    })
    .option("date-end", {
      type: "string",
      describe: "End of date range (YYYY-MM-DD). Default: 2026-05-31",
    })
    .option("cabin", {
      alias: "c",
      type: "string",
      describe: "Cabin class: economy, premium_economy, business, first",
    })
    .option("destination", {
      alias: "t",
      type: "string",
      describe: "Destination airport code. Default: FCO",
    })
    .option("headless", {
      type: "boolean",
      default: false,
      describe: "Run browser in headless mode (may trigger bot detection)",
    })
    .option("delay", {
      type: "number",
      default: 3000,
      describe: "Delay between searches in ms",
    })
    .option("csv", {
      type: "boolean",
      default: false,
      describe: "Export results to CSV",
    })
    .help()
    .parse();

  // Build config from defaults + CLI overrides
  const config = getDefaultConfig({
    destination: (argv.destination as string) || "FCO",
    headless: argv.headless as boolean,
    delayBetweenSearches: argv.delay as number,
  });

  // Filter by specific program
  if (argv.program) {
    config.programs = [argv.program as Program];
  }

  // Filter by specific hub
  if (argv.hub) {
    const hubCode = (argv.hub as string).toUpperCase();
    config.hubs = config.hubs.filter((h) => h.code === hubCode);
    if (config.hubs.length === 0) {
      console.error(`Hub ${hubCode} not found. Available: SEA, IAH, DEN, ORD, JFK, EWR`);
      process.exit(1);
    }
  }

  // Handle dates
  if (argv.date) {
    config.dates = [argv.date as string];
  } else if (argv["date-start"] || argv["date-end"]) {
    const { generateDates } = await import("./config.js");
    const start = (argv["date-start"] as string) || "2026-05-01";
    const end = (argv["date-end"] as string) || "2026-05-31";
    // Sample every 3 days to avoid excessive searches
    const allDates = generateDates(start, end);
    config.dates = allDates.filter((_, i) => i % 3 === 0);
  }

  // Filter by cabin
  if (argv.cabin) {
    config.cabins = [argv.cabin as CabinClass];
  }

  // Calculate total searches
  const relevantSearches = getRelevantSearches(config);
  const totalSearches =
    relevantSearches.length * config.dates.length * config.cabins.length;

  console.log("\n" + "=".repeat(70));
  console.log("AWARD FLIGHT SEARCH");
  console.log("=".repeat(70));
  console.log(`Destination:  ${config.destination}`);
  console.log(`Hubs:         ${config.hubs.map((h) => h.code).join(", ")}`);
  console.log(`Programs:     ${config.programs.join(", ")}`);
  console.log(`Dates:        ${config.dates.length} dates (${config.dates[0]} to ${config.dates[config.dates.length - 1]})`);
  console.log(`Cabins:       ${config.cabins.join(", ")}`);
  console.log(`Total:        ${totalSearches} searches`);
  console.log("=".repeat(70));

  if (totalSearches === 0) {
    console.log("No relevant hub/program combinations found.");
    process.exit(0);
  }

  // Build search queries
  const queries: Array<{ program: Program; query: SearchQuery }> = [];
  for (const { hub, program } of relevantSearches) {
    for (const date of config.dates) {
      for (const cabin of config.cabins) {
        queries.push({
          program,
          query: {
            origin: hub.code,
            destination: config.destination,
            date,
            cabin,
            passengers: config.passengers,
          },
        });
      }
    }
  }

  // Group queries by program so we reuse browser contexts
  const queryByProgram = new Map<Program, SearchQuery[]>();
  for (const { program, query } of queries) {
    const existing = queryByProgram.get(program) || [];
    existing.push(query);
    queryByProgram.set(program, existing);
  }

  // Execute searches program by program
  const allResults: SearchResults[] = [];
  const searchers: BaseSearcher[] = [];

  for (const [program, programQueries] of queryByProgram) {
    console.log(
      `\n--- ${program.toUpperCase()} (${programQueries.length} searches) ---`
    );

    const searcher = createSearcher(program, config.headless);
    searchers.push(searcher);

    const results = await searcher.searchMultiple(
      programQueries,
      config.delayBetweenSearches
    );

    for (const result of results) {
      allResults.push(result);
      // Save each result individually
      const filePath = await saveResults(result);
      if (result.results.length > 0) {
        console.log(`  Saved: ${filePath}`);
      }
    }
  }

  // Close all browsers
  for (const searcher of searchers) {
    await searcher.close();
  }

  // Print summary
  printResultsSummary(allResults);

  // Save comparison report
  const reportPath = await saveComparisonReport(allResults);
  console.log(`\nComparison report saved: ${reportPath}`);

  // Export CSV if requested
  if (argv.csv) {
    const csvPath = await exportToCsv(allResults);
    console.log(`CSV exported: ${csvPath}`);
  }

  console.log("\nDone!");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
