import assert from "node:assert/strict";
import test from "node:test";
import {
  buildConnectionsUrl,
  buildFlightInfoUrl,
  searchItineraries,
  searchAirportFlights,
} from "./oag";
import { enrichAirportInformation } from "./airports";
import {
  normalizeConnectionsPage,
  normalizeFlightInfoPage,
  OagApiError,
  parseFlightSearch,
  parseItinerarySearch,
  SearchValidationError,
} from "./types";

test("parses airport and itinerary searches", () => {
  assert.deepEqual(
    parseFlightSearch({ airport: " dfw ", date: "2026-12-29", direction: "Departure" }),
    {
      airport: "DFW",
      date: "2026-12-29",
      includeNextDay: false,
      direction: "Departure",
      destination: null,
      departingAirport: null,
      departAfter: null,
      departBefore: null,
      arriveAfter: null,
      arriveBefore: null,
      after: null,
    },
  );
  assert.deepEqual(
    parseItinerarySearch({
      origin: "dfw",
      destination: "lax",
      date: "2026-12-29",
      includeNextDay: "true",
      connections: "1",
      pagination: "true",
      afterConnections: "next-page",
    }),
    {
      origin: "DFW",
      destination: "LAX",
      date: "2026-12-29",
      includeNextDay: true,
      connections: "1",
      departAfter: null,
      departBefore: null,
      arriveAfter: null,
      arriveBefore: null,
      afterFlight: null,
      afterConnections: "next-page",
      pagination: true,
    },
  );
  assert.equal(parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Arrival",
  }).includeNextDay, false);
  assert.equal(parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Arrival",
    departureAirport: "phx",
  }).departingAirport, "PHX");
});

test("rejects malformed airports, impossible dates, and unsupported connection counts", () => {
  assert.throws(
    () => parseFlightSearch({ airport: "DF", date: "2026-02-29", direction: "Arrival" }),
    SearchValidationError,
  );
  assert.throws(
    () => parseItinerarySearch({
      origin: "DFW",
      destination: "LAX",
      date: "2026-12-29",
      connections: "2",
    }),
    SearchValidationError,
  );
  assert.throws(
    () => parseFlightSearch({
      airport: "DFW",
      date: "2026-12-29",
      direction: "Departure",
      departAfter: "25:00",
    }),
    SearchValidationError,
  );
});

test("builds Flight Info requests with local-time search bounds", () => {
  const search = parseFlightSearch({
    airport: "DFW",
    destination: "LAX",
    date: "2026-12-29",
    direction: "Departure",
    includeNextDay: "true",
    departAfter: "07:15",
    departBefore: "10:00",
    arriveAfter: "10:00",
  });
  const url = buildFlightInfoUrl(search);

  assert.equal(url.origin, "https://api.oag.com");
  assert.equal(url.pathname, "/flight-instances");
  assert.equal(url.searchParams.get("version"), "v2");
  assert.equal(
    url.searchParams.get("DepartureDateTime"),
    "2026-12-29T07:15:00/2026-12-30T10:00:59",
  );
  assert.equal(
    url.searchParams.get("ArrivalDateTime"),
    "2026-12-29T10:00:00/2026-12-31T23:59:59",
  );
  assert.equal(url.searchParams.get("DepartureAirport"), "DFW");
  assert.equal(url.searchParams.get("ArrivalAirport"), "LAX");
  assert.equal(url.searchParams.get("CarrierCode"), "DL");
  assert.equal(url.searchParams.get("Codeshare"), "Operating");
  assert.equal(url.searchParams.get("FlightType"), "Scheduled");
  assert.equal(url.searchParams.get("ServiceType"), "Passenger");
  assert.equal(url.searchParams.get("Limit"), "10");
  assert.equal(url.searchParams.has("Content"), false);
});

test("adds the optional arrival origin to Flight Info requests", () => {
  const search = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Arrival",
    departureAirport: "PHX",
  });

  const url = buildFlightInfoUrl(search);

  assert.equal(url.searchParams.get("ArrivalAirport"), "DFW");
  assert.equal(url.searchParams.get("DepartureAirport"), "PHX");
});

