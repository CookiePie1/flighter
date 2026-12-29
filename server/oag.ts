import {
  normalizeConnectionsPage,
  normalizeFlightInfoPage,
  OagApiError,
} from "./types";
import type {
  FlightPage,
  FlightSearch,
  ItineraryPage,
  ItinerarySearch,
  ScheduledFlight,
} from "./types";

const API_ORIGIN = "https://api.oag.com";
const PAGE_SIZE = 10;

export function buildFlightInfoUrl(search: FlightSearch): URL {
  const url = new URL("/flight-instances", API_ORIGIN);
  url.searchParams.set("version", "v2");
  const nextDayOffset = Number(search.includeNextDay);
  const departureRange = search.departAfter || search.departBefore
    ? dateTimeRange(
      search.date,
      search.departAfter,
      search.departBefore,
      search.direction === "Arrival" ? -1 : 0,
      nextDayOffset,
      search.includeNextDay,
    )
    : dateRange(search.date, search.includeNextDay);
  const arrivalRange = search.arriveAfter || search.arriveBefore
    ? dateTimeRange(
      search.date,
      search.arriveAfter,
      search.arriveBefore,
      0,
      search.direction === "Departure" ? nextDayOffset + 1 : nextDayOffset,
      search.includeNextDay,
    )
    : dateRange(search.date, search.includeNextDay);
  url.searchParams.set(
    search.direction === "Departure" ? "DepartureDateTime" : "ArrivalDateTime",
    search.direction === "Departure" ? departureRange : arrivalRange,
  );
  if (search.direction === "Departure" && (search.arriveAfter || search.arriveBefore)) {
    url.searchParams.set("ArrivalDateTime", arrivalRange);
  } else if (search.direction === "Arrival" && (search.departAfter || search.departBefore)) {
    url.searchParams.set("DepartureDateTime", departureRange);
  }
  url.searchParams.set(
    search.direction === "Departure" ? "DepartureAirport" : "ArrivalAirport",
    search.airport,
  );
  if (search.destination) {
    url.searchParams.set("ArrivalAirport", search.destination);
  }
  if (search.departingAirport) {
    url.searchParams.set("DepartureAirport", search.departingAirport);
  }
  url.searchParams.set("CarrierCode", "DL");
  url.searchParams.set("CodeType", "IATA");
  url.searchParams.set("Codeshare", "Operating");
  url.searchParams.set("FlightType", "Scheduled");
  url.searchParams.set("ServiceType", "Passenger");
  url.searchParams.set("Limit", String(PAGE_SIZE));
  if (search.after) {
    url.searchParams.set("After", search.after);
  }
  return url;
}

export function buildConnectionsUrl(search: ItinerarySearch): URL {
  const url = new URL("/flight-connections", API_ORIGIN);
  url.searchParams.set("version", "v1");
  url.searchParams.set("DepartureDate", dateRange(search.date, search.includeNextDay));
  url.searchParams.set("DepartureAirport", search.origin);
  url.searchParams.set("ArrivalAirport", search.destination);
  url.searchParams.set("Leg1CarrierCode", "DL");
  url.searchParams.set("Leg2CarrierCode", "DL");
  url.searchParams.set("ConnectionType", "o");
  url.searchParams.set("InterAirport", "false");
  url.searchParams.set("Service", "p");
  url.searchParams.set("Limit", String(PAGE_SIZE));
  if (search.afterConnections) {
    url.searchParams.set("Cursor", search.afterConnections);
  }
  return url;
}

export async function searchAirportFlights(
  search: FlightSearch,
  apiKey: string | undefined,
): Promise<FlightPage> {
  const key = requireKey(apiKey, "OAG_FLIGHT_INFO_API_KEY", "OAG Flight Info");
  const payload = await requestOag(buildFlightInfoUrl(search), key, "Flight Info");
  return normalizeFlightInfoPage(payload, search);
}

