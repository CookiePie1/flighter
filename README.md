# Flighter

A personal, mobile-first flight-schedule search app for Delta non-rev trip planning. It displays published schedules only; it does not provide non-rev seat availability, live flight status, delay updates, or gate information.

## Features

- **Go anywhere:** Delta-operated scheduled departures from an airport
- **Get me there:** nonstop or one-stop Delta itineraries, with Standard and Advanced search modes
- **Airport arrivals:** Delta scheduled arrivals into an airport, optionally limited to a departure airport
- Filter schedules by optional local departure and arrival time before searching
- Search the selected airport-local date by default, with an optional next-day checkbox
- Show each departure date; retain already-departed Go Anywhere flights and mark them **Past SKD**
- Automatically load a second page of results for Go Anywhere and Arrivals when available; load further pages on demand
- Advanced Get Me There search loads up to five OAG Connections pages (up to four extra API calls)
- Display airport names and cities from a bundled airport reference dataset
- Show scheduled block time and, for connections, total elapsed time and layover

Flight Info results request scheduled passenger flights and operating-carrier records only. The app includes Delta-operated flights and the currently allowed Delta Connection operators Endeavor Air, Republic Airways, and SkyWest; other DL-number codeshares are excluded. Regional operator details are shown on the flight tile. Connection schedules are one-stop patterns supplied by OAG Connections; this version does not build itineraries with two or more connections. Times are local to the corresponding airport. Confirm schedules and non-rev availability with Delta.

Departure and arrival time filters are entered in 24-hour local time at the relevant airport. Flight Info accepts date/time ranges, which the app uses to narrow the upstream schedule request and then applies the exact clock filter locally. The Connections API has no departure/arrival clock filter, so those results are filtered locally after the Connections request. **Past SKD** uses OAG's UTC timestamp when available; for Connections records, which only provide local times, it compares against the device's local clock. It does not mean the flight has departed or is delayed, since live status is not included.

Flight rows are keyed by OAG schedule instance, sequence, route, and schedule times rather than flight number alone. OAG can return a same-airport turn wrapper alongside its sector-specific records. The app suppresses the same-airport wrapper and displays the actual sector (for example, MSP to PHX) with that sector's own schedule and block time.

## Airport reference data