test("limits the default schedule search to the selected date and can include tomorrow", () => {
  const dayOnlyFlightSearch = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Departure",
  });
  const nextDayFlightSearch = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Departure",
    includeNextDay: "true",
  });
  const dayOnlyArrivalSearch = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Arrival",
  });
  const dayOnlyItinerarySearch = parseItinerarySearch({
    origin: "DFW",
    destination: "LAX",
    date: "2026-12-29",
  });

  assert.equal(buildFlightInfoUrl(dayOnlyFlightSearch).searchParams.get("DepartureDateTime"), "2026-12-29/2026-12-29");
  assert.equal(buildFlightInfoUrl(nextDayFlightSearch).searchParams.get("DepartureDateTime"), "2026-12-29/2026-12-30");
  assert.equal(buildFlightInfoUrl(dayOnlyArrivalSearch).searchParams.get("ArrivalDateTime"), "2026-12-29/2026-12-29");
  assert.equal(buildConnectionsUrl(dayOnlyItinerarySearch).searchParams.get("DepartureDate"), "2026-12-29/2026-12-29");
});

test("keeps arrival results limited to the requested departure airport", () => {
  const search = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Arrival",
    departureAirport: "PHX",
  });
  const page = normalizeFlightInfoPage({
    data: ["PHX", "ATL"].map((originCode) => ({
      scheduleInstanceKey: `arrival-${originCode}`,
      carrier: { iata: "DL" },
      flightNumber: 123,
      departure: {
        airport: { iata: originCode },
        date: { local: "2026-12-29" },
        time: { local: "10:00" },
      },
      arrival: {
        airport: { iata: "DFW" },
        date: { local: "2026-12-29" },
        time: { local: "12:00" },
      },
      codeshare: { operatingAirlineDisclosure: { code: "DL" } },
    })),
  }, search);

  assert.deepEqual(page.flights.map((flight) => flight.originCode), ["PHX"]);
});

