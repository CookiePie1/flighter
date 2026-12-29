export type FlightDirection = "Departure" | "Arrival";

export interface FlightSearch {
  airport: string;
  date: string;
  direction: FlightDirection;
}

export interface ScheduledFlight {
  number: string;
  airline: string;
  airlineCode: string | null;
  originCode: string;
  originName: string;
  destinationCode: string;
  destinationName: string;
  departureLocal: string | null;
  arrivalLocal: string | null;
}

export class SearchValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SearchValidationError";
  }
}

export class AeroDataBoxError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "AeroDataBoxError";
  }
}

export function parseFlightSearch(query: Record<string, unknown>): FlightSearch {
  const airport = typeof query.airport === "string" ? query.airport.trim().toUpperCase() : "";
  const date = typeof query.date === "string" ? query.date : "";
  const direction = query.direction;

  if (!/^[A-Z]{3}$/.test(airport)) {
    throw new SearchValidationError("Enter a 3-letter IATA airport code.");
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isRealDate(date)) {
    throw new SearchValidationError("Choose a valid travel date.");
  }

  if (direction !== "Departure" && direction !== "Arrival") {
    throw new SearchValidationError("Choose departures or arrivals.");
  }

  return { airport, date, direction };
}

function isRealDate(date: string): boolean {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function readMovement(value: unknown): {
  airportCode: string | null;
  airportName: string | null;
  scheduledLocal: string | null;
} {
  const movement = asRecord(value);
  const airport = asRecord(movement?.airport);
  const scheduledTime = asRecord(movement?.scheduledTime);

  return {
    airportCode: stringValue(airport?.iata) ?? stringValue(airport?.icao),
    airportName: stringValue(airport?.shortName) ?? stringValue(airport?.name),
    scheduledLocal: stringValue(scheduledTime?.local),
  };
}

export function normalizeFlights(
  payload: unknown,
  search: FlightSearch,
): ScheduledFlight[] {
  const response = asRecord(payload);
  const rows = response?.[search.direction === "Departure" ? "departures" : "arrivals"];

  if (!Array.isArray(rows)) {
    throw new AeroDataBoxError("AeroDataBox returned an unexpected schedule response.", 502);
  }

  return rows.flatMap((row): ScheduledFlight[] => {
    const flight = asRecord(row);
    const number = stringValue(flight?.number);
    if (!flight || !number) {
      return [];
    }

    const departure = readMovement(flight.departure);
    const arrival = readMovement(flight.arrival);
    const airline = asRecord(flight.airline);

    return [{
      number,
      airline: stringValue(airline?.name) ?? "Unknown airline",
      airlineCode: stringValue(airline?.iata),
      originCode: departure.airportCode ?? (search.direction === "Departure" ? search.airport : "—"),
      originName: departure.airportName ?? (search.direction === "Departure" ? search.airport : "Unknown airport"),
      destinationCode: arrival.airportCode ?? (search.direction === "Arrival" ? search.airport : "—"),
      destinationName: arrival.airportName ?? (search.direction === "Arrival" ? search.airport : "Unknown airport"),
      departureLocal: departure.scheduledLocal,
      arrivalLocal: arrival.scheduledLocal,
    }];
  });
}
