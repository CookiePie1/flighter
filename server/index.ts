import "dotenv/config";
import express from "express";
import { enrichAirportInformation } from "./airports";
import { searchAirportFlights, searchItineraries } from "./oag";
import {
  OagApiError,
  parseFlightSearch,
  parseItinerarySearch,
  SearchValidationError,
} from "./types";

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.get("/api/airport-flights", async (request, response, next) => {
  try {
    const search = parseFlightSearch(request.query);
    const page = await searchAirportFlights(search, process.env.OAG_FLIGHT_INFO_API_KEY);
    response.json({
      ...page,
      flights: enrichAirportInformation(page.flights),
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/itineraries", async (request, response, next) => {
  try {
    const search = parseItinerarySearch(request.query);
    const page = await searchItineraries(
      search,
      process.env.OAG_FLIGHT_INFO_API_KEY,
      process.env.OAG_CONNECTIONS_API_KEY,
    );
    response.json({
      ...page,
      flights: enrichAirportInformation(page.flights),
    });
  } catch (error) {
    next(error);
  }
});

app.use(express.static("dist"));

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if (error instanceof SearchValidationError) {
    response.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof OagApiError) {
    response.status(error.status).json({ error: error.message });
    return;
  }

  console.error("Unexpected request error:", error);
  response.status(500).json({ error: "Unexpected server error. Check the server log for details." });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`Flighter API listening on port ${port}`);
});