test("normalizes Flight Info schedule fields without exposing status or gate data", () => {
  const search = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Departure",
  });
  const page = normalizeFlightInfoPage({
    data: [
      {
        scheduleInstanceKey: "flight-1234-dfw-lax",
        carrier: { iata: "DL" },
        flightNumber: 1234,
        departure: {
          airport: { iata: "DFW" },
          date: { local: "2026-12-29", utc: "2026-12-29" },
          time: { local: "0815", utc: "1415" },
        },
        arrival: {
          airport: { iata: "LAX" },
          date: { local: "2026-12-29" },
          time: { local: "1010" },
        },
        elapsedTime: 132,
        segmentInfo: { numberOfStops: 0 },
        codeshare: { operatingAirlineDisclosure: { code: "DL" } },
        statusDetails: [{ departure: { gate: "A1" } }],
      },
      {
        scheduleInstanceKey: "flight-2345-dfw-atl",
        carrier: { iata: "DL" },
        flightNumber: 1234,
        departure: {
          airport: { iata: "DFW" },
          date: { local: "2026-12-29" },
          time: { local: "0900" },
        },
        arrival: {
          airport: { iata: "ATL" },
          date: { local: "2026-12-29" },
          time: { local: "1200" },
        },
        elapsedTime: 180,
        segmentInfo: {
          numberOfStops: 1,
          intermediateAirports: {
            iata: [
              { station: "ATL", sequenceNumber: 1 },
              { station: "MSP", sequenceNumber: 0 },
            ],
          },
        },
        codeshare: { operatingAirlineDisclosure: { code: "DL" } },
      },
      {
        scheduleInstanceKey: "non-delta-codeshare",
        carrier: { iata: "DL" },
        flightNumber: 3456,
        departure: {
          airport: { iata: "DFW" },
          date: { local: "2026-12-29" },
          time: { local: "0900" },
        },
        arrival: {
          airport: { iata: "ATL" },
          date: { local: "2026-12-29" },
          time: { local: "1200" },
        },
        codeshare: {
          operatingAirlineDisclosure: {
            code: "KL",
            name: "KLM Royal Dutch Airlines",
          },
        },
      },
      {
        scheduleInstanceKey: "delta-connection-regional",
        carrier: { iata: "DL" },
        flightNumber: 4567,
        departure: {
          airport: { iata: "DFW" },
          date: { local: "2026-12-29" },
          time: { local: "1000" },
        },
        arrival: {
          airport: { iata: "ATL" },
          date: { local: "2026-12-29" },
          time: { local: "1300" },
        },
        codeshare: {
          operatingAirlineDisclosure: {
            code: "",
            name: "Skywest dba Delta Connection",
          },
          aircraftOwner: { code: "OO" },
        },
      },
    ],
    paging: { next: "https://api.oag.com/flight-instances?After=next-token" },
  }, search);

  assert.equal(page.nextCursor, "next-token");
  assert.equal(page.flights.length, 3);
  assert.notEqual(page.flights[0].id, page.flights[1].id);
  assert.equal(page.flights[0].originCode, "DFW");
  assert.equal(page.flights[0].destinationCode, "LAX");
  assert.equal(page.flights[0].departureUtc, "2026-12-29T14:15:00Z");
  assert.equal(page.flights[0].blockMinutes, 132);
  assert.equal(page.flights[0].totalMinutes, 132);
  assert.deepEqual(page.flights[1].stopoverAirports, ["MSP", "ATL"]);
  assert.equal(page.flights[1].legs.length, 1);
  assert.equal(page.flights[1].connectionAirport, null);
  assert.equal(page.flights[2].number, "DL4567");
  assert.equal(page.flights[2].operatedBy, "SkyWest Airlines dba Delta Connection");
  assert.equal("status" in page.flights[0], false);
  assert.equal("gate" in page.flights[0], false);
});

test("allows only Delta and the three configured Delta Connection regional operators", () => {
  const search = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Departure",
  });
  const page = normalizeFlightInfoPage({
    data: [
      ["9E", "Endeavor Air dba Delta Connection"],
      ["YX", "Republic Airways dba Delta Connection"],
      ["OO", "SkyWest Airlines dba Delta Connection"],
      ["KL", "KLM Royal Dutch Airlines"],
    ].map(([operatorCode, operatorName], index) => ({
      scheduleInstanceKey: `operator-${operatorCode}`,
      carrier: { iata: "DL" },
      flightNumber: index + 100,
      departure: {
        airport: { iata: "DFW" },
        date: { local: "2026-12-29" },
        time: { local: `${String(index + 8).padStart(2, "0")}:00` },
      },
      arrival: {
        airport: { iata: "ATL" },
        date: { local: "2026-12-29" },
        time: { local: "12:00" },
      },
      codeshare: {
        operatingAirlineDisclosure: { code: operatorCode, name: operatorName },
      },
    })),
  }, search);

  assert.deepEqual(
    page.flights.map((flight) => flight.operatedBy),
    [
      "Endeavor Air dba Delta Connection",
      "Republic Airways dba Delta Connection",
      "SkyWest Airlines dba Delta Connection",
    ],
  );
});

