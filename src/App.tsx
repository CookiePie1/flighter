import { useState } from "react";
import type { FormEvent } from "react";
import type { ConnectionSelection, FlightDirection, ScheduledFlight } from "../server/types";

type Module = "anywhere" | "there" | "arrivals";
type SearchMode = "standard" | "advanced";

const modules: { id: Module; title: string; description: string; icon: string }[] = [
  { id: "anywhere", title: "GO ANYWHERE", description: "Departures", icon: "A" },
  { id: "there", title: "GET ME THERE", description: "Itineraries", icon: "B" },
  { id: "arrivals", title: "AIRPORT ARRIVALS", description: "Arrivals", icon: "C" },
];

const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") ?? "";
let apiPassword: string | null = null;

function isScheduledFlight(value: unknown): value is ScheduledFlight {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const flight = value as Record<string, unknown>;
  return typeof flight.id === "string"
    && typeof flight.number === "string"
    && typeof flight.airline === "string"
    && typeof flight.airlineCode === "string"
    && (typeof flight.operatedBy === "string" || flight.operatedBy === null)
    && typeof flight.originCode === "string"
    && typeof flight.originName === "string"
    && typeof flight.originCity === "string"
    && typeof flight.destinationCode === "string"
    && typeof flight.destinationName === "string"
    && typeof flight.destinationCity === "string"
    && (typeof flight.departureLocal === "string" || flight.departureLocal === null)
    && (typeof flight.arrivalLocal === "string" || flight.arrivalLocal === null)
    && (typeof flight.departureUtc === "string" || flight.departureUtc === null)
    && Array.isArray(flight.legs)
    && flight.legs.every(isScheduledLeg)
    && (typeof flight.stops === "number" || flight.stops === null)
    && Array.isArray(flight.stopoverAirports)
    && flight.stopoverAirports.every((code) => typeof code === "string")
    && (typeof flight.connectionAirport === "string" || flight.connectionAirport === null)
    && (typeof flight.connectionMinutes === "number" || flight.connectionMinutes === null)
    && (typeof flight.blockMinutes === "number" || flight.blockMinutes === null)
    && (typeof flight.totalMinutes === "number" || flight.totalMinutes === null);
}

function isScheduledLeg(value: unknown): boolean {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const leg = value as Record<string, unknown>;
  return typeof leg.id === "string"
    && typeof leg.number === "string"
    && typeof leg.airlineCode === "string"
    && (typeof leg.operatedBy === "string" || leg.operatedBy === null)
    && typeof leg.originCode === "string"
    && typeof leg.originName === "string"
    && typeof leg.originCity === "string"
    && typeof leg.destinationCode === "string"
    && typeof leg.destinationName === "string"
    && typeof leg.destinationCity === "string"
    && (typeof leg.departureLocal === "string" || leg.departureLocal === null)
    && (typeof leg.arrivalLocal === "string" || leg.arrivalLocal === null)
    && (typeof leg.blockMinutes === "number" || leg.blockMinutes === null);
}

interface SearchPayload {
  flights: ScheduledFlight[];
  nextCursor: string | null;
  nextFlightCursor: string | null;
  nextConnectionsCursor: string | null;
}

function readSearchPayload(value: unknown): SearchPayload {
  if (
    typeof value !== "object"
    || value === null
    || !("flights" in value)
    || !Array.isArray(value.flights)
    || !value.flights.every(isScheduledFlight)
  ) {
    throw new Error("The server returned an unexpected flight schedule.");
  }

  const optionalCursor = (key: string): string | null => {
    if (!(key in value)) {
      return null;
    }
    const cursor = value[key as keyof typeof value];
    if (cursor === null || typeof cursor === "string") {
      return cursor;
    }
    throw new Error("The server returned an invalid results page.");
  };

  return {
    flights: value.flights,
    nextCursor: optionalCursor("nextCursor"),
    nextFlightCursor: optionalCursor("nextFlightCursor"),
    nextConnectionsCursor: optionalCursor("nextConnectionsCursor"),
  };
}

function scheduledClock(value: string | null): string {
  if (!value) {
    return "—";
  }
  const match = value.match(/T(\d{2}:\d{2})/);
  return match?.[1] ?? "—";
}

