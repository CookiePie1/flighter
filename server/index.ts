import "dotenv/config";
import express from "express";
import { searchAirportFlights } from "./aerodatabox";
import { AeroDataBoxError, parseFlightSearch, SearchValidationError } from "./types";

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.get("/api/airport-flights", async (request, response, next) => {
  try {
    const search = parseFlightSearch(request.query);
    const flights = await searchAirportFlights(search, process.env.AERODATABOX_API_KEY);
    response.json({ flights });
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
  if (error instanceof AeroDataBoxError) {
    response.status(error.status).json({ error: error.message });
    return;
  }

  console.error("Unexpected request error:", error);
  response.status(500).json({ error: "Unexpected server error. Check the server log for details." });
});

app.listen(port, () => {
  console.log(`Flighter API listening on http://127.0.0.1:${port}`);
});
