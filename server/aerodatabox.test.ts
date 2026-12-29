import assert from "node:assert/strict";
import test from "node:test";
import { normalizeFlights, parseFlightSearch, SearchValidationError } from "./types";

test("parses and normalizes a valid airport schedule search", () => {
  assert.deepEqual(
    parseFlightSearch({ airport: " dfw ", date: "2026-12-29", direction: "Departure" }),
    { airport: "DFW", date: "2026-12-29", direction: "Departure" },
  );
});

test("rejects malformed airport codes and impossible calendar dates", () => {
  assert.throws(
    () => parseFlightSearch({ airport: "DF", date: "2026-02-29", direction: "Arrival" }),
    SearchValidationError,
  );
});

test("normalizes schedule rows without exposing live status or gate details", () => {
  const flights = normalizeFlights(
    {
      departures: [{
        number: "AB123",
        status: "Active",
        airline: { name: "Example Air", iata: "AB" },
        departure: {
          airport: { iata: "DFW", name: "Dallas Fort Worth" },
          scheduledTime: { local: "2026-12-29T08:30-06:00", utc: "2026-12-29T14:30Z" },
          gate: "A1",
        },
        arrival: {
          airport: { iata: "LAX", name: "Los Angeles" },
          scheduledTime: { local: "2026-12-29T10:00-08:00", utc: "2026-12-29T18:00Z" },
        },
      }],
    },
    { airport: "DFW", date: "2026-12-29", direction: "Departure" },
  );

  assert.deepEqual(flights, [{
    number: "AB123",
    airline: "Example Air",
    airlineCode: "AB",
    originCode: "DFW",
    originName: "Dallas Fort Worth",
    destinationCode: "LAX",
    destinationName: "Los Angeles",
    departureLocal: "2026-12-29T08:30-06:00",
    arrivalLocal: "2026-12-29T10:00-08:00",
  }]);
});