test("prefers the outbound sector over its same-airport turn wrapper", () => {
  const search = parseFlightSearch({
    airport: "MSP",
    date: "2026-12-29",
    direction: "Departure",
  });
  const page = normalizeFlightInfoPage({
    data: [
      {
        scheduleInstanceKey: "turn-flight-wrapper",
        carrier: { iata: "DL" },
        flightNumber: 1047,
        departure: {
          airport: { iata: "MSP" },
          date: { local: "2026-12-29" },
          time: { local: "06:00" },
        },
        arrival: {
          airport: { iata: "MSP" },
          date: { local: "2026-12-29" },
          time: { local: "13:49" },
        },
        elapsedTime: 469,
        segmentInfo: {
          numberOfStops: 1,
          intermediateAirports: { iata: [{ station: "PHX", sequenceNumber: 0 }] },
        },
        codeshare: { operatingAirlineDisclosure: { code: "DL" } },
      },
      {
        scheduleInstanceKey: "turn-flight-outbound",
        carrier: { iata: "DL" },
        flightNumber: 1047,
        departure: {
          airport: { iata: "MSP" },
          date: { local: "2026-12-29" },
          time: { local: "06:00" },
        },
        arrival: {
          airport: { iata: "PHX" },
          date: { local: "2026-12-29" },
          time: { local: "08:33" },
        },
        elapsedTime: 213,
        segmentInfo: { numberOfStops: 0, intermediateAirports: { iata: [] } },
        codeshare: { operatingAirlineDisclosure: { code: "DL" } },
      },
    ],
  }, search);

  assert.equal(page.flights.length, 1);
  assert.equal(page.flights[0].originCode, "MSP");
  assert.equal(page.flights[0].destinationCode, "PHX");
  assert.equal(page.flights[0].arrivalLocal, "2026-12-29T08:33");
  assert.equal(page.flights[0].blockMinutes, 213);
});

test("keeps same-number inbound flights distinct by schedule instance and route", () => {
  const search = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Arrival",
  });
  const page = normalizeFlightInfoPage({
    data: ["ATL", "LAX"].map((originCode, index) => ({
      scheduleInstanceKey: `return-${index}`,
      carrier: { iata: "DL" },
      flightNumber: 1234,
      departure: {
        airport: { iata: originCode },
        date: { local: "2026-12-29" },
        time: { local: "0600" },
      },
      arrival: {
        airport: { iata: "DFW" },
        date: { local: "2026-12-29" },
        time: { local: "0800" },
      },
      codeshare: { operatingAirlineDisclosure: { code: "DL" } },
    })),
  }, search);

  assert.equal(page.flights.length, 2);
  assert.deepEqual(page.flights.map((flight) => flight.originCode), ["ATL", "LAX"]);
  assert.notEqual(page.flights[0].id, page.flights[1].id);
});

test("applies departure and arrival local-time filters to schedule results", () => {
  const search = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Departure",
    departAfter: "08:00",
    departBefore: "10:00",
    arriveAfter: "10:00",
    arriveBefore: "12:00",
  });

  const payload = {
    data: [
      { departure: "0900", arrival: "1100" },
      { departure: "0700", arrival: "1100" },
      { departure: "0900", arrival: "1230" },
    ].map((times, index) => ({
      scheduleInstanceKey: `filter-test-${index}`,
      carrier: { iata: "DL" },
      flightNumber: index + 10,
      departure: {
        airport: { iata: "DFW" },
        date: { local: "2026-12-29" },
        time: { local: times.departure },
      },
      arrival: {
        airport: { iata: "LAX" },
        date: { local: "2026-12-29" },
        time: { local: times.arrival },
      },
      codeshare: { operatingAirlineDisclosure: { code: "DL" } },
    })),
  };
  const page = normalizeFlightInfoPage(payload, search);

  assert.equal(page.flights.length, 1);
  assert.equal(page.flights[0].number, "DL10");
});

test("filters next-day schedules unless the next-day option is enabled", () => {
  const payload = {
    data: ["2026-12-29", "2026-12-30"].map((departureDate, index) => ({
      scheduleInstanceKey: `day-window-${index}`,
      carrier: { iata: "DL" },
      flightNumber: index + 10,
      departure: {
        airport: { iata: "DFW" },
        date: { local: departureDate },
        time: { local: "09:00" },
      },
      arrival: {
        airport: { iata: "LAX" },
        date: { local: departureDate },
        time: { local: "11:00" },
      },
      codeshare: { operatingAirlineDisclosure: { code: "DL" } },
    })),
  };
  const dayOnlySearch = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Departure",
  });
  const twoDaySearch = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Departure",
    includeNextDay: "true",
  });

  assert.deepEqual(
    normalizeFlightInfoPage(payload, dayOnlySearch).flights.map((flight) => flight.departureLocal),
    ["2026-12-29T09:00"],
  );
  assert.deepEqual(
    normalizeFlightInfoPage(payload, twoDaySearch).flights.map((flight) => flight.departureLocal),
    ["2026-12-29T09:00", "2026-12-30T09:00"],
  );
});