Airport names and municipalities are bundled from [OurAirports' public-domain data](https://ourairports.com/data/), using its [airports.csv](https://davidmegginson.github.io/ourairports-data/airports.csv) export. The snapshot in `data/airports.json` was downloaded on **2026-12-29** and includes scheduled-service airports with three-letter IATA codes. OurAirports notes that the data is provided without an accuracy or fitness guarantee. Unknown codes fall back to displaying the code.

## OAG access and limits

The app uses OAG Flight Info v2 and Flight Info Connections v1. OAG's [trial and result limits](https://knowledge.oag.com/docs/how-long-does-the-free-trial-last-and-how-much-data-can-i-return) describe 1,000 Flight Info and Connections requests per 30-day cycle; this app requests up to 10 results per page. Go Anywhere and Arrivals automatically request a second page when available, using up to two API calls for the initial search. Advanced Get Me There search can make up to four additional Connections requests to load more pages; it cannot find itineraries that OAG Connections does not return. Confirm the current limits and access on your OAG Developer Portal subscriptions before relying on them.

Connections is an add-on to Flight Info and may require a Flight Info trial subscription. A subscription key for one product may not authorize the other product.

See OAG's [Flight Info v2 parameters and response schema](https://developers.oag.com/apis/flight-info-v2) and [Connections v1 schema](https://developers.oag.com/apis/flight-info-connections-v1).

## Requirements

- Node.js 22.15+ or 24+
- OAG subscription keys for the APIs you plan to use

## Run locally

1. Install dependencies:

   ```sh
   npm install
   ```

2. Copy `.env.example` to `.env` and add the keys for your subscriptions:

   ```text
   OAG_FLIGHT_INFO_API_KEY=your_flight_info_subscription_key
   OAG_CONNECTIONS_API_KEY=your_connections_subscription_key
   PORT=3001
   ```

   The Flight Info key is required for departures, arrivals, and nonstop searches. The Connections key is required for one-stop searches.

3. Start the frontend and API proxy:

   ```sh
   npm run dev
   ```

4. Open the Vite URL printed in the terminal (normally `http://127.0.0.1:5173`).

API keys are used only by the local server and are not sent to the browser. Search dates are interpreted in the departure or arrival airport's local timezone by OAG. The date picker uses the device's current date as its initial value.

The server uses Node's system certificate store so HTTPS connections also work behind a managed or inspected network.

## Deploy free with GitHub Pages and Cloudflare Workers

GitHub Pages hosts the static interface at `https://CookiePie1.github.io/flighter/`. A Cloudflare Worker handles the OAG API requests, so the OAG keys stay server-side. The Worker accepts API requests only from the GitHub Pages origin and requires a separate app password.

### Deploy the Cloudflare Worker

1. Sign in to Cloudflare and open **Workers & Pages → Create application → GitHub**. Authorize Cloudflare to access the GitHub repository, then select this repository and its default branch. Choose a **Worker** project, not a Pages project.
2. Keep the project root as the root directory and use the default deploy command, `npx wrangler deploy`. Cloudflare reads the Worker name, entry point, and allowed website origin from `wrangler.jsonc`; the Worker name must remain `flighter-api`.
3. Save and deploy. Cloudflare will show a `workers.dev` URL for the Worker.
4. Open the deployed Worker in Cloudflare and go to **Settings → Variables and Secrets**. Add these three values as **secrets** (not plain-text variables):
   - `OAG_FLIGHT_INFO_API_KEY` — your OAG Flight Info key
   - `OAG_CONNECTIONS_API_KEY` — your OAG Connections key
   - `APP_PASSWORD` — a long, unique password you will enter when using the app
5. Save the changes. Keep the OAG keys private; do not add them to GitHub or to the Vite frontend.

### Publish the interface to GitHub Pages

1. In the GitHub repository, open **Settings → Secrets and variables → Actions → Variables** and add a repository variable named `VITE_API_BASE_URL`. Set its value to the Worker origin from the previous step, without a trailing slash (for example, `https://flighter-api.example.workers.dev`). This URL is public; do not use this variable for API keys.
2. Open **Settings → Pages** and set the build and deployment source to **GitHub Actions**.
3. Push the changes to the repository's default branch. Cloudflare deploys the Worker from the connected repository, and the included GitHub Pages workflow builds and publishes the site at `https://CookiePie1.github.io/flighter/`.

Open that URL in iPhone Safari. On the first flight search in a tab, enter the app password you set for the Worker; it is kept in memory for that tab. You can then use **Share → Add to Home Screen**. The app requires an internet connection, but your computer does not need to be running.

## Use from an iPhone on your Wi-Fi

The development Vite server is bound to the computer only. To use Flighter from an iPhone, run the built app through the local server instead:

1. On the computer, build the app and start the server:

   ```sh
   npm run build
   npm start
   ```

   Keep this terminal open while using the app. The server listens on port `3001` by default; if you set `PORT` in `.env`, use that port instead.

2. Find the computer's private IPv4 address. On Windows, run `ipconfig` and note the IPv4 address under the connected Wi-Fi adapter (for example, `192.168.1.25`). Do not use `127.0.0.1`; that address refers to the device making the request.

3. Connect the iPhone to the same trusted Wi-Fi network. In Safari, open `http://<computer-ip>:3001`, replacing `<computer-ip>` with the address from step 2 (for example, `http://192.168.1.25:3001`).

4. If Windows Firewall prompts, allow Node.js on **Private networks only**. If the page does not load, make sure the computer is using a Private network profile and that the Wi-Fi is not a guest network with device isolation.

Optionally, use Safari's **Share → Add to Home Screen** for a home-screen shortcut. This is still a web app served by the computer: keep the computer awake and the server running, and do not expose port `3001` to the public internet.

## Checks

```sh
npm test
npm run build
```