function scheduledDate(value: string | null): string {
  const date = value?.slice(0, 10);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return "—";
  }
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

function isPastScheduledDeparture(
  departureUtc: string | null,
  departureLocal: string | null,
): boolean {
  const scheduledDeparture = departureUtc ? Date.parse(departureUtc) : Number.NaN;
  if (Number.isFinite(scheduledDeparture)) {
    return scheduledDeparture < Date.now();
  }
  if (!departureLocal) {
    return false;
  }

  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  const localNow = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return departureLocal < localNow;
}

function formatLayover(minutes: number | null): string {
  if (minutes === null) {
    return "Connection";
  }
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours > 0 ? `${hours}h ${String(remainder).padStart(2, "0")}m` : `${remainder}m`;
}

function formatDuration(minutes: number | null): string {
  if (minutes === null) {
    return "Not available";
  }
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours > 0 ? `${hours}h ${String(remainder).padStart(2, "0")}m` : `${remainder}m`;
}

function flightKey(flight: ScheduledFlight): string {
  return flight.id;
}

function compareFlights(left: ScheduledFlight, right: ScheduledFlight): number {
  return left.legs.length - right.legs.length
    || (left.departureLocal ?? "").localeCompare(right.departureLocal ?? "")
    || left.id.localeCompare(right.id);
}

function mergeFlights(existing: ScheduledFlight[], additions: ScheduledFlight[]): ScheduledFlight[] {
  const seen = new Set(existing.map(flightKey));
  return [
    ...existing,
    ...additions.filter((flight) => {
      if (seen.has(flightKey(flight))) {
        return false;
      }
      seen.add(flightKey(flight));
      return true;
    }),
  ].sort(compareFlights);
}

function connectionSelectionFrom(value: string): ConnectionSelection | null {
  if (value === "any" || value === "0" || value === "1") {
    return value;
  }
  return null;
}