test("supports overnight local-time windows without including a third travel date", () => {
  const search = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Departure",
    includeNextDay: "true",
    departAfter: "22:00",
    departBefore: "02:00",
  });
  const url = buildFlightInfoUrl(search);
  assert.equal(
    url.searchParams.get("DepartureDateTime"),
    "2026-12-29T22:00:00/2026-12-31T02:00:59",
  );

  const page = normalizeFlightInfoPage({
    data: [
      ["2026-12-29", "23:00"],
      ["2026-12-30", "01:00"],
      ["2026-12-30", "23:00"],
      ["2026-12-31", "01:00"],
      ["2026-12-30", "12:00"],
    ].map(([localDate, localTime], index) => ({
      scheduleInstanceKey: `overnight-${index}`,
      carrier: { iata: "DL" },
      flightNumber: index + 1,
      departure: {
        airport: { iata: "DFW" },
        date: { local: localDate },
        time: { local: localTime },
      },
      arrival: {
        airport: { iata: "LAX" },
        date: { local: "2026-12-30" },
        time: { local: "14:00" },
      },
      codeshare: { operatingAirlineDisclosure: { code: "DL" } },
    })),
  }, search);

  assert.deepEqual(
    page.flights.map((flight) => flight.departureLocal),
    ["2026-12-29T23:00", "2026-12-30T01:00", "2026-12-30T23:00"],
  );
});

test("keeps an overnight filter within the selected date by default", () => {
  const search = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Departure",
    departAfter: "22:00",
    departBefore: "02:00",
  });
  const url = buildFlightInfoUrl(search);
  assert.equal(
    url.searchParams.get("DepartureDateTime"),
    "2026-12-29T00:00:00/2026-12-29T23:59:59",
  );

  const page = normalizeFlightInfoPage({
    data: [
      ["2026-12-29", "23:00"],
      ["2026-12-30", "01:00"],
    ].map(([localDate, localTime], index) => ({
      scheduleInstanceKey: `day-only-overnight-${index}`,
      carrier: { iata: "DL" },
      flightNumber: index + 1,
      departure: {
        airport: { iata: "DFW" },
        date: { local: localDate },
        time: { local: localTime },
      },
      arrival: {
        airport: { iata: "LAX" },
        date: { local: "2026-12-30" },
        time: { local: "14:00" },
      },
      codeshare: { operatingAirlineDisclosure: { code: "DL" } },
    })),
  }, search);

  assert.deepEqual(
    page.flights.map((flight) => flight.departureLocal),
    ["2026-12-29T23:00"],
  );
});

