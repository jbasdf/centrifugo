# Award Flight Search

Automated tools for finding the best award flight pricing across airline loyalty programs. Built for finding SLC → Rome (FCO) flights via connecting hubs using Amex and Alaska Air points.

## Two Tools

### 1. Playwright Scripts (automated search)

Headless browser automation that searches award availability across multiple loyalty programs. Uses persistent browser profiles so you only log in once.

```bash
cd award-flight-search
npm install
npx playwright install chromium

# Search all programs and hubs for May 2026
npm run search

# Search a specific program
npm run search -- --program united --hub DEN --date 2026-05-15

# Search only business class
npm run search -- --cabin business

# Search with specific date range
npm run search -- --date-start 2026-05-10 --date-end 2026-05-20

# Export to CSV
npm run search -- --csv
```

**Programs supported:**
| Program | Currency | Amex Transfer | Alliance | Best Hubs |
|---------|----------|---------------|----------|-----------|
| United MileagePlus | Miles | Via Aeroplan | Star Alliance | DEN, ORD, IAH, EWR |
| Alaska Mileage Plan | Miles | Direct (Alaska points) | Oneworld partner | SEA |
| British Airways Avios | Avios | 1:1 | Oneworld | SEA, ORD, JFK |
| Flying Blue (AF/KLM) | Miles | 1:1 | SkyTeam | DEN, JFK, ORD |
| Aeroplan (Air Canada) | Points | 1:1 | Star Alliance | DEN, ORD, IAH, EWR, JFK |

**How it works:**
1. Launches a real Chromium browser (non-headless by default to handle CAPTCHAs)
2. Uses persistent profiles so you only log in to each airline site once
3. Navigates to award search pages and fills in search parameters
4. Parses flight results from the DOM
5. Saves results as JSON and prints a comparison table

**First run:** The browser will open and you'll need to log in to each airline's loyalty program. After that, sessions are saved in `.browser-profiles/`.

### 2. Chrome Extension (manual + assisted)

A Chrome extension that helps you collect and compare award pricing while browsing airline sites manually. More reliable than full automation since you handle login/CAPTCHAs yourself.

**Install:**
1. Open Chrome → `chrome://extensions`
2. Enable "Developer mode"
3. Click "Load unpacked" → select the `chrome-extension/` folder

**Usage:**
1. **Search tab**: Configure your trip (destination, date, hubs) and click "Open Search Tabs" to open all relevant airline search pages
2. **Collect tab**: On each airline's results page, click "Collect from Current Tab" to parse and save the flights
3. **Results tab**: View all collected flights sorted by miles cost, export to JSON/CSV

## Hub Strategy (SLC → FCO)

Since there are no nonstop flights from SLC to Rome, we search via connecting hubs:

- **SEA** (Seattle): Alaska's new SEA-FCO direct (May 2026). Book with Alaska miles or BA Avios.
- **IAH** (Houston): ITA Airways IAH-FCO direct (May 2026). Book via Aeroplan or United.
- **DEN** (Denver): Short hop from SLC. Lufthansa to FRA/MUC, then to FCO. Check Flying Blue Promo Rewards.
- **ORD** (Chicago): High volume hub. Many transatlantic options via all alliances.
- **JFK/EWR** (New York): Most nonstop options to FCO but longer positioning flight.

## Points Strategy

**Amex Membership Rewards** transfer 1:1 to:
- British Airways Avios (Oneworld awards)
- Flying Blue Miles (SkyTeam, check for Promo Rewards)
- Aeroplan Points (Star Alliance, fixed partner charts)

**Alaska Mileage Plan:**
- Direct use on Alaska SEA-FCO
- Partner awards on Oneworld carriers