export default function App() {
  const [activeModule, setActiveModule] = useState<Module>("anywhere");
  const [airport, setAirport] = useState("");
  const [destination, setDestination] = useState("");
  const [arrivalOrigin, setArrivalOrigin] = useState("");
  const [date, setDate] = useState(today);
  const [includeNextDay, setIncludeNextDay] = useState(false);
  const [connectionSelection, setConnectionSelection] = useState<ConnectionSelection>("any");
  const [searchMode, setSearchMode] = useState<SearchMode>("standard");
  const [flights, setFlights] = useState<ScheduledFlight[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [nextAirportCursor, setNextAirportCursor] = useState<string | null>(null);
  const [nextFlightCursor, setNextFlightCursor] = useState<string | null>(null);
  const [nextConnectionsCursor, setNextConnectionsCursor] = useState<string | null>(null);
  const [departAfter, setDepartAfter] = useState("");
  const [departBefore, setDepartBefore] = useState("");
  const [arriveAfter, setArriveAfter] = useState("");
  const [arriveBefore, setArriveBefore] = useState("");

  const selectedModule = modules.find((item) => item.id === activeModule)!;
  const direction: FlightDirection = activeModule === "arrivals" ? "Arrival" : "Departure";

  const hasMoreResults = activeModule === "there"
    ? Boolean(nextFlightCursor || nextConnectionsCursor)
    : Boolean(nextAirportCursor);
  const loadMoreCost = activeModule === "there" && nextFlightCursor && nextConnectionsCursor
    ? "up to 2 API calls"
    : "1 API call";

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSearched(false);
    setFlights([]);
    setNextAirportCursor(null);
    setNextFlightCursor(null);
    setNextConnectionsCursor(null);

    const normalizedAirport = airport.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(normalizedAirport)) {
      setError("Enter a 3-letter IATA airport code.");
      return;
    }
    if (activeModule === "there" && !/^[A-Z]{3}$/.test(destination.trim().toUpperCase())) {
      setError("Enter a 3-letter destination IATA code.");
      return;
    }
    if (activeModule === "arrivals" && arrivalOrigin.trim() && !/^[A-Z]{3}$/.test(arrivalOrigin.trim().toUpperCase())) {
      setError("Enter a 3-letter departure airport code.");
      return;
    }

    setLoading(true);
    try {
      const params = activeModule === "there"
        ? new URLSearchParams({
          origin: normalizedAirport,
          destination: destination.trim().toUpperCase(),
          date,
          includeNextDay: String(includeNextDay),
          connections: connectionSelection,
        })
        : new URLSearchParams({
          airport: normalizedAirport,
          date,
          direction,
          includeNextDay: String(includeNextDay),
        });
      if (activeModule === "arrivals" && arrivalOrigin.trim()) {
        params.set("departureAirport", arrivalOrigin.trim().toUpperCase());
      }
      addTimeFilters(params, departAfter, departBefore, arriveAfter, arriveBefore);
      const endpoint = activeModule === "there" ? "/api/itineraries" : "/api/airport-flights";
      let payload = await requestSearch(`${endpoint}?${params.toString()}`);
      let additionalPageError = "";
      if (activeModule === "there" && searchMode === "advanced" && connectionSelection !== "0") {
        let additionalPagesLoaded = 0;
        while (additionalPagesLoaded < 4 && payload.nextConnectionsCursor) {
          const nextPageParams = new URLSearchParams(params);
          nextPageParams.set("pagination", "true");
          nextPageParams.set("afterConnections", payload.nextConnectionsCursor);
          try {
            const nextPage = await requestSearch(`${endpoint}?${nextPageParams.toString()}`);
            payload = {
              ...nextPage,
              flights: mergeFlights(payload.flights, nextPage.flights),
              nextFlightCursor: payload.nextFlightCursor,
            };
            additionalPagesLoaded += 1;
          } catch (pageError) {
            additionalPageError = pageError instanceof Error
              ? `Advanced search loaded ${additionalPagesLoaded + 1} pages, but the next page could not be loaded: ${pageError.message}`
              : "Advanced search loaded partial results, but the next page could not be loaded.";
            break;
          }
        }
      } else if (activeModule !== "there" && payload.nextCursor) {
        const nextPageParams = new URLSearchParams(params);
        nextPageParams.set("after", payload.nextCursor);
        try {
          const nextPage = await requestSearch(`${endpoint}?${nextPageParams.toString()}`);
          payload = {
            ...nextPage,
            flights: mergeFlights(payload.flights, nextPage.flights),
          };
        } catch (pageError) {
          additionalPageError = pageError instanceof Error
            ? `The first page loaded, but the next page could not be loaded: ${pageError.message}`
            : "The first page loaded, but the next page could not be loaded.";
        }
      }
      setFlights(payload.flights);
      setNextAirportCursor(payload.nextCursor);
      setNextFlightCursor(payload.nextFlightCursor);
      setNextConnectionsCursor(payload.nextConnectionsCursor);
      setSearched(true);
      setError(additionalPageError);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "Could not load scheduled flights.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLoadMore() {
    setError("");
    setLoadingMore(true);
    try {
      const params = activeModule === "there"
        ? new URLSearchParams({
          origin: airport.trim().toUpperCase(),
          destination: destination.trim().toUpperCase(),
          date,
          includeNextDay: String(includeNextDay),
          connections: connectionSelection,
          pagination: "true",
        })
        : new URLSearchParams({
          airport: airport.trim().toUpperCase(),
          date,
          direction,
          includeNextDay: String(includeNextDay),
        });
      if (activeModule === "arrivals" && arrivalOrigin.trim()) {
        params.set("departureAirport", arrivalOrigin.trim().toUpperCase());
      }
      addTimeFilters(params, departAfter, departBefore, arriveAfter, arriveBefore);
      if (activeModule === "there") {
        if (nextFlightCursor) params.set("afterFlight", nextFlightCursor);
        if (nextConnectionsCursor) params.set("afterConnections", nextConnectionsCursor);
      } else if (nextAirportCursor) {
        params.set("after", nextAirportCursor);
      }

      const endpoint = activeModule === "there" ? "/api/itineraries" : "/api/airport-flights";
      const payload = await requestSearch(`${endpoint}?${params.toString()}`);
      setFlights((previous) => mergeFlights(previous, payload.flights));
      setNextAirportCursor(payload.nextCursor);
      setNextFlightCursor(payload.nextFlightCursor);
      setNextConnectionsCursor(payload.nextConnectionsCursor);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "Could not load more flights.");
    } finally {
      setLoadingMore(false);
    }
  }

  function chooseModule(module: Module) {
    setActiveModule(module);
    setFlights([]);
    setSearched(false);
    setError("");
    setNextAirportCursor(null);
    setNextFlightCursor(null);
    setNextConnectionsCursor(null);
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); chooseModule("anywhere"); }}>
          <span className="brand-mark">F</span>
          <span>flighter</span>
        </a>
      </header>

      <nav className="module-grid" aria-label="Flight search modules">
        {modules.map((item) => (
          <button
            type="button"
            className={`module-card ${activeModule === item.id ? "is-active" : ""}`}
            key={item.id}
            onClick={() => chooseModule(item.id)}
            aria-pressed={activeModule === item.id}
          >
            <span className="module-icon" aria-hidden="true">{item.icon}</span>
            <span className="module-copy">
              <span className="module-title">{item.title}</span>
              <span className="module-description">{item.description}</span>
            </span>
            <span className="module-arrow" aria-hidden="true">→</span>
          </button>
        ))}
      </nav>

      <section className="search-panel" aria-labelledby="search-title">
        <div className="panel-heading">
          <div>
            <div className="section-kicker">SCHEDULED FLIGHTS</div>
            <h2 id="search-title">{selectedModule.title}</h2>
          </div>
          <span className="local-time-label">TIMES SHOWN LOCALLY</span>
        </div>

        <form className="search-form" onSubmit={handleSearch}>
          <label className="field-group">
            <span>{activeModule === "arrivals" ? "Arrival airport" : "Departure airport"}</span>
            <input
              className="form-control"
              maxLength={3}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="e.g. MSP"
              value={airport}
              onChange={(event) => setAirport(event.target.value.toUpperCase())}
              aria-label={activeModule === "arrivals" ? "Arrival airport IATA code" : "Departure airport IATA code"}
              required
            />
            <small>3-letter IATA code</small>
          </label>

          {activeModule === "arrivals" && (
            <label className="field-group">
              <span>From (opt.)</span>
              <input
                className="form-control"
                maxLength={3}
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="e.g. EWR"
                value={arrivalOrigin}
                onChange={(event) => setArrivalOrigin(event.target.value.toUpperCase())}
                aria-label="Filter arrivals by departure airport IATA code"
              />
              <small>3-letter IATA code</small>
            </label>
          )}

          {activeModule === "there" && (
            <label className="field-group">
              <span>Destination</span>
              <input
                className="form-control"
                maxLength={3}
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="e.g. EWR"
                value={destination}
                onChange={(event) => setDestination(event.target.value.toUpperCase())}
                aria-label="Destination airport IATA code"
                required
              />
              <small>3-letter IATA code</small>
            </label>
          )}

          <label className="field-group">
            <span>Travel date</span>
            <input
              className="form-control"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
            />
            <small>Airport local</small>
          </label>

          <label className="field-group">
            <span>Date range</span>
            <span className="form-check">
              <input
                className="form-check-input"
                type="checkbox"
                checked={includeNextDay}
                onChange={(event) => setIncludeNextDay(event.target.checked)}
                aria-label="Include the day after the travel date"
              />
              <span className="form-check-label">Include next day</span>
            </span>
            <small>Off: selected date only</small>
          </label>

          {activeModule === "there" && (
            <label className="field-group">
              <span>Connections</span>
              <select
                className="form-select"
                value={connectionSelection}
                onChange={(event) => {
                  const selection = connectionSelectionFrom(event.target.value);
                  if (selection) setConnectionSelection(selection);
                }}
              >
                <option value="any">Nonstop or 1 connection</option>
                <option value="0">Nonstop only</option>
                <option value="1">1 connection only</option>
              </select>
              <small>Connection Options</small>
            </label>
          )}

          {activeModule === "there" && (
            <label className="field-group">
              <span>Search mode</span>
              <select
                className="form-select"
                value={searchMode}
                onChange={(event) => {
                  if (event.target.value === "standard" || event.target.value === "advanced") {
                    setSearchMode(event.target.value);
                  }
                }}
              >
                <option value="standard">Standard</option>
                <option value="advanced">Advanced (up to 5 pages)</option>
              </select>
              <small>Standard or Advanced</small>
            </label>
          )}

          <div className="time-search-fields" aria-label="Optional local time filters">
            <label className="field-group">
              <span>Depart after</span>
              <input className="form-control" type="time" lang="en-GB" value={departAfter} onChange={(event) => setDepartAfter(event.target.value)} />
              <small>Origin LT</small>
            </label>
            <label className="field-group">
              <span>Depart before</span>
              <input className="form-control" type="time" lang="en-GB" value={departBefore} onChange={(event) => setDepartBefore(event.target.value)} />
              <small>Origin LT</small>
            </label>
            <label className="field-group">
              <span>Arrive after</span>
              <input className="form-control" type="time" lang="en-GB" value={arriveAfter} onChange={(event) => setArriveAfter(event.target.value)} />
              <small>Destination LT</small>
            </label>
            <label className="field-group">
              <span>Arrive before</span>
              <input className="form-control" type="time" lang="en-GB" value={arriveBefore} onChange={(event) => setArriveBefore(event.target.value)} />
              <small>Destination LT</small>
            </label>
          </div>

          <button className="btn btn-search" type="submit" disabled={loading}>
            {loading ? <><span className="spinner-border spinner-border-sm me-2" role="status" />Searching</> : <>Search flights <span aria-hidden="true">→</span></>}
          </button>
          {activeModule !== "there" && (
            <p className="search-cost-note">Initial search uses up to 2 API calls to load a second page when available.</p>
          )}
          {activeModule === "there" && searchMode === "advanced" && connectionSelection !== "0" && (
            <p className="search-cost-note">Advanced search loads up to 5 Connections pages and may use up to 4 extra API calls.</p>
          )}
        </form>

        {error && <div className="alert alert-danger search-alert" role="alert">{error}</div>}

        {searched && (
          <div className="results-section">
            <div className="results-heading">
              <div>
                <div className="section-kicker">FLIGHT SCHEDULE</div>
                <h3>{flights.length} {flights.length === 1 ? "flight" : "flights"}</h3>
                <p>
                  {activeModule === "there"
                    ? `${airport.toUpperCase()} to ${destination.toUpperCase()}`
                    : activeModule === "arrivals"
                      ? `${airport.toUpperCase()} arrivals${arrivalOrigin.trim() ? ` from ${arrivalOrigin.toUpperCase()}` : ""}`
                      : `${airport.toUpperCase()} · Departures`}
                  {" · "}{date}{includeNextDay ? " + next day" : ""}
                </p>
              </div>
            </div>

            {flights.length === 0 ? (
              <div className="empty-state">
                <span aria-hidden="true">⌁</span>
                <strong>No scheduled flights found</strong>
                <p>Try another date or airport code, or adjust the optional local-time filters.</p>
              </div>
            ) : (
              <div className="flight-list">
                {flights.map((flight) => {
                  const pastScheduled = (activeModule === "anywhere" || activeModule === "there")
                    && isPastScheduledDeparture(
                      flight.departureUtc,
                      flight.departureLocal,
                    );
                  return (
                  <article className={`flight-row ${pastScheduled ? "is-past-scheduled" : ""}`} key={flight.id}>
                    <div className="flight-identity">
                      <span className="airline-badge">{flight.airlineCode}</span>
                      <span className="flight-identity-copy">
                        <strong>{flight.number}</strong>
                        <small>{flight.airline}</small>
                        {flight.operatedBy && (
                          <small className="operator-label">Operated by {flight.operatedBy}</small>
                        )}
                      </span>
                      {pastScheduled && (
                        <span className="past-schedule-flag" aria-label="Past scheduled departure">Past SKD</span>
                      )}
                    </div>
                    <div className="flight-route">
                      <span className="route-point">
                        <strong>{scheduledClock(flight.departureLocal)}</strong>
                        <small>{flight.originCode}</small>
                        <small className="route-date">{scheduledDate(flight.departureLocal)}</small>
                      </span>
                      <span className="route-line" aria-hidden="true">
                        {flight.legs.length > 1 ? (
                          <span className="connection-stop-label">
                            <strong>{flight.connectionAirport ?? flight.legs[0]?.destinationCode ?? "—"}</strong>
                            <small>{formatLayover(flight.connectionMinutes)}</small>
                          </span>
                        ) : (
                          <span>
                            {flight.stopoverAirports.length > 0
                              ? `via ${flight.stopoverAirports.join(" · ")}`
                              : flight.stops && flight.stops > 0
                                ? `${flight.stops} intermediate ${flight.stops === 1 ? "stop" : "stops"}`
                                : "Nonstop"}
                          </span>
                        )}
                      </span>
                      <span className="route-point route-destination">
                        <strong>{scheduledClock(flight.arrivalLocal)}</strong>
                        <small>{flight.destinationCode}</small>
                        <small className="route-date">{scheduledDate(flight.arrivalLocal)}</small>
                      </span>
                    </div>
                    <div className="airport-names">
                      <span title={`${flight.originCity} ${flight.originName}`.trim()}>
                        {flight.originCity ? `${flight.originCity} · ` : ""}{flight.originName}
                      </span>
                      <span title={`${flight.destinationCity} ${flight.destinationName}`.trim()}>
                        {flight.destinationCity ? `${flight.destinationCity} · ` : ""}{flight.destinationName}
                      </span>
                    </div>
                    <div className="flight-duration">
                      <span>Block <strong>{formatDuration(flight.blockMinutes)}</strong></span>
                      {flight.legs.length > 1 && (
                        <span>Total <strong>{formatDuration(flight.totalMinutes)}</strong></span>
                      )}
                    </div>
                    {flight.legs.length > 1 && (
                      <div className="connection-detail">
                        <span className="connection-legs">
                          {flight.legs.map((leg) => (
                            <span key={leg.id}>
                              {leg.number} · {formatDuration(leg.blockMinutes)}
                              {leg.operatedBy ? ` · operated by ${leg.operatedBy}` : ""}
                            </span>
                          ))}
                        </span>
                      </div>
                    )}
                  </article>
                  );
                })}
              </div>
            )}
            {hasMoreResults && (
              <button
                className="btn btn-load-more"
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
              >
                {loadingMore
                  ? <><span className="spinner-border spinner-border-sm me-2" role="status" />Loading</>
                  : `Query 10 more flights (Costs ${loadMoreCost})`}
              </button>
            )}
          </div>
        )}
      </section>

      <footer className="page-footer">

      </footer>
    </main>
  );
}

