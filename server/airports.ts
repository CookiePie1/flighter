import airportRecords from "../data/airports.json" with { type: "json" };
import type { ScheduledFlight, ScheduledLeg } from "./types";

interface AirportRecord {
  code: string;
  name: string;
  city: string;
  country: string;
}

const airportsByCode = new Map<string, AirportRecord>(
  airportRecords.map((airport) => [airport.code, airport]),
);

export function enrichAirportInformation(flights: ScheduledFlight[]): ScheduledFlight[] {
  return flights.map((flight) => {
    const origin = getAirport(flight.originCode);
    const destination = getAirport(flight.destinationCode);
    return {
      ...flight,
      originName: origin.name,
      originCity: origin.city,
      destinationName: destination.name,
      destinationCity: destination.city,
      legs: flight.legs.map(enrichLeg),
    };
  });
}

function enrichLeg(leg: ScheduledLeg): ScheduledLeg {
  const origin = getAirport(leg.originCode);
  const destination = getAirport(leg.destinationCode);
  return {
    ...leg,
    originName: origin.name,
    originCity: origin.city,
    destinationName: destination.name,
    destinationCity: destination.city,
  };
}

function getAirport(code: string): AirportRecord {
  return airportsByCode.get(code) ?? {
    code,
    name: code,
    city: "",
    country: "",
  };
}
