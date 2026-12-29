import { AeroDataBoxError } from "./types";
import type { FlightSearch, ScheduledFlight } from "./types";
import { normalizeFlights } from "./types";

const API_BASE_URL = "https://api.aerodatabox.com";

export async function searchAirportFlights(
  search: FlightSearch,
  apiKey: string | undefined,
): Promise<ScheduledFlight[]> {
  if (!apiKey?.trim()) {
    throw new AeroDataBoxError(
      "AeroDataBox is not configured. Add AERODATABOX_API_KEY to your .env file.",
      503,
    );
  }

  const start = `${search.date}T00:00`;
  const end = `${search.date}T23:59`;
  const path = [
    "flights",
    "airports",
    "iata",
    search.airport,
    start,
    end,
  ].map(encodeURIComponent).join("/");
  const url = new URL(path, `${API_BASE_URL}/`);
  url.searchParams.set("direction", search.direction);
  url.searchParams.set("withLeg", "true");
  url.searchParams.set("withCancelled", "false");
  url.searchParams.set("withCodeshared", "false");
  url.searchParams.set("withCargo", "false");
  url.searchParams.set("withPrivate", "false");

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "X-Api-Key": apiKey },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new AeroDataBoxError("AeroDataBox did not respond in time. Try again shortly.", 504);
    }
    throw new AeroDataBoxError("Could not connect to AeroDataBox. Check your connection and try again.", 502);
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new AeroDataBoxError("AeroDataBox rejected the API key. Check your .env configuration.", 502);
    }
    if (response.status === 429) {
      throw new AeroDataBoxError("AeroDataBox rate or usage limit reached. Try again later.", 429);
    }
    throw new AeroDataBoxError(
      `AeroDataBox returned an error (HTTP ${response.status}). Verify your API tier and search date.`,
      502,
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AeroDataBoxError("AeroDataBox returned invalid JSON.", 502);
  }

  return normalizeFlights(payload, search);
}
