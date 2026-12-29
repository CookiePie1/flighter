# Flighter

A personal, responsive flight-schedule search app for non-rev trip planning. It displays published schedules only; it does not provide non-rev seat availability, live status, delay updates, or gate information.

## Current features

- **Go anywhere:** scheduled departures from an airport
- **Get me there:** nonstop scheduled flights between two airports
- **Airport arrivals:** scheduled arrivals into an airport
- Filter results by airline and scheduled local departure/arrival time

The first version uses AeroDataBox airport flight information. Flight times are displayed in each airport's local time. Schedule coverage and completeness vary by airport and date.

## Requirements

- Node.js 20.19+ or 22.12+
- An AeroDataBox API key

The AeroDataBox Basic/free plan currently lists 400 API units/month and a one-request-per-second limit. Airport schedule requests use a metered endpoint tier; API units are not the same as request count. Review the current [AeroDataBox pricing](https://aerodatabox.com/pricing) and [coverage limitations](https://aerodatabox.com/faq) before relying on a particular search pattern.

## Run locally

1. Install dependencies:

   ```sh
   npm install
   ```

2. Copy `.env.example` to `.env` and set your AeroDataBox API key:

   ```text
   AERODATABOX_API_KEY=your_api_key
   PORT=3001
   ```

3. Start the frontend and API proxy:

   ```sh
   npm run dev
   ```

4. Open the Vite URL printed in the terminal (normally `http://127.0.0.1:5173`).

The API key is used only by the local server and is not sent to the browser. Searches require a 3-letter IATA airport code and a travel date local to that airport.

## Checks

```sh
npm test
npm run build
```

## Next steps

- Add connection search with layover-time and connection-count controls
- Add airport autocomplete without burning schedule-query units unnecessarily
- Improve schedule coverage validation against the airports you commonly use
