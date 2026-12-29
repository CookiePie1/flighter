import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { FlightDirection, ScheduledFlight } from "../server/types";

type Module = "anywhere" | "there" | "arrivals";

const modules: { id: Module; title: string; description: string; icon: string }[] = [
  { id: "anywhere", title: "Go anywhere", description: "See scheduled departures from an airport.", icon: "↗" },
  { id: "there", title: "Get me there", description: "Look for a nonstop scheduled flight.", icon: "⇢" },
  { id: "arrivals", title: "Airport arrivals", description: "See scheduled arrivals into an airport.", icon: "↙" },
];

const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

function isScheduledFlight(value: unknown): value is ScheduledFlight {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const flight = value as Record<string, unknown>;
  return typeof flight.number === "string"
    && typeof flight.airline === "string"
    && (typeof flight.airlineCode === "string" || flight.airlineCode === null)
    && typeof flight.originCode === "string"
    && typeof flight.originName === "string"
    && typeof flight.destinationCode === "string"
    && typeof flight.destinationName === "string"
    && (typeof flight.departureLocal === "string" || flight.departureLocal === null)
    && (typeof flight.arrivalLocal === "string" || flight.arrivalLocal === null);
}

function scheduledClock(value: string | null): string {
  if (!value) {
    return "—";
  }
  const match = value.match(/T(\d{2}:\d{2})/);
  return match?.[1] ?? "—";
}

