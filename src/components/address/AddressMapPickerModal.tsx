"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  Building2,
  Home,
  Info,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";
import type { Address } from "@/types";

const LeafletMapCanvas = dynamic(
  () => import("@/components/address/LeafletMapCanvas"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-slate-100 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-700" />
        Loading interactive map...
      </div>
    ),
  }
);

interface GeocodedLocation {
  provider?: "google" | "osm";
  displayName: string;
  area: string;
  village: string;
  city: string;
  district: string;
  state: string;
  postalCode: string;
  country: string;
  localities?: string[];
  lat?: number;
  lng?: number;
}

interface AddressMapPickerModalProps {
  open: boolean;
  editingAddress?: Address | null;
  defaultFullName?: string;
  defaultPhone?: string;
  onClose: () => void;
  onSave: (address: Omit<Address, "id">) => void;
}

// Default center: Ajmer, India
const DEFAULT_COORDS = { lat: 26.4499, lng: 74.6399 };

export function AddressMapPickerModal({
  open,
  editingAddress = null,
  defaultFullName = "",
  defaultPhone = "",
  onClose,
  onSave,
}: AddressMapPickerModalProps) {
  const { showToast } = useToast();

  // Step 1: pick on map ("Where do you want us to deliver?")
  // Step 2: enter house no., landmark, name, phone, Home/Work ("Deliver To")
  const [panelStep, setPanelStep] = useState<"map" | "details">("map");

  const [coords, setCoords] = useState(DEFAULT_COORDS);
  const [locating, setLocating] = useState(false);
  const [resolving, setResolving] = useState(false);

  // Search box over map
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GeocodedLocation[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Auto-filled fields from map reverse geocode
  const [area, setArea] = useState("");
  const [village, setVillage] = useState("");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [stateName, setStateName] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [country, setCountry] = useState("India");
  const [localities, setLocalities] = useState<string[]>([]);
  const [provider, setProvider] = useState<"google" | "osm">("osm");

  // Editable detail fields (Step 2)
  const [houseNo, setHouseNo] = useState("");
  const [landmark, setLandmark] = useState("");
  const [fullName, setFullName] = useState(defaultFullName);
  const [phone, setPhone] = useState(defaultPhone);
  const [altPhone, setAltPhone] = useState("");
  const [labelType, setLabelType] = useState<"Home" | "Work">("Home");
  const [editRegionOpen, setEditRegionOpen] = useState(false);
  const [error, setError] = useState("");

  const reverseTimerRef = useRef<number | null>(null);

  const reverseGeocode = useCallback(async (lat: number, lng: number) => {
    setResolving(true);
    try {
      const res = await fetch(
        `/api/geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
      );
      if (!res.ok) return;
      const data = (await res.json()) as { result?: GeocodedLocation };
      if (data.result) {
        const r = data.result;
        setArea(r.area || "");
        setVillage(r.village || "");
        setCity(r.city || "");
        setDistrict(r.district || "");
        setStateName(r.state || "");
        setPostalCode(r.postalCode || "");
        setCountry(r.country || "India");
        setLocalities(r.localities ?? []);
        if (r.provider) setProvider(r.provider);
      }
    } catch {
      // Allow manual fallback if geocoding fails
    } finally {
      setResolving(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setError("");
    setEditRegionOpen(false);
    if (editingAddress) {
      setPanelStep("details");
      setHouseNo(editingAddress.street);
      setLandmark("");
      setArea("");
      setVillage("");
      setCity(editingAddress.city);
      setDistrict(editingAddress.city);
      setStateName(editingAddress.state);
      setPostalCode(editingAddress.postalCode);
      setCountry(editingAddress.country || "India");
      setFullName(editingAddress.fullName);
      setPhone(editingAddress.phone);
      setAltPhone("");
      setLabelType(
        editingAddress.label.toLowerCase() === "work" ? "Work" : "Home"
      );
      setLocalities([]);
    } else {
      setPanelStep("map");
      setHouseNo("");
      setLandmark("");
      setAltPhone("");
      setFullName(defaultFullName);
      setPhone(defaultPhone);
      setLabelType("Home");
      reverseGeocode(coords.lat, coords.lng);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingAddress]);

  const handlePinMoveEnd = useCallback(
    (lat: number, lng: number) => {
      setCoords({ lat, lng });
      if (reverseTimerRef.current) {
        window.clearTimeout(reverseTimerRef.current);
      }
      reverseTimerRef.current = window.setTimeout(() => {
        reverseGeocode(lat, lng);
      }, 450);
    },
    [reverseGeocode]
  );

  const handleUseCurrentLocation = (advanceToDetails = true) => {
    if (typeof window !== "undefined" && !window.isSecureContext) {
      showToast(
        "GPS requires HTTPS on mobile browsers. Drag the pin or search your area / PIN code above.",
        "info"
      );
      return;
    }
    if (!navigator.geolocation) {
      showToast("Geolocation is not supported in your browser.", "info");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCoords(next);
        await reverseGeocode(next.lat, next.lng);
        setLocating(false);
        if (advanceToDetails) setPanelStep("details");
        showToast("Current location pinned on map");
      },
      (geoErr) => {
        setLocating(false);
        if (geoErr.code === geoErr.TIMEOUT) {
          showToast("GPS timed out. Try searching your area or PIN code above.", "info");
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          showToast("Turn on phone GPS/Location, or drag the pin on the map.", "info");
        } else {
          showToast(
            "Location permission blocked. Allow Location in browser settings, or drag the pin / search above.",
            "info"
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { results?: GeocodedLocation[] };
      setSearchResults(data.results ?? []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handlePickSearchResult = (loc: GeocodedLocation) => {
    setSearchResults([]);
    setSearchQuery(loc.displayName);
    if (loc.lat !== undefined && loc.lng !== undefined) {
      setCoords({ lat: loc.lat, lng: loc.lng });
    }
    setArea(loc.area || "");
    setVillage(loc.village || "");
    setCity(loc.city || "");
    setDistrict(loc.district || "");
    setStateName(loc.state || "");
    setPostalCode(loc.postalCode || "");
    setCountry(loc.country || "India");
    setLocalities(loc.localities ?? []);
    if (loc.provider) setProvider(loc.provider);
    setPanelStep("details");
  };

  const handleSaveAddress = (e: FormEvent) => {
    e.preventDefault();
    if (!houseNo.trim()) {
      setError("Please enter your flat, house, or building name.");
      return;
    }
    if (!fullName.trim()) {
      setError("Please enter your full name.");
      return;
    }
    if (!phone.trim() || phone.replace(/\D/g, "").length < 10) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }

    setError("");
    const streetParts = [
      houseNo.trim(),
      landmark.trim() ? `Near ${landmark.trim()}` : "",
      area.trim(),
      village && !area.toLowerCase().includes(village.toLowerCase())
        ? village.trim()
        : "",
    ].filter(Boolean);

    const cityLine = city.trim() || district.trim() || "Unknown City";
    const phoneDisplay = altPhone.trim()
      ? `${phone.trim()} (Alt: ${altPhone.trim()})`
      : phone.trim();

    onSave({
      label: labelType.toUpperCase(),
      fullName: fullName.trim(),
      street: streetParts.join(", "),
      city: cityLine,
      state: stateName.trim() || district.trim() || "",
      postalCode: postalCode.trim(),
      country: country.trim() || "India",
      phone: phoneDisplay,
      isDefault: true,
    });

    // Reset form for next use
    setHouseNo("");
    setLandmark("");
    setAltPhone("");
    onClose();
  };

  if (!open) return null;

  const summaryLineTop = [area, village && !area.includes(village) ? village : ""]
    .filter(Boolean)
    .join(", ");
  const summaryLineBottom = [
    city || district,
    district && district !== city ? district : "",
    stateName,
    postalCode,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:p-4">
      <div className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-[680px] sm:max-h-[92vh] sm:max-w-5xl sm:rounded-2xl">
        {/* Top Modal Header (Matches screenshots!) */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (panelStep === "details") setPanelStep("map");
                else onClose();
              }}
              aria-label="Back"
              className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h2 className="text-base font-bold text-slate-950 sm:text-lg">
              {editingAddress ? "Edit address" : "Add new address"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Main Split Content */}
        <div className="flex flex-1 flex-col overflow-hidden lg:flex-row">
          {/* LEFT: INTERACTIVE MAP */}
          <div className="relative h-[42vh] min-h-[260px] w-full shrink-0 lg:h-full lg:flex-1">
            {/* Floating Search Bar on Map */}
            <div className="absolute top-3 right-3 left-14 z-[460] max-w-md">
              <form onSubmit={handleSearchSubmit} className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search village, area, city or PIN code..."
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white pr-10 pl-9 text-sm text-slate-950 shadow-md placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                />
                {searching && (
                  <Loader2 className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 animate-spin text-blue-700" />
                )}
              </form>

              {searchResults.length > 0 && (
                <ul className="mt-1.5 max-h-60 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-xl">
                  {searchResults.map((res, idx) => (
                    <li key={`${res.displayName}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => handlePickSearchResult(res)}
                        className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left hover:bg-slate-50"
                      >
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                        <span className="line-clamp-2 text-xs text-slate-700">
                          {res.displayName}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <LeafletMapCanvas
              center={coords}
              onPinMoveEnd={handlePinMoveEnd}
              onLocateClick={() => handleUseCurrentLocation(true)}
              locating={locating}
            />
          </div>

          {/* RIGHT: PANEL */}
          <div className="flex w-full flex-1 flex-col overflow-y-auto border-t border-slate-200 bg-white lg:w-[390px] lg:flex-none lg:border-t-0 lg:border-l">
            {/* STEP 1 PANEL (Matches Screenshot 1!) */}
            {panelStep === "map" && (
              <div className="flex flex-1 flex-col justify-between p-6">
                <div className="space-y-5">
                  <div>
                    <h3 className="text-xl font-bold leading-snug text-slate-950">
                      Where do you want us to deliver the order?
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-500">
                      Drag the map pin or search above to auto-fill your area,
                      village, district, state, and PIN code.
                    </p>
                  </div>

                  {/* Live detected preview */}
                  <div className="rounded-xl border border-slate-200 bg-[#f7f7f5] p-3.5 text-xs">
                    <p className="mb-1 flex items-center gap-1.5 font-semibold text-slate-500 uppercase">
                      <MapPin className="h-3.5 w-3.5 text-blue-700" />
                      {resolving ? "Detecting address from pin..." : "Pinned location"}
                    </p>
                    {resolving ? (
                      <div className="h-4 w-3/4 animate-pulse rounded bg-slate-200" />
                    ) : summaryLineTop || summaryLineBottom ? (
                      <>
                        {summaryLineTop && (
                          <p className="text-sm font-semibold text-slate-900">
                            {summaryLineTop}
                          </p>
                        )}
                        <p className="mt-0.5 text-xs font-medium text-slate-600">
                          {summaryLineBottom}
                        </p>
                      </>
                    ) : (
                      <p className="text-slate-500">
                        Move the pin to detect address details.
                      </p>
                    )}
                  </div>

                  <div className="space-y-3">
                    <Button
                      size="lg"
                      className="w-full bg-blue-700 hover:bg-blue-800"
                      onClick={() => setPanelStep("details")}
                    >
                      Confirm pin &amp; enter house details
                    </Button>
                    <Button
                      size="lg"
                      variant="outline"
                      className="w-full border-blue-200 text-blue-700 hover:bg-blue-50"
                      disabled={locating}
                      onClick={() => handleUseCurrentLocation(true)}
                    >
                      <LocateFixed className="h-4 w-4" />
                      {locating ? "Locating..." : "Use current location"}
                    </Button>
                  </div>
                </div>

                <p className="pt-6 text-center text-[11px] text-slate-400">
                  {provider === "google"
                    ? "Powered by Google Maps Geocoding"
                    : "Powered by OpenStreetMap + India Post PIN lookup"}
                </p>
              </div>
            )}

            {/* STEP 2 PANEL: DELIVER TO (Matches Screenshot 2!) */}
            {panelStep === "details" && (
              <form
                onSubmit={handleSaveAddress}
                className="flex flex-1 flex-col p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-950">Deliver To</h3>
                  <button
                    type="button"
                    aria-label="Close"
                    onClick={onClose}
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Warm info tip banner */}
                <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    Ensure your address details are accurate for a smooth delivery.
                  </span>
                </div>

                {/* House / Flat / Building */}
                <Input
                  label="Flat / House / Building name *"
                  required
                  placeholder="e.g. House No. 14, Ekta Nagar"
                  value={houseNo}
                  onChange={(e) => setHouseNo(e.target.value)}
                />

                {/* Nearby Area / Landmark */}
                <Input
                  label="Nearby area / Landmark (Optional)"
                  placeholder="e.g. Near Bank Colony, opposite park"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                />

                {/* Auto-filled Area / Locality / District / State / PIN card */}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-[#f7f7f5] p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-slate-500">
                        Area / Village / District / PIN Code
                      </p>
                      {resolving ? (
                        <p className="mt-1 text-xs text-blue-700">
                          Fetching from map...
                        </p>
                      ) : (
                        <>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-700">
                            {summaryLineTop || "Select a point on the map"}
                          </p>
                          <p className="text-xs font-bold text-slate-950">
                            {summaryLineBottom || "City, State, PIN Code"}
                          </p>
                        </>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col gap-1">
                      <button
                        type="button"
                        onClick={() => setPanelStep("map")}
                        className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditRegionOpen((prev) => !prev)}
                        className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                      >
                        {editRegionOpen ? "Hide" : "Edit"}
                      </button>
                    </div>
                  </div>

                  {/* Quick-select India Post / Locality chips when available */}
                  {localities.length > 0 && provider === "osm" && (
                    <div className="space-y-1.5 border-t border-slate-200/80 pt-2">
                      <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                        Tap to add locality / colony
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {localities.slice(0, 6).map((loc) => (
                          <button
                            key={loc}
                            type="button"
                            onClick={() =>
                              setArea((prev) =>
                                prev.toLowerCase().includes(loc.toLowerCase())
                                  ? prev
                                  : prev
                                  ? `${loc}, ${prev}`
                                  : loc
                              )
                            }
                            className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700"
                          >
                            + {loc}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Manual override fields if user wants to tweak auto-filled values */}
                  {editRegionOpen && (
                    <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-2.5">
                      <input
                        placeholder="Village / Area"
                        value={village || area}
                        onChange={(e) => {
                          setVillage(e.target.value);
                          setArea(e.target.value);
                        }}
                        className="col-span-2 h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs focus:border-blue-700 focus:outline-none"
                      />
                      <input
                        placeholder="District / City"
                        value={district || city}
                        onChange={(e) => {
                          setDistrict(e.target.value);
                          setCity(e.target.value);
                        }}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs focus:border-blue-700 focus:outline-none"
                      />
                      <input
                        placeholder="State"
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs focus:border-blue-700 focus:outline-none"
                      />
                      <input
                        placeholder="PIN Code"
                        value={postalCode}
                        onChange={(e) => setPostalCode(e.target.value)}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs focus:border-blue-700 focus:outline-none"
                      />
                      <input
                        placeholder="Country"
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                <Input
                  label="Full name *"
                  required
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />

                <Input
                  label="10-digit mobile number *"
                  required
                  inputMode="tel"
                  placeholder="e.g. 9876543210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />

                <Input
                  label="Alternate phone number (Optional)"
                  inputMode="tel"
                  placeholder="Optional backup number"
                  value={altPhone}
                  onChange={(e) => setAltPhone(e.target.value)}
                />

                {/* Type of address pills */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-600">
                    Type of address
                  </span>
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setLabelType("Home")}
                      className={cn(
                        "inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors",
                        labelType === "Home"
                          ? "border-slate-950 bg-slate-950 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                      )}
                    >
                      <Home className="h-3.5 w-3.5" />
                      Home
                    </button>
                    <button
                      type="button"
                      onClick={() => setLabelType("Work")}
                      className={cn(
                        "inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors",
                        labelType === "Work"
                          ? "border-slate-950 bg-slate-950 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                      )}
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      Work
                    </button>
                  </div>
                </div>

                {error && (
                  <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {error}
                  </p>
                )}

                <Button
                  type="submit"
                  size="lg"
                  className="mt-auto w-full bg-blue-700 hover:bg-blue-800"
                >
                  {editingAddress ? "Update address" : "Save address"}
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
