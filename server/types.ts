export type FlightDirection = "Departure" | "Arrival";
export type ConnectionSelection = "any" | "0" | "1";

export interface FlightSearch {
  airport: string;
  date: string;
  includeNextDay: boolean;
  direction: FlightDirection;
  destination: string | null;
  departingAirport: string | null;
  departAfter: string | null;
  departBefore: string | null;
  arriveAfter: string | null;
  arriveBefore: string | null;
  after: string | null;
}

export interface ItinerarySearch {
  origin: string;
  destination: string;
  date: string;
  includeNextDay: boolean;
  connections: ConnectionSelection;
  departAfter: string | null;
  departBefore: string | null;
  arriveAfter: string | null;
  arriveBefore: string | null;
  afterFlight: string | null;
  afterConnections: string | null;
  pagination: boolean;
}

export interface ScheduledLeg {
  id: string;
  number: string;
  airlineCode: string;
  operatedBy: string | null;
  originCode: string;
  originName: string;
  originCity: string;
  destinationCode: string;
  destinationName: string;
  destinationCity: string;
  departureLocal: string | null;
  arrivalLocal: string | null;
  blockMinutes: number | null;
}

export interface ScheduledFlight {
  id: string;
  number: string;
  airline: string;
  airlineCode: string;
  operatedBy: string | null;
  originCode: string;
  originName: string;
  originCity: string;
  destinationCode: string;
  destinationName: string;
  destinationCity: string;
  departureLocal: string | null;
  arrivalLocal: string | null;
  legs: ScheduledLeg[];
  departureUtc: string | null;
  stops: number | null;
  stopoverAirports: string[];
  connectionAirport: string | null;
  connectionMinutes: number | null;
  blockMinutes: number | null;
  totalMinutes: number | null;
}

export interface FlightPage {
  flights: ScheduledFlight[];
  nextCursor: string | null;
}

export interface ItineraryPage {
  flights: ScheduledFlight[];
  nextFlightCursor: string | null;
  nextConnectionsCursor: string | null;
}

export class SearchValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SearchValidationError";
  }
}

export class OagApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "OagApiError";
  }
}

export function parseFlightSearch(query: Record<string, unknown>): FlightSearch {
  const airport = readAirportCode(query.airport, "Enter a 3-letter IATA airport code.");
  const destination = query.destination === undefined
    ? null
    : readAirportCode(query.destination, "Enter a 3-letter destination IATA code.");
  const date = readDate(query.date);
  const direction = query.direction;

  if (direction !== "Departure" && direction !== "Arrival") {
    throw new SearchValidationError("Choose departures or arrivals.");
  }
  if (destination && direction !== "Departure") {
    throw new SearchValidationError("A destination can only be used with departure searches.");
  }
  const departingAirport = query.departureAirport === undefined || query.departureAirport === ""
    ? null
    : readAirportCode(query.departureAirport, "Enter a 3-letter departure IATA code.");
  if (departingAirport && direction !== "Arrival") {
    throw new SearchValidationError("A departure airport filter can only be used with arrival searches.");
  }

  return {
    airport,
    date,
    includeNextDay: readBoolean(query.includeNextDay, "The next-day option is invalid."),
    direction,
    destination,
    departingAirport,
    departAfter: readTime(query.departAfter),
    departBefore: readTime(query.departBefore),
    arriveAfter: readTime(query.arriveAfter),
    arriveBefore: readTime(query.arriveBefore),
    after: readCursor(query.after),
  };
}

export function parseItinerarySearch(query: Record<string, unknown>): ItinerarySearch {
  const origin = readAirportCode(query.origin, "Enter a 3-letter departure IATA code.");
  const destination = readAirportCode(query.destination, "Enter a 3-letter destination IATA code.");
  if (origin === destination) {
    throw new SearchValidationError("Choose different departure and destination airports.");
  }

  const connections = query.connections ?? "any";
  if (connections !== "any" && connections !== "0" && connections !== "1") {
    throw new SearchValidationError("Choose nonstop, one connection, or either.");
  }

  const pagination = query.pagination === "true";
  return {
    origin,
    destination,
    date: readDate(query.date),
    includeNextDay: readBoolean(query.includeNextDay, "The next-day option is invalid."),
    connections,
    departAfter: readTime(query.departAfter),
    departBefore: readTime(query.departBefore),
    arriveAfter: readTime(query.arriveAfter),
    arriveBefore: readTime(query.arriveBefore),
    afterFlight: pagination ? readCursor(query.afterFlight) : null,
    afterConnections: pagination ? readCursor(query.afterConnections) : null,
    pagination,
  };
}

