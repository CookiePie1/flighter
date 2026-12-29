import { enrichAirportInformation } from "../server/airports";
import { searchAirportFlights, searchItineraries } from "../server/oag";
import {
  OagApiError,
  parseFlightSearch,
  parseItinerarySearch,
  SearchValidationError,
} from "../server/types";

interface Env {
  ALLOWED_ORIGIN: string;
  APP_PASSWORD?: string;
  OAG_CONNECTIONS_API_KEY?: string;
  OAG_FLIGHT_INFO_API_KEY?: string;
}

const apiPaths = new Set(["/api/airport-flights", "/api/itineraries"]);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!apiPaths.has(url.pathname)) {
      return new Response("Not found", { status: 404 });
    }

    const origin = request.headers.get("Origin") ?? "";
    if (origin !== env.ALLOWED_ORIGIN) {
      return jsonResponse({ error: "Origin is not allowed." }, 403, origin, env.ALLOWED_ORIGIN);
    }

    const headers = corsHeaders(origin);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "GET") {
      return jsonResponse({ error: "Method not allowed." }, 405, origin, env.ALLOWED_ORIGIN);
    }
    if (!env.APP_PASSWORD) {
      return jsonResponse({ error: "The app access password is not configured." }, 503, origin, env.ALLOWED_ORIGIN);
    }
    if (request.headers.get("Authorization") !== `Bearer ${env.APP_PASSWORD}`) {
      return jsonResponse({ error: "Incorrect app access password." }, 401, origin, env.ALLOWED_ORIGIN);
    }

    try {
      const query = Object.fromEntries(url.searchParams.entries());
      if (url.pathname === "/api/airport-flights") {
        const search = parseFlightSearch(query);
        const page = await searchAirportFlights(search, env.OAG_FLIGHT_INFO_API_KEY);
        return jsonResponse({
          ...page,
          flights: enrichAirportInformation(page.flights),
        }, 200, origin, env.ALLOWED_ORIGIN);
      }

      const search = parseItinerarySearch(query);
      const page = await searchItineraries(
        search,
        env.OAG_FLIGHT_INFO_API_KEY,
        env.OAG_CONNECTIONS_API_KEY,
      );
      return jsonResponse({
        ...page,
        flights: enrichAirportInformation(page.flights),
      }, 200, origin, env.ALLOWED_ORIGIN);
    } catch (error) {
      if (error instanceof SearchValidationError) {
        return jsonResponse({ error: error.message }, 400, origin, env.ALLOWED_ORIGIN);
      }
      if (error instanceof OagApiError) {
        return jsonResponse({ error: error.message }, error.status, origin, env.ALLOWED_ORIGIN);
      }

      console.error("Unexpected Worker request error:", error);
      return jsonResponse(
        { error: "Unexpected server error. Check the Cloudflare Worker log for details." },
        500,
        origin,
        env.ALLOWED_ORIGIN,
      );
    }
  },
};

function corsHeaders(origin: string): Headers {
  return new Headers({
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  });
}

function jsonResponse(
  body: unknown,
  status: number,
  origin: string,
  allowedOrigin: string,
): Response {
  const headers = new Headers({ "Content-Type": "application/json; charset=utf-8" });
  if (origin === allowedOrigin) {
    corsHeaders(origin).forEach((value, key) => headers.set(key, value));
  }
  return new Response(JSON.stringify(body), { status, headers });
}