test("builds one-stop Connections requests and materializes local schedule times", () => {
  const search = parseItinerarySearch({
    origin: "DFW",
    destination: "LAX",
    date: "2026-03-16",
    includeNextDay: "true",
    connections: "1",
  });
  const url = buildConnectionsUrl(search);
  assert.equal(url.pathname, "/flight-connections");
  assert.equal(url.searchParams.get("DepartureDate"), "2026-03-16/2026-03-17");
  assert.equal(url.searchParams.get("Leg1CarrierCode"), "DL");
  assert.equal(url.searchParams.get("Leg2CarrierCode"), "DL");
  assert.equal(url.searchParams.get("ConnectionType"), "o");
  assert.equal(url.searchParams.get("InterAirport"), "false");
  assert.equal(url.searchParams.get("Service"), "p");
  assert.equal(url.searchParams.get("Limit"), "10");

  const connectionRecord = {
    elapsedTime: 340,
    daysOfOperation: ["monday", "tuesday"],
    effectivePeriod: { local: { startDate: "2026-01-01", endDate: "2026-12-31" } },
    leg1: {
      departure: {
        airport: { iata: "DFW" },
        localTime: "07:00:00",
      },
      arrival: {
        airport: { iata: "ATL" },
        localTime: "09:00:00",
      },
      carrierCode: { iata: "DL" },
      flightNumber: 100,
      elapsedTime: 120,
      arrivalIntervalDays: "0",
      daysOfOperation: ["monday", "tuesday"],
      effectivePeriod: { local: { startDate: "2026-01-01", endDate: "2026-12-31" } },
      connectionTime: 75,
    },
    leg2: {
      departure: {
        airport: { iata: "ATL" },
        localTime: "10:15:00",
      },
      arrival: {
        airport: { iata: "LAX" },
        localTime: "12:10:00",
      },
      carrierCode: { iata: "DL" },
      flightNumber: 200,
      elapsedTime: 145,
      arrivalIntervalDays: "0",
      daysOfOperation: ["monday", "tuesday"],
      effectivePeriod: { local: { startDate: "2026-01-01", endDate: "2026-12-31" } },
    },
    connectionId: "connection-1",
  };
  const page = normalizeConnectionsPage({
    data: [connectionRecord],
    paging: { next: "https://api.oag.com/flight-connections?cursor=next-token" },
  }, search);

  assert.equal(page.nextCursor, "next-token");
  assert.equal(page.flights.length, 2);
  assert.equal(page.flights[0].number, "DL100 + DL200");
  assert.equal(page.flights[0].stops, 1);
  assert.equal(page.flights[0].departureLocal, "2026-03-16T07:00");
  assert.equal(page.flights[0].arrivalLocal, "2026-03-16T12:10");
  assert.equal(page.flights[0].connectionAirport, "ATL");
  assert.equal(page.flights[0].connectionMinutes, 75);
  assert.equal(page.flights[0].blockMinutes, 265);
  assert.equal(page.flights[0].totalMinutes, 340);
  assert.deepEqual(page.flights[0].legs.map((leg) => leg.blockMinutes), [120, 145]);
  assert.deepEqual(
    page.flights.map((flight) => flight.departureLocal),
    ["2026-03-16T07:00", "2026-03-17T07:00"],
  );
  const dayOnlySearch = parseItinerarySearch({
    origin: "DFW",
    destination: "LAX",
    date: "2026-03-16",
    connections: "1",
  });
  assert.equal(buildConnectionsUrl(dayOnlySearch).searchParams.get("DepartureDate"), "2026-03-16/2026-03-16");
  assert.deepEqual(
    normalizeConnectionsPage({ data: [connectionRecord] }, dayOnlySearch)
      .flights.map((flight) => flight.departureLocal),
    ["2026-03-16T07:00"],
  );

  const deltaConnectionOperated = normalizeConnectionsPage({
    data: [{
      ...connectionRecord,
      leg1: { ...connectionRecord.leg1, codeshare: { comment050: "9E1234" } },
    }],
  }, search);
  assert.equal(deltaConnectionOperated.flights.length, 2);
  assert.equal(deltaConnectionOperated.flights[0].legs[0].operatedBy, "Endeavor Air dba Delta Connection");

  const partnerOperated = normalizeConnectionsPage({
    data: [{
      ...connectionRecord,
      leg1: { ...connectionRecord.leg1, codeshare: { comment050: "KL1234" } },
    }],
  }, search);
  assert.equal(partnerOperated.flights.length, 0);

  const filteredSearch = parseItinerarySearch({
    origin: "DFW",
    destination: "LAX",
    date: "2026-03-16",
    connections: "1",
    departAfter: "08:00",
    arriveBefore: "11:00",
  });
  assert.equal(normalizeConnectionsPage({
    data: [connectionRecord],
  }, filteredSearch).flights.length, 0);
});