function readAirportCode(value: unknown, message: string): string {
  const airport = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!/^[A-Z]{3}$/.test(airport)) {
    throw new SearchValidationError(message);
  }
  return airport;
}

function readDate(value: unknown): string {
  const date = typeof value === "string" ? value : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isRealDate(date)) {
    throw new SearchValidationError("Choose a valid travel date.");
  }
  return date;
}

function readTime(value: unknown): string | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (
    typeof value !== "string"
    || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
  ) {
    throw new SearchValidationError("Enter valid local times in 24-hour format.");
  }
  return value;
}

function readBoolean(value: unknown, message: string): boolean {
  if (value === undefined || value === "false") {
    return false;
  }
  if (value === "true") {
    return true;
  }
  throw new SearchValidationError(message);
}

function readCursor(value: unknown): string | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (
    typeof value !== "string"
    || value.length > 512
    || /[\u0000-\u001f\u007f]/.test(value)
  ) {
    throw new SearchValidationError("The results page cursor is invalid. Start a new search.");
  }
  return value;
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
  if (typeof value === "string" && value.trim() !== "") {
    return value.trim();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function readLocalDateTime(movementValue: unknown): string | null {
  const movement = asRecord(movementValue);
  const date = asRecord(movement?.date);
  const time = asRecord(movement?.time);
  const localDate = stringValue(date?.local);
  const localTime = normalizeClock(stringValue(time?.local));
  if (!localDate || !localTime || !/^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
    return null;
  }
  return `${localDate}T${localTime}`;
}

function readUtcDateTime(movementValue: unknown): string | null {
  const movement = asRecord(movementValue);
  const date = asRecord(movement?.date);
  const time = asRecord(movement?.time);
  const utcDate = stringValue(date?.utc);
  const utcTime = normalizeClock(stringValue(time?.utc));
  if (!utcDate || !utcTime || !/^\d{4}-\d{2}-\d{2}$/.test(utcDate)) {
    return null;
  }
  return `${utcDate}T${utcTime}:00Z`;
}

function normalizeClock(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const compact = value.match(/^(\d{2})(\d{2})$/);
  if (compact) {
    return `${compact[1]}:${compact[2]}`;
  }
  const clock = value.match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
  return clock ? `${clock[1]}:${clock[2]}` : null;
}

function makeLeg(
  id: string,
  number: string,
  airlineCode: string,
  operatedBy: string | null,
  originCode: string,
  destinationCode: string,
  departureLocal: string | null,
  arrivalLocal: string | null,
  blockMinutes: number | null,
): ScheduledLeg {
  return {
    id,
    number,
    airlineCode,
    operatedBy,
    originCode,
    originName: originCode,
    originCity: "",
    destinationCode,
    destinationName: destinationCode,
    destinationCity: "",
    departureLocal,
    arrivalLocal,
    blockMinutes,
  };
}

export function normalizeFlightInfoPage(
  payload: unknown,
  search: FlightSearch,
): FlightPage {
  const response = asRecord(payload);
  if (!response || !Array.isArray(response.data)) {
    throw new OagApiError("OAG Flight Info returned an unexpected schedule response.", 502);
  }
  const rows = response.data;

  const flights = rows.flatMap((row): ScheduledFlight[] => {
    const flight = asRecord(row);
    const carrier = asRecord(flight?.carrier);
    const codeshare = asRecord(flight?.codeshare);
    const carrierCode = stringValue(carrier?.iata)?.toUpperCase() ?? null;
    const operator = resolveFlightInfoOperator(codeshare, carrierCode);
    const flightNumber = stringValue(flight?.flightNumber);
    const departure = asRecord(flight?.departure);
    const arrival = asRecord(flight?.arrival);
    const departureAirport = asRecord(departure?.airport);
    const arrivalAirport = asRecord(arrival?.airport);
    const originCode = stringValue(departureAirport?.iata)?.toUpperCase();
    const destinationCode = stringValue(arrivalAirport?.iata)?.toUpperCase();

    if (
      !flight
      || carrierCode !== "DL"
      || !operator.allowed
      || !flightNumber
      || !originCode
      || !destinationCode
    ) {
      return [];
    }

    const number = `DL${flightNumber}${stringValue(flight?.serviceSuffix) ?? ""}`;
    const departureLocal = readLocalDateTime(departure);
    const arrivalLocal = readLocalDateTime(arrival);
    const departureUtc = readUtcDateTime(departure);
    const segmentInfo = asRecord(flight?.segmentInfo);
    const stops = readMinutes(segmentInfo?.numberOfStops);
    const stopoverAirports = readIntermediateAirports(segmentInfo?.intermediateAirports);
    if (
      originCode === destinationCode
      && stops !== null
      && stops > 0
      && stopoverAirports.length > 0
    ) {
      return [];
    }
    if (
      search.direction === "Departure"
      && originCode !== search.airport
    ) {
      return [];
    }
    if (
      search.direction === "Arrival"
      && destinationCode !== search.airport
    ) {
      return [];
    }
    if (search.destination && destinationCode !== search.destination) {
      return [];
    }
    if (search.departingAirport && originCode !== search.departingAirport) {
      return [];
    }

    if (
      !matchesLocalTime(departureLocal, search.departAfter, search.departBefore)
      || !matchesLocalTime(arrivalLocal, search.arriveAfter, search.arriveBefore)
      || !isWithinDateWindow(
        search.direction === "Departure" ? departureLocal : arrivalLocal,
        search.date,
        search.includeNextDay,
      )
    ) {
      return [];
    }

    const sequenceNumber = stringValue(flight.sequenceNumber);
    const scheduleInstanceKey = stringValue(flight.scheduleInstanceKey);
    const id = scheduleInstanceKey
      ? `${scheduleInstanceKey}|${sequenceNumber ?? ""}|${originCode}|${destinationCode}|${departureLocal ?? ""}|${arrivalLocal ?? ""}`
      : `${number}|${originCode}|${destinationCode}|${departureLocal ?? ""}|${arrivalLocal ?? ""}|${sequenceNumber ?? ""}`;
    const blockMinutes = readMinutes(flight.elapsedTime);
    const leg = makeLeg(
      id,
      number,
      "DL",
      operator.operatedBy,
      originCode,
      destinationCode,
      departureLocal,
      arrivalLocal,
      blockMinutes,
    );
    return [{
      id,
      number,
      airline: "Delta Air Lines",
      airlineCode: "DL",
      operatedBy: operator.operatedBy,
      originCode,
      originName: originCode,
      originCity: "",
      destinationCode,
      destinationName: destinationCode,
      destinationCity: "",
      departureLocal,
      arrivalLocal,
      departureUtc,
      legs: [leg],
      stops: stops !== null && Number.isInteger(stops) ? stops : null,
      stopoverAirports,
      connectionAirport: null,
      connectionMinutes: null,
      blockMinutes,
      totalMinutes: blockMinutes,
    }];
  });

  return {
    flights,
    nextCursor: readNextCursor(response, "After"),
  };
}

export function normalizeConnectionsPage(
  payload: unknown,
  search: Pick<
    ItinerarySearch,
    | "origin"
    | "destination"
    | "date"
    | "includeNextDay"
    | "departAfter"
    | "departBefore"
    | "arriveAfter"
    | "arriveBefore"
  >,
): FlightPage {
  const response = asRecord(payload);
  if (!response || !Array.isArray(response.data)) {
    throw new OagApiError("OAG Connections returned an unexpected schedule response.", 502);
  }
  const rows = response.data;

  const flights = rows.flatMap((row): ScheduledFlight[] => {
    const connection = asRecord(row);
    const leg1 = asRecord(connection?.leg1);
    const leg2 = asRecord(connection?.leg2);
    const firstDeparture = asRecord(leg1?.departure);
    const firstArrival = asRecord(leg1?.arrival);
    const secondDeparture = asRecord(leg2?.departure);
    const secondArrival = asRecord(leg2?.arrival);
    const firstCarrier = asRecord(leg1?.carrierCode);
    const secondCarrier = asRecord(leg2?.carrierCode);
    const originCode = airportCode(firstDeparture);
    const connectionAirport = airportCode(firstArrival);
    const secondOriginCode = airportCode(secondDeparture);
    const destinationCode = airportCode(secondArrival);
    const flight1 = stringValue(leg1?.flightNumber);
    const flight2 = stringValue(leg2?.flightNumber);
    const carrier1 = stringValue(firstCarrier?.iata)?.toUpperCase();
    const carrier2 = stringValue(secondCarrier?.iata)?.toUpperCase();
    const codeshare1 = asRecord(leg1?.codeshare);
    const codeshare2 = asRecord(leg2?.codeshare);
    const operator1 = resolveConnectionOperator(codeshare1?.comment050);
    const operator2 = resolveConnectionOperator(codeshare2?.comment050);

    if (
      !connection
      || !leg1
      || !leg2
      || carrier1 !== "DL"
      || carrier2 !== "DL"
      || !operator1.allowed
      || !operator2.allowed
      || !flight1
      || !flight2
      || !originCode
      || !connectionAirport
      || !secondOriginCode
      || !destinationCode
      || originCode !== search.origin
      || destinationCode !== search.destination
    ) {
      return [];
    }

    if (!firstDeparture || !firstArrival || !secondDeparture || !secondArrival) {
      return [];
    }

    const topDays = stringArray(connection.daysOfOperation);
    const leg1Days = stringArray(leg1.daysOfOperation);
    const leg2Days = stringArray(leg2.daysOfOperation);
    const effectivePeriod = asRecord(connection.effectivePeriod);
    const effectiveLocal = asRecord(effectivePeriod?.local);
    const firstLegPeriod = asRecord(leg1.effectivePeriod);
    const firstLegLocalPeriod = asRecord(firstLegPeriod?.local);
    const secondLegPeriod = asRecord(leg2.effectivePeriod);
    const secondLegLocalPeriod = asRecord(secondLegPeriod?.local);
    const departureClock = normalizeClock(stringValue(firstDeparture.localTime));
    const firstArrivalClock = normalizeClock(stringValue(firstArrival.localTime));
    const secondDepartureClock = normalizeClock(stringValue(secondDeparture.localTime));
    const secondArrivalClock = normalizeClock(stringValue(secondArrival.localTime));
    if (!departureClock || !firstArrivalClock || !secondDepartureClock || !secondArrivalClock) {
      return [];
    }

    const departureDates = matchingDepartureDates(
      search.date,
      search.includeNextDay,
      topDays,
      effectiveLocal,
      firstLegLocalPeriod,
      leg1Days,
    );
    return departureDates.flatMap((departureDate): ScheduledFlight[] => {
      const firstArrivalDate = addDays(departureDate, parseDayOffset(leg1.arrivalIntervalDays));
      const layoverMinutes = readMinutes(leg1.connectionTime)
        ?? differenceInMinutes(firstArrivalClock, secondDepartureClock);
      const secondDepartureOffset = Math.max(
        Math.floor((clockMinutes(firstArrivalClock) + layoverMinutes) / 1440),
        clockMinutes(secondDepartureClock) < clockMinutes(firstArrivalClock) ? 1 : 0,
      );
      const secondDepartureDate = addDays(firstArrivalDate, secondDepartureOffset);
      if (
        !runsOn(leg2Days.length > 0 ? leg2Days : topDays, secondDepartureDate)
        || !isInPeriod(secondDepartureDate, secondLegLocalPeriod)
      ) {
        return [];
      }

      const secondArrivalDate = addDays(
        secondDepartureDate,
        parseDayOffset(leg2.arrivalIntervalDays),
      );
      const number1 = `DL${flight1}`;
      const number2 = `DL${flight2}`;
      const departureLocal = `${departureDate}T${departureClock}`;
      const arrivalLocal = `${secondArrivalDate}T${secondArrivalClock}`;
      if (
        !matchesLocalTime(departureLocal, search.departAfter, search.departBefore)
        || !matchesLocalTime(arrivalLocal, search.arriveAfter, search.arriveBefore)
      ) {
        return [];
      }

      const firstBlockMinutes = readMinutes(leg1.elapsedTime);
      const secondBlockMinutes = readMinutes(leg2.elapsedTime);
      const blockMinutes = firstBlockMinutes !== null && secondBlockMinutes !== null
        ? firstBlockMinutes + secondBlockMinutes
        : null;
      const totalMinutes = readMinutes(connection.elapsedTime)
        ?? (blockMinutes !== null ? blockMinutes + layoverMinutes : null);
      const connectionId = stringValue(connection.connectionId);
      const id = `${connectionId ?? "connection"}|${number1}|${originCode}|${connectionAirport}|${number2}|${secondOriginCode}|${destinationCode}|${departureLocal}|${arrivalLocal}`;
      const firstLeg = makeLeg(
        `${id}|1`,
        number1,
        "DL",
        operator1.operatedBy,
        originCode,
        connectionAirport,
        departureLocal,
        `${firstArrivalDate}T${firstArrivalClock}`,
        firstBlockMinutes,
      );
      const secondLeg = makeLeg(
        `${id}|2`,
        number2,
        "DL",
        operator2.operatedBy,
        secondOriginCode,
        destinationCode,
        `${secondDepartureDate}T${secondDepartureClock}`,
        arrivalLocal,
        secondBlockMinutes,
      );
      const number = `${number1} + ${number2}`;
      return [{
        id,
        number,
        airline: "Delta Air Lines",
        airlineCode: "DL",
        operatedBy: null,
        originCode,
        originName: originCode,
        originCity: "",
        destinationCode,
        destinationName: destinationCode,
        destinationCity: "",
        departureLocal,
        arrivalLocal,
        departureUtc: null,
        legs: [firstLeg, secondLeg],
        stops: 1,
        stopoverAirports: [],
        connectionAirport,
        connectionMinutes: layoverMinutes,
        blockMinutes,
        totalMinutes,
      }];
    });
  });

  return {
    flights,
    nextCursor: readNextCursor(response, "Cursor"),
  };
}

function airportCode(direction: Record<string, unknown> | null): string | null {
  const airport = asRecord(direction?.airport);
  return stringValue(airport?.iata)?.toUpperCase() ?? null;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.flatMap((item) => typeof item === "string" ? [item.toLowerCase()] : [])
    : [];
}

function readIntermediateAirports(value: unknown): string[] {
  const record = asRecord(value);
  const rows = Array.isArray(value)
    ? value
    : Array.isArray(record?.iata)
      ? record.iata
      : [];
  if (rows.length === 0) {
    return [];
  }
  return rows
    .map((item, index) => {
      if (typeof item === "string") {
        const code = item.trim().toUpperCase();
        return /^[A-Z]{3}$/.test(code) ? { code, index, sequence: index } : null;
      }
      const stop = asRecord(item);
      const airport = asRecord(stop?.airport);
      const code = (
        stringValue(stop?.station)
        ?? stringValue(airport?.iata)
        ?? stringValue(stop?.iata)
      )?.toUpperCase();
      if (!code || !/^[A-Z]{3}$/.test(code)) {
        return null;
      }
      return {
        code,
        index,
        sequence: readMinutes(stop?.sequenceNumber) ?? index,
      };
    })
    .filter((stop): stop is { code: string; index: number; sequence: number } => stop !== null)
    .sort((left, right) => left.sequence - right.sequence || left.index - right.index)
    .map((stop) => stop.code);
}

function matchesLocalTime(value: string | null, after: string | null, before: string | null): boolean {
  if (!after && !before) {
    return true;
  }
  const clock = value?.match(/T(\d{2}:\d{2})$/)?.[1];
  if (!clock) {
    return false;
  }
  if (after && before && after > before) {
    return clock >= after || clock <= before;
  }
  return (!after || clock >= after) && (!before || clock <= before);
}

function isWithinDateWindow(
  value: string | null,
  startDate: string,
  includeNextDay: boolean,
): boolean {
  const date = value?.slice(0, 10);
  return Boolean(date && date >= startDate && date <= addDays(startDate, Number(includeNextDay)));
}

function matchingDepartureDates(
  startDate: string,
  includeNextDay: boolean,
  days: string[],
  connectionPeriod: Record<string, unknown> | null,
  legPeriod: Record<string, unknown> | null,
  legDays: string[],
): string[] {
  const candidates = includeNextDay ? [startDate, addDays(startDate, 1)] : [startDate];
  return candidates.filter((date) =>
    runsOn(days, date)
    && runsOn(legDays.length > 0 ? legDays : days, date)
    && isInPeriod(date, connectionPeriod)
    && isInPeriod(date, legPeriod)
  );
}

const deltaConnectionOperators: Record<string, string> = {
  "9E": "Endeavor Air dba Delta Connection",
  "OO": "SkyWest Airlines dba Delta Connection",
  "YX": "Republic Airways dba Delta Connection",
};

interface OperatorDecision {
  allowed: boolean;
  operatedBy: string | null;
}

function resolveFlightInfoOperator(
  codeshare: Record<string, unknown> | null,
  carrierCode: string | null,
): OperatorDecision {
  const disclosure = asRecord(codeshare?.operatingAirlineDisclosure);
  const disclosureCode = stringValue(disclosure?.code)?.toUpperCase() ?? null;
  const disclosureName = stringValue(disclosure?.name);

  if (disclosureCode) {
    if (disclosureCode === "DL") {
      return {
        allowed: !disclosureName || disclosureName.toLowerCase().includes("delta"),
        operatedBy: null,
      };
    }
    const operatedBy = deltaConnectionOperators[disclosureCode];
    return { allowed: Boolean(operatedBy), operatedBy: operatedBy ?? null };
  }

  if (disclosureName) {
    const name = disclosureName.toLowerCase();
    if (name.includes("delta air lines") || name.trim() === "delta") {
      return { allowed: true, operatedBy: null };
    }
    const regionalCode = name.includes("endeavor")
      ? "9E"
      : name.includes("republic")
        ? "YX"
        : name.includes("skywest") || name.includes("sky west")
          ? "OO"
          : null;
    const operatedBy = regionalCode ? deltaConnectionOperators[regionalCode] : null;
    return { allowed: Boolean(operatedBy), operatedBy: operatedBy ?? null };
  }

  const aircraftOwner = asRecord(codeshare?.aircraftOwner);
  const ownerCode = stringValue(aircraftOwner?.code)?.toUpperCase() ?? null;
  if (ownerCode === "DL") {
    return { allowed: true, operatedBy: null };
  }
  if (ownerCode) {
    const operatedBy = deltaConnectionOperators[ownerCode];
    return { allowed: Boolean(operatedBy), operatedBy: operatedBy ?? null };
  }
  return { allowed: carrierCode === "DL", operatedBy: null };
}

function resolveConnectionOperator(value: unknown): OperatorDecision {
  const disclosure = stringValue(value);
  if (!disclosure) {
    return { allowed: true, operatedBy: null };
  }
  const carrierCode = disclosure.match(/^\s*([A-Z0-9]{2})(?=\s*\d|\s|$)/i)?.[1]?.toUpperCase();
  if (carrierCode === "DL") {
    return { allowed: true, operatedBy: null };
  }
  const operatedBy = carrierCode ? deltaConnectionOperators[carrierCode] : undefined;
  return { allowed: Boolean(operatedBy), operatedBy: operatedBy ?? null };
}

function runsOn(days: string[], date: string): boolean {
  if (days.length === 0) {
    return false;
  }
  const weekday = new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  }).toLowerCase();
  return days.includes(weekday);
}