export async function searchItineraries(
  search: ItinerarySearch,
  flightInfoApiKey: string | undefined,
  connectionsApiKey: string | undefined,
): Promise<ItineraryPage> {
  const includeFlights = search.connections !== "1"
    && (!search.pagination || search.afterFlight !== null);
  const includeConnections = search.connections !== "0"
    && (!search.pagination || search.afterConnections !== null);
  const flightInfoKey = includeFlights
    ? requireKey(flightInfoApiKey, "OAG_FLIGHT_INFO_API_KEY", "OAG Flight Info")
    : null;
  const connectionsKey = includeConnections
    ? requireKey(connectionsApiKey, "OAG_CONNECTIONS_API_KEY", "OAG Connections")
    : null;

  const [directPage, connectionsPage] = await Promise.all([
    includeFlights && flightInfoKey
      ? searchAirportFlights({
        airport: search.origin,
        date: search.date,
        includeNextDay: search.includeNextDay,
        direction: "Departure",
        destination: search.destination,
        departingAirport: null,
        departAfter: search.departAfter,
        departBefore: search.departBefore,
        arriveAfter: search.arriveAfter,
        arriveBefore: search.arriveBefore,
        after: search.afterFlight,
      }, flightInfoKey)
      : Promise.resolve<FlightPage>({ flights: [], nextCursor: null }),
    includeConnections && connectionsKey
      ? requestOag(buildConnectionsUrl(search), connectionsKey, "Connections")
        .then((payload) => normalizeConnectionsPage(payload, search))
      : Promise.resolve<FlightPage>({ flights: [], nextCursor: null }),
  ]);

  const nonstopFlights = directPage.flights.filter((flight) => flight.stops === 0);
  const flights = uniqueFlights([...nonstopFlights, ...connectionsPage.flights])
    .sort(compareItineraries);
  return {
    flights,
    nextFlightCursor: directPage.nextCursor,
    nextConnectionsCursor: connectionsPage.nextCursor,
  };
}

async function requestOag(url: URL, apiKey: string, product: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "Subscription-Key": apiKey },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new OagApiError(`OAG ${product} did not respond in time. Try again shortly.`, 504);
    }
    const cause = error instanceof Error && error.cause instanceof Error
      ? error.cause
      : null;
    const code = cause && "code" in cause && typeof cause.code === "string"
      ? cause.code
      : null;
    const detail = code
      ? `Network error: ${code}.`
      : error instanceof Error
        ? error.message
        : "Unknown network error.";
    console.error(`OAG ${product} request failed: ${detail}`);
    throw new OagApiError(`Could not connect to OAG ${product}. ${detail}`, 502);
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new OagApiError(`OAG ${product} rejected its subscription key. Check your .env configuration.`, 502);
    }
    if (response.status === 429) {
      throw new OagApiError(`OAG ${product} rate or usage limit reached. Try again later.`, 429);
    }
    throw new OagApiError(
      `OAG ${product} returned an error (HTTP ${response.status}). Verify API access and the search date.`,
      502,
    );
  }

  try {
    return await response.json() as unknown;
  } catch {
    throw new OagApiError(`OAG ${product} returned invalid JSON.`, 502);
  }
}

function requireKey(
  apiKey: string | undefined,
  environmentVariable: string,
  product: string,
): string {
  const key = apiKey?.trim();
  if (!key) {
    throw new OagApiError(
      `${product} is not configured. Add ${environmentVariable} to your .env file.`,
      503,
    );
  }
  return key;
}

function dateRange(date: string, includeNextDay: boolean): string {
  return `${date}/${addDays(date, Number(includeNextDay))}`;
}

function dateTimeRange(
  date: string,
  after: string | null,
  before: string | null,
  startOffset: number,
  endOffset: number,
  includeNextDay: boolean,
): string {
  const wrapsMidnight = Boolean(after && before && after > before);
  const startDate = addDays(date, startOffset);
  if (wrapsMidnight && !includeNextDay) {
    const endDate = addDays(date, endOffset);
    return `${startDate}T00:00:00/${endDate}T23:59:59`;
  }
  const endDate = addDays(date, endOffset + Number(wrapsMidnight));
  return `${startDate}T${after ?? "00:00"}:00/${endDate}T${before ?? "23:59"}:59`;
}

function addDays(date: string, numberOfDays: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + numberOfDays);
  return value.toISOString().slice(0, 10);
}

function uniqueFlights(flights: ScheduledFlight[]): ScheduledFlight[] {
  const seen = new Set<string>();
  return flights.filter((flight) => {
    if (seen.has(flight.id)) {
      return false;
    }
    seen.add(flight.id);
    return true;
  });
}

function compareItineraries(left: ScheduledFlight, right: ScheduledFlight): number {
  return left.legs.length - right.legs.length
    || (left.departureLocal ?? "").localeCompare(right.departureLocal ?? "")
    || left.id.localeCompare(right.id);
}