export default function App() {
  const [activeModule, setActiveModule] = useState<Module>("anywhere");
  const [airport, setAirport] = useState("");
  const [destination, setDestination] = useState("");
  const [date, setDate] = useState(today);
  const [flights, setFlights] = useState<ScheduledFlight[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [airlineFilter, setAirlineFilter] = useState("");
  const [departAfter, setDepartAfter] = useState("");
  const [departBefore, setDepartBefore] = useState("");
  const [arriveAfter, setArriveAfter] = useState("");
  const [arriveBefore, setArriveBefore] = useState("");

  const selectedModule = modules.find((item) => item.id === activeModule)!;
  const direction: FlightDirection = activeModule === "arrivals" ? "Arrival" : "Departure";
  const airlines = useMemo(
    () => [...new Set(flights.map((flight) => flight.airline))].sort((a, b) => a.localeCompare(b)),
    [flights],
  );

  const visibleFlights = useMemo(() => flights.filter((flight) => {
    const departure = scheduledClock(flight.departureLocal);
    const arrival = scheduledClock(flight.arrivalLocal);
    if (airlineFilter && flight.airline !== airlineFilter) return false;
    if (departAfter && departure < departAfter) return false;
    if (departBefore && departure > departBefore) return false;
    if (arriveAfter && arrival < arriveAfter) return false;
    if (arriveBefore && arrival > arriveBefore) return false;
    if (activeModule === "there" && flight.destinationCode.toUpperCase() !== destination.trim().toUpperCase()) return false;
    return true;
  }), [activeModule, airlineFilter, arriveAfter, arriveBefore, departAfter, departBefore, destination, flights]);

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSearched(false);
    setFlights([]);
    setAirlineFilter("");

    const normalizedAirport = airport.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(normalizedAirport)) {
      setError("Enter a 3-letter IATA airport code.");
      return;
    }
    if (activeModule === "there" && !/^[A-Z]{3}$/.test(destination.trim().toUpperCase())) {
      setError("Enter a 3-letter destination IATA code.");
      return;
    }

    setLoading(true);
    try {
      const params = new URLSearchParams({
        airport: normalizedAirport,
        date,
        direction,
      });
      const response = await fetch(`/api/airport-flights?${params.toString()}`);
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "error" in payload
          ? String(payload.error)
          : "Could not load scheduled flights.";
        throw new Error(message);
      }
      if (
        typeof payload !== "object"
        || payload === null
        || !("flights" in payload)
        || !Array.isArray(payload.flights)
        || !payload.flights.every(isScheduledFlight)
      ) {
        throw new Error("The server returned an unexpected flight schedule.");
      }
      setFlights(payload.flights);
      setSearched(true);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "Could not load scheduled flights.");
    } finally {
      setLoading(false);
    }
  }

  function chooseModule(module: Module) {
    setActiveModule(module);
    setFlights([]);
    setSearched(false);
    setError("");
    setAirlineFilter("");
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); chooseModule("anywhere"); }}>
          <span className="brand-mark">F</span>
          <span>flighter</span>
        </a>
        <span className="topbar-note">SCHEDULE SEARCH <span className="status-dot" /> PERSONAL TRIP PLANNING</span>
      </header>

      <section className="hero">
        <div className="hero-eyebrow">YOUR NEXT ROUTE STARTS HERE</div>
        <h1>Find the flight.<br /><span>Make the connection.</span></h1>
        <p>Explore published flight schedules for your next non-rev trip.</p>
        <div className="schedule-note">
          <span aria-hidden="true">ⓘ</span>
          <span>Scheduled times only. Confirm operating details and non-rev availability through your airline.</span>
        </div>
      </section>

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
              placeholder="e.g. DFW"
              value={airport}
              onChange={(event) => setAirport(event.target.value.toUpperCase())}
              aria-label={activeModule === "arrivals" ? "Arrival airport IATA code" : "Departure airport IATA code"}
              required
            />
            <small>3-letter IATA code</small>
          </label>

          {activeModule === "there" && (
            <label className="field-group">
              <span>Destination</span>
              <input
                className="form-control"
                maxLength={3}
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="e.g. LAX"
                value={destination}
                onChange={(event) => setDestination(event.target.value.toUpperCase())}
                aria-label="Destination airport IATA code"
                required
              />
              <small>Nonstop flights in this first version</small>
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
            <small>Airport local date</small>
          </label>

          <button className="btn btn-search" type="submit" disabled={loading}>
            {loading ? <><span className="spinner-border spinner-border-sm me-2" role="status" />Searching</> : <>Search flights <span aria-hidden="true">→</span></>}
          </button>
        </form>

        {error && <div className="alert alert-danger search-alert" role="alert">{error}</div>}

        {searched && (
          <div className="results-section">
            <div className="results-heading">
              <div>
                <div className="section-kicker">FLIGHT SCHEDULE</div>
                <h3>{visibleFlights.length} {visibleFlights.length === 1 ? "flight" : "flights"}</h3>
                <p>{airport.toUpperCase()} · {date} · {activeModule === "arrivals" ? "Arrivals" : "Departures"}</p>
              </div>
              {flights.length > 0 && (
                <label className="airline-filter">
                  <span>Airline</span>
                  <select className="form-select" value={airlineFilter} onChange={(event) => setAirlineFilter(event.target.value)}>
                    <option value="">All airlines</option>
                    {airlines.map((airline) => <option key={airline} value={airline}>{airline}</option>)}
                  </select>
                </label>
              )}
            </div>

            {flights.length > 0 && (
              <div className="time-filters" aria-label="Local time filters">
                <label><span>Depart after</span><input type="time" value={departAfter} onChange={(event) => setDepartAfter(event.target.value)} /></label>
                <label><span>Depart before</span><input type="time" value={departBefore} onChange={(event) => setDepartBefore(event.target.value)} /></label>
                <label><span>Arrive after</span><input type="time" value={arriveAfter} onChange={(event) => setArriveAfter(event.target.value)} /></label>
                <label><span>Arrive before</span><input type="time" value={arriveBefore} onChange={(event) => setArriveBefore(event.target.value)} /></label>
              </div>
            )}

            {visibleFlights.length === 0 ? (
              <div className="empty-state">
                <span aria-hidden="true">⌁</span>
                <strong>{flights.length === 0 ? "No scheduled flights found" : "No flights match these filters"}</strong>
                <p>{flights.length === 0 ? "Try another date or airport code. Schedule coverage varies by airport." : "Adjust or clear your airline and time filters."}</p>
              </div>
            ) : (
              <div className="flight-list">
                {visibleFlights.map((flight, index) => (
                  <article className="flight-row" key={`${flight.number}-${flight.departureLocal}-${index}`}>
                    <div className="flight-identity">
                      <span className="airline-badge">{flight.airlineCode ?? "FL"}</span>
                      <span><strong>{flight.number}</strong><small>{flight.airline}</small></span>
                    </div>
                    <div className="flight-route">
                      <span className="route-point">
                        <strong>{scheduledClock(flight.departureLocal)}</strong>
                        <small>{flight.originCode}</small>
                      </span>
                      <span className="route-line" aria-hidden="true"><span>✈</span></span>
                      <span className="route-point route-destination">
                        <strong>{scheduledClock(flight.arrivalLocal)}</strong>
                        <small>{flight.destinationCode}</small>
                      </span>
                    </div>
                    <div className="airport-names">
                      <span title={flight.originName}>{flight.originName}</span>
                      <span title={flight.destinationName}>{flight.destinationName}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <footer className="page-footer">
        <span>FLIGHT DATA BY AERODATABOX</span>
        <span>Schedules may change. Always verify with the airline.</span>
      </footer>
    </main>
  );
}