function addTimeFilters(
  params: URLSearchParams,
  departAfter: string,
  departBefore: string,
  arriveAfter: string,
  arriveBefore: string,
): void {
  if (departAfter) params.set("departAfter", departAfter);
  if (departBefore) params.set("departBefore", departBefore);
  if (arriveAfter) params.set("arriveAfter", arriveAfter);
  if (arriveBefore) params.set("arriveBefore", arriveBefore);
}

async function requestSearch(url: string): Promise<SearchPayload> {
  const request = (password: string | null) => fetch(`${apiBaseUrl}${url}`, password
    ? { headers: { Authorization: `Bearer ${password}` } }
    : undefined);
  if (apiBaseUrl && !apiPassword) {
    apiPassword = window.prompt("Enter your Flighter access password") || null;
    if (!apiPassword) {
      throw new Error("An access password is required to search.");
    }
  }

  let response = await request(apiPassword);
  if (apiBaseUrl && response.status === 401) {
    apiPassword = window.prompt("The access password was rejected. Please try again.") || null;
    if (!apiPassword) {
      throw new Error("An access password is required to search.");
    }
    response = await request(apiPassword);
  }

  const payload: unknown = await response.json();
  if (!response.ok) {
    const message = typeof payload === "object" && payload !== null && "error" in payload
      ? String(payload.error)
      : "Could not load scheduled flights.";
    throw new Error(message);
  }
  return readSearchPayload(payload);
}
