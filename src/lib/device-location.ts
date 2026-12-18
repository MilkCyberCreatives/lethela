// Getting the customer's position from their phone or computer, for the browser only.
// One place for the home page, checkout and the store map pin, so they behave the same.
import type { LatLng } from "@/lib/geo";
import { insideServiceArea } from "@/lib/service-area";

export type DeviceLocationFailure =
  | "unsupported"
  | "insecure"
  | "denied"
  | "timeout"
  | "unavailable";

export type DeviceLocationResult =
  | { ok: true; point: LatLng; accuracyMeters: number | null }
  | { ok: false; reason: DeviceLocationFailure };

const GEO_ERROR = { PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as const;

function readPosition(options: PositionOptions) {
  return new Promise<GeolocationPosition>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, options),
  );
}

function failureFrom(error: unknown): DeviceLocationFailure {
  const code = (error as { code?: number } | null)?.code;
  if (code === GEO_ERROR.PERMISSION_DENIED) return "denied";
  if (code === GEO_ERROR.TIMEOUT) return "timeout";
  return "unavailable";
}

/**
 * Ask the device where it is. First a precise fix (GPS); if that times out or fails, which is
 * common indoors, a quicker network-based fix. Never asks twice after the person says no.
 */
export async function locateDevice(): Promise<DeviceLocationResult> {
  if (typeof window === "undefined" || !("geolocation" in navigator)) {
    return { ok: false, reason: "unsupported" };
  }
  if (window.isSecureContext === false) return { ok: false, reason: "insecure" };

  try {
    const permissions = navigator.permissions;
    if (permissions?.query) {
      const status = await permissions.query({ name: "geolocation" as PermissionName });
      if (status.state === "denied") return { ok: false, reason: "denied" };
    }
  } catch {
    // Some browsers cannot report the permission; just ask.
  }

  const attempts: PositionOptions[] = [
    { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 },
  ];
  let failure: DeviceLocationFailure = "unavailable";
  for (const options of attempts) {
    try {
      const position = await readPosition(options);
      const accuracy = position.coords.accuracy;
      return {
        ok: true,
        point: { lat: position.coords.latitude, lng: position.coords.longitude },
        accuracyMeters: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
      };
    } catch (error) {
      failure = failureFrom(error);
      if (failure === "denied") break;
    }
  }
  return { ok: false, reason: failure };
}

export function deviceLocationMessage(reason: DeviceLocationFailure) {
  switch (reason) {
    case "denied":
      return "Location is blocked for Lethela. Tap the lock or settings icon next to the web address, allow Location, then try again. Or type your area.";
    case "timeout":
      return "Your phone took too long to find your location. Move near a window or switch on GPS, then try again. Or type your area.";
    case "insecure":
      return "Location only works on the secure Lethela website (https). Type your area instead.";
    case "unsupported":
      return "This device cannot share its location. Type your area instead.";
    default:
      return "We could not find your location right now. Check that location is switched on, then try again. Or type your area.";
  }
}

export type DeviceArea = {
  label: string;
  suburb: string;
  city: string;
  inServiceArea: boolean;
  /** False when the area name could not be looked up; the coordinates are still exact. */
  named: boolean;
};

/** Turn a position into an area name. Keeps the coordinates useful even if the lookup fails. */
export async function describeDeviceLocation(point: LatLng): Promise<DeviceArea> {
  const inServiceArea = insideServiceArea(point);
  try {
    const response = await fetch(
      `/api/maps/reverse-geocode?lat=${point.lat.toFixed(6)}&lng=${point.lng.toFixed(6)}`,
      { cache: "no-store" },
    );
    const json = (await response.json().catch(() => ({}))) as { suburb?: string; city?: string };
    const suburb = String(json.suburb || "").trim();
    const city = String(json.city || "").trim();
    if (response.ok && suburb) {
      const label = city && city !== suburb ? `${suburb}, ${city}` : suburb;
      return { label, suburb, city, inServiceArea, named: true };
    }
  } catch {
    // Fall through to an unnamed location.
  }
  return { label: "Your current location", suburb: "", city: "", inServiceArea, named: false };
}

export function accuracyNote(accuracyMeters: number | null) {
  if (!accuracyMeters) return "";
  if (accuracyMeters <= 50) return " Pinpointed to within about " + accuracyMeters + " m.";
  if (accuracyMeters <= 500) return " Accurate to about " + accuracyMeters + " m.";
  return (
    " This is only approximate (about " +
    Math.round(accuracyMeters / 100) / 10 +
    " km). Switch on GPS for a better fix."
  );
}

export const OUTSIDE_AREA_MESSAGE =
  "You are outside our delivery area for now. Lethela delivers in and around Klipfontein View, Midrand.";
