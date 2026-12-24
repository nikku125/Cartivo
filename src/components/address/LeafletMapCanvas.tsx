"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { LocateFixed, MapPin } from "lucide-react";

interface LeafletMapCanvasProps {
  center: { lat: number; lng: number };
  onPinMoveEnd: (lat: number, lng: number) => void;
  onLocateClick: () => void;
  locating: boolean;
}

export default function LeafletMapCanvas({
  center,
  onPinMoveEnd,
  onLocateClick,
  locating,
}: LeafletMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const suppressMoveRef = useRef(false);
  const onPinMoveEndRef = useRef(onPinMoveEnd);

  useEffect(() => {
    onPinMoveEndRef.current = onPinMoveEnd;
  }, [onPinMoveEnd]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 16,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    map.on("moveend", () => {
      if (suppressMoveRef.current) {
        suppressMoveRef.current = false;
        return;
      }
      const c = map.getCenter();
      onPinMoveEndRef.current(c.lat, c.lng);
    });

    map.on("click", (e: L.LeafletMouseEvent) => {
      map.panTo(e.latlng, { animate: true });
    });

    mapRef.current = map;

    // Ensure proper tile sizing inside modal animation
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Programmatically recenter when user selects search result or uses geolocation
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const current = map.getCenter();
    const dist = Math.hypot(current.lat - center.lat, current.lng - center.lng);
    if (dist > 0.0002) {
      suppressMoveRef.current = true;
      map.setView([center.lat, center.lng], 17, { animate: true });
    }
  }, [center.lat, center.lng]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-200">
      <div ref={containerRef} className="h-full w-full z-0" />

      {/* Fixed Center Pin Overlay (like Flipkart / Swiggy) */}
      <div className="pointer-events-none absolute top-1/2 left-1/2 z-[450] flex -translate-x-1/2 -translate-y-full flex-col items-center">
        <div className="mb-1.5 whitespace-nowrap rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
          Place pin on the exact location
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-950 text-white shadow-xl ring-4 ring-white/80">
          <MapPin className="h-5 w-5 fill-blue-500 text-white" />
        </div>
        <div className="mt-1 h-2.5 w-2.5 rounded-full bg-blue-600/80 ring-4 ring-blue-500/30" />
      </div>

      {/* Floating Use Current Location Button */}
      <button
        type="button"
        onClick={onLocateClick}
        disabled={locating}
        className="absolute bottom-5 left-1/2 z-[450] inline-flex -translate-x-1/2 items-center gap-2 rounded-full border border-blue-200 bg-white/95 px-4 py-2 text-xs font-semibold text-blue-700 shadow-lg backdrop-blur-sm transition-all hover:bg-blue-50 disabled:opacity-70"
      >
        <LocateFixed className="h-4 w-4" />
        {locating ? "Finding your location..." : "Use my current location"}
      </button>
    </div>
  );
}
