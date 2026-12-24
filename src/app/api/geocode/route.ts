import { NextResponse, type NextRequest } from "next/server";

interface NominatimAddress {
  house_number?: string;
  building?: string;
  amenity?: string;
  road?: string;
  neighbourhood?: string;
  residential?: string;
  quarter?: string;
  suburb?: string;
  city_district?: string;
  hamlet?: string;
  village?: string;
  town?: string;
  city?: string;
  county?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
  country?: string;
}

interface NominatimResult {
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: NominatimAddress;
}

interface GoogleAddressComponent {
  long_name: string;
  short_name: string;
  types: string[];
}

interface GoogleGeocodeResult {
  formatted_address?: string;
  geometry?: { location?: { lat: number; lng: number } };
  address_components?: GoogleAddressComponent[];
}

interface IndiaPostOffice {
  Name: string;
  District: string;
  State: string;
  Country: string;
  Pincode: string;
  Block?: string;
}

export interface NormalizedLocation {
  provider: "google" | "osm";
  displayName: string;
  area: string;
  village: string;
  city: string;
  district: string;
  state: string;
  postalCode: string;
  country: string;
  localities: string[];
  lat?: number;
  lng?: number;
}

function uniqueNonEmpty(values: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of values) {
    const trimmed = val?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function normalizeGoogle(result: GoogleGeocodeResult): NormalizedLocation {
  const comps = result.address_components ?? [];
  const get = (...types: string[]) =>
    comps.find((c) => types.some((t) => c.types.includes(t)))?.long_name ?? "";
  const getAll = (...types: string[]) =>
    comps
      .filter((c) => types.some((t) => c.types.includes(t)))
      .map((c) => c.long_name);

  const areaParts = uniqueNonEmpty([
    get("premise", "subpremise"),
    get("street_number"),
    get("route"),
    ...getAll(
      "neighborhood",
      "sublocality_level_3",
      "sublocality_level_2",
      "sublocality_level_1",
      "sublocality"
    ),
  ]);

  const city = get("locality", "administrative_area_level_3");
  const district = get("administrative_area_level_3", "administrative_area_level_2");
  const state = get("administrative_area_level_1");
  const postalCode = get("postal_code");
  const country = get("country") || "India";

  return {
    provider: "google",
    displayName: result.formatted_address ?? "",
    area: areaParts.join(", "),
    village: get("sublocality_level_2", "sublocality_level_1", "neighborhood"),
    city: city || district,
    district,
    state,
    postalCode,
    country,
    localities: areaParts,
    lat: result.geometry?.location?.lat,
    lng: result.geometry?.location?.lng,
  };
}

function normalizeNominatim(data: NominatimResult): NormalizedLocation {
  const a = data.address ?? {};

  const areaParts = uniqueNonEmpty([
    a.house_number,
    a.building,
    a.amenity,
    a.road,
    a.neighbourhood,
    a.residential,
    a.quarter,
    a.suburb,
    a.village,
    a.hamlet,
  ]);

  const city =
    a.city || a.town || a.village || a.state_district || a.county || a.city_district || "";
  const district = a.state_district || a.county || a.city_district || "";
  const village = a.village || a.hamlet || a.suburb || "";

  return {
    provider: "osm",
    displayName: data.display_name ?? "",
    area: areaParts.join(", "),
    village,
    city,
    district,
    state: a.state ?? "",
    postalCode: a.postcode ?? "",
    country: a.country ?? "India",
    localities: areaParts,
    lat: data.lat ? Number(data.lat) : undefined,
    lng: data.lon ? Number(data.lon) : undefined,
  };
}

async function fetchIndiaPostOffices(pincode: string): Promise<IndiaPostOffice[]> {
  if (!/^\d{6}$/.test(pincode)) return [];
  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      Status?: string;
      PostOffice?: IndiaPostOffice[];
    }>;
    if (data?.[0]?.Status === "Success" && Array.isArray(data[0].PostOffice)) {
      return data[0].PostOffice;
    }
    return [];
  } catch {
    return [];
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const lat = searchParams.get("lat");
  const lng = searchParams.get("lng");
  const query = searchParams.get("q");
  const googleKey =
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  const osmHeaders = {
    "User-Agent": "Cartivo-MultiVendor-Marketplace/1.0 (https://cartivo.local)",
    "Accept-Language": "en",
  };

  try {
    // =========================================================
    // 1. REVERSE GEOCODE (lat, lng -> structured address)
    // =========================================================
    if (lat && lng) {
      // Tier 1: Google Maps Geocoding API (exact Flipkart-level precision)
      if (googleKey) {
        const gUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
          lat
        )},${encodeURIComponent(lng)}&key=${encodeURIComponent(googleKey)}`;
        const gRes = await fetch(gUrl, { next: { revalidate: 0 } });
        if (gRes.ok) {
          const gData = (await gRes.json()) as {
            status?: string;
            results?: GoogleGeocodeResult[];
          };
          if (gData.status === "OK" && gData.results && gData.results.length > 0) {
            return NextResponse.json({
              result: normalizeGoogle(gData.results[0]),
            });
          }
        }
      }

      // Tier 2: OpenStreetMap Nominatim + India Post PIN Code enrichment
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}&addressdetails=1&zoom=18`;
      const res = await fetch(url, { headers: osmHeaders, next: { revalidate: 0 } });
      if (!res.ok) {
        return NextResponse.json(
          { error: "Unable to fetch address for this location." },
          { status: 502 }
        );
      }

      const normalized = normalizeNominatim((await res.json()) as NominatimResult);

      // Enrich Indian 6-digit PIN codes with exact Post Office localities
      if (
        normalized.country.toLowerCase().includes("india") &&
        /^\d{6}$/.test(normalized.postalCode)
      ) {
        const postOffices = await fetchIndiaPostOffices(normalized.postalCode);
        if (postOffices.length > 0) {
          const poNames = postOffices.map((po) => po.Name);
          normalized.localities = uniqueNonEmpty([
            ...normalized.localities,
            ...poNames,
          ]);
          if (!normalized.district && postOffices[0].District) {
            normalized.district = postOffices[0].District;
          }
          if (!normalized.state && postOffices[0].State) {
            normalized.state = postOffices[0].State;
          }
        }
      }

      return NextResponse.json({ result: normalized });
    }

    // =========================================================
    // 2. FORWARD SEARCH (text / PIN code -> matching locations)
    // =========================================================
    if (query && query.trim().length >= 2) {
      const q = query.trim();

      // Tier 1: Google Maps Geocoding API
      if (googleKey) {
        const gUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
          q
        )}&region=in&key=${encodeURIComponent(googleKey)}`;
        const gRes = await fetch(gUrl, { next: { revalidate: 0 } });
        if (gRes.ok) {
          const gData = (await gRes.json()) as {
            status?: string;
            results?: GoogleGeocodeResult[];
          };
          if (gData.status === "OK" && Array.isArray(gData.results)) {
            return NextResponse.json({
              results: gData.results.slice(0, 5).map(normalizeGoogle),
            });
          }
        }
      }

      // Tier 2: OpenStreetMap Nominatim + India Post PIN fallback
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
        q
      )}&addressdetails=1&limit=5`;
      const res = await fetch(url, { headers: osmHeaders, next: { revalidate: 0 } });
      const list = res.ok ? ((await res.json()) as NominatimResult[]) : [];
      const results = (Array.isArray(list) ? list : []).map(normalizeNominatim);

      // If user searched a 6-digit Indian PIN code, include exact Post Office localities
      const pinMatch = q.match(/\b(\d{6})\b/);
      if (pinMatch) {
        const postOffices = await fetchIndiaPostOffices(pinMatch[1]);
        if (postOffices.length > 0 && results.length > 0) {
          results[0].localities = uniqueNonEmpty([
            ...results[0].localities,
            ...postOffices.map((po) => po.Name),
          ]);
        }
      }

      return NextResponse.json({ results });
    }

    return NextResponse.json(
      { error: "Provide either lat/lng or q parameter." },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Geocoding request failed.",
      },
      { status: 500 }
    );
  }
}