function isInPeriod(date: string, period: Record<string, unknown> | null): boolean {
  const start = stringValue(period?.startDate);
  const end = stringValue(period?.endDate);
  return (!start || date >= start) && (!end || date <= end);
}

function parseDayOffset(value: unknown): number {
  const parsed = Number.parseInt(stringValue(value) ?? "0", 10);
  return Number.isInteger(parsed) ? parsed : 0;
}

function readMinutes(value: unknown): number | null {
  const raw = stringValue(value);
  if (value === null || value === undefined || raw === null) {
    return null;
  }
  const parsed = typeof value === "number" ? value : Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function clockMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function differenceInMinutes(arrival: string, departure: string): number {
  return (clockMinutes(departure) - clockMinutes(arrival) + 1440) % 1440;
}

function addDays(date: string, numberOfDays: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + numberOfDays);
  return value.toISOString().slice(0, 10);
}

function readNextCursor(response: Record<string, unknown>, parameter: string): string | null {
  const paging = asRecord(response.paging);
  const next = stringValue(paging?.next);
  if (!next) {
    return null;
  }

  try {
    const url = new URL(next, "https://api.oag.com");
    const cursor = [...url.searchParams.entries()]
      .find(([name]) => name.toLowerCase() === parameter.toLowerCase())?.[1];
    if (cursor && cursor.length <= 512 && !/[\u0000-\u001f\u007f]/.test(cursor)) {
      return cursor;
    }
  } catch {
    throw new OagApiError("OAG returned an invalid pagination link.", 502);
  }
  throw new OagApiError("OAG returned a pagination link without its cursor.", 502);
}