test("sorts nonstop itineraries ahead of one-stop options", async () => {
  const search = parseItinerarySearch({
    origin: "DFW",
    destination: "LAX",
    date: "2026-03-16",
    connections: "any",
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = input instanceof URL ? input : new URL(input.toString());
    const payload = url.pathname === "/flight-instances"
      ? {
        data: [{
          scheduleInstanceKey: "nonstop-instance",
          carrier: { iata: "DL" },
          flightNumber: 1,
          departure: {
            airport: { iata: "DFW" },
            date: { local: "2026-03-16" },
            time: { local: "08:00" },
          },
          arrival: {
            airport: { iata: "LAX" },
            date: { local: "2026-03-16" },
            time: { local: "10:00" },
          },
          elapsedTime: 180,
          segmentInfo: { numberOfStops: 0 },
          codeshare: { operatingAirlineDisclosure: { code: "DL" } },
        }],
      }
      : {
        data: [{
          daysOfOperation: ["monday"],
          effectivePeriod: { local: { startDate: "2026-01-01", endDate: "2026-12-31" } },
          elapsedTime: 300,
          leg1: {
            departure: {
              airport: { iata: "DFW" },
              localTime: "07:00:00",
            },
            arrival: {
              airport: { iata: "ATL" },
              localTime: "09:00:00",
            },
            carrierCode: { iata: "DL" },
            flightNumber: 10,
            elapsedTime: 120,
            arrivalIntervalDays: "0",
            daysOfOperation: ["monday"],
            effectivePeriod: { local: { startDate: "2026-01-01", endDate: "2026-12-31" } },
            connectionTime: 60,
          },
          leg2: {
            departure: {
              airport: { iata: "ATL" },
              localTime: "10:00:00",
            },
            arrival: {
              airport: { iata: "LAX" },
              localTime: "12:00:00",
            },
            carrierCode: { iata: "DL" },
            flightNumber: 20,
            elapsedTime: 120,
            arrivalIntervalDays: "0",
            daysOfOperation: ["monday"],
            effectivePeriod: { local: { startDate: "2026-01-01", endDate: "2026-12-31" } },
          },
          connectionId: "one-stop-instance",
        }],
      };
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const page = await searchItineraries(search, "flight-key", "connections-key");
    assert.deepEqual(page.flights.map((flight) => flight.legs.length), [1, 2]);
    assert.deepEqual(page.flights.map((flight) => flight.number), ["DL1", "DL10 + DL20"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("enriches airport names and cities from the bundled reference data", () => {
  const search = parseFlightSearch({
    airport: "DFW",
    date: "2026-12-29",
    direction: "Departure",
  });
  const page = normalizeFlightInfoPage({
    data: [{
      scheduleInstanceKey: "airport-name-test",
      carrier: { iata: "DL" },
      flightNumber: 100,
      departure: {
        airport: { iata: "DFW" },
        date: { local: "2026-12-29" },
        time: { local: "0700" },
      },
      arrival: {
        airport: { iata: "LAX" },
        date: { local: "2026-12-29" },
        time: { local: "0900" },
      },
      codeshare: { operatingAirlineDisclosure: { code: "DL" } },
    }],
  }, search);
  const [flight] = enrichAirportInformation(page.flights);

  assert.equal(flight.originCity, "Dallas-Fort Worth");
  assert.equal(flight.originName, "Dallas Fort Worth International Airport");
  assert.equal(flight.destinationCity, "Los Angeles");
  assert.equal(flight.destinationName, "Los Angeles International Airport");
});

test("reports missing Flight Info credentials", async () => {
  await assert.rejects(
    () => searchAirportFlights({
      airport: "DFW",
      date: "2026-12-29",
      direction: "Departure",
      destination: null,
      departingAirport: null,
      departAfter: null,
      departBefore: null,
      arriveAfter: null,
      arriveBefore: null,
      after: null,
      includeNextDay: false,
    }, undefined),
    (error: unknown) =>
      error instanceof OagApiError
      && error.status === 503
      && error.message.includes("OAG_FLIGHT_INFO_API_KEY"),
  );
});
