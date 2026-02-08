/** Supported loyalty programs */
export type Program = "united" | "alaska" | "ba" | "flyingblue" | "aeroplan";

/** Cabin class */
export type CabinClass = "economy" | "premium_economy" | "business" | "first";

/** A single search query */
export interface SearchQuery {
  origin: string;       // IATA code e.g. "DEN"
  destination: string;  // IATA code e.g. "FCO"
  date: string;         // YYYY-MM-DD
  cabin: CabinClass;
  passengers: number;
}

/** A single award flight result */
export interface AwardResult {
  program: Program;
  origin: string;
  destination: string;
  date: string;
  cabin: CabinClass;
  airline: string;
  flightNumber: string;
  departure: string;     // HH:MM local
  arrival: string;       // HH:MM local
  duration: string;      // e.g. "11h 30m"
  stops: number;
  miles: number;
  cashFee: number;       // USD
  currency: string;      // miles/points currency name
  mixedCabin: boolean;
  seatsAvailable: number | null;
  bookingClass: string | null;
  raw?: Record<string, unknown>;
}

/** Aggregated search results */
export interface SearchResults {
  program: Program;
  query: SearchQuery;
  results: AwardResult[];
  searchedAt: string;    // ISO timestamp
  error?: string;
}

/** Search configuration */
export interface SearchConfig {
  /** Hub cities to search from (positioning flights from SLC) */
  hubs: HubConfig[];
  /** Final destination */
  destination: string;
  /** Date range to search */
  dates: string[];
  /** Cabin classes to search */
  cabins: CabinClass[];
  /** Number of passengers */
  passengers: number;
  /** Which programs to search */
  programs: Program[];
  /** Delay between searches in ms (be respectful) */
  delayBetweenSearches: number;
  /** Whether to run browser in headless mode */
  headless: boolean;
}

export interface HubConfig {
  /** IATA code */
  code: string;
  /** Display name */
  name: string;
  /** Why this hub is useful */
  notes: string;
  /** Which programs are most relevant from this hub */
  bestPrograms: Program[];
}

/** Amex transfer partner info */
export interface TransferPartner {
  program: Program;
  name: string;
  currency: string;
  transferRatio: number; // e.g. 1.0 means 1:1
  alliance: string;
  website: string;
}

export const AMEX_TRANSFER_PARTNERS: TransferPartner[] = [
  {
    program: "ba",
    name: "British Airways Executive Club",
    currency: "Avios",
    transferRatio: 1.0,
    alliance: "Oneworld",
    website: "https://www.britishairways.com",
  },
  {
    program: "flyingblue",
    name: "Air France/KLM Flying Blue",
    currency: "Miles",
    transferRatio: 1.0,
    alliance: "SkyTeam",
    website: "https://www.airfrance.us",
  },
  {
    program: "aeroplan",
    name: "Air Canada Aeroplan",
    currency: "Points",
    transferRatio: 1.0,
    alliance: "Star Alliance",
    website: "https://www.aircanada.com",
  },
];

export const ALASKA_PARTNER = {
  program: "alaska" as Program,
  name: "Alaska Airlines Mileage Plan",
  currency: "Miles",
  alliance: "Oneworld (partner)",
  website: "https://www.alaskaair.com",
};
