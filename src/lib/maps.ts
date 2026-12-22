import { ClientLocation } from '../types';

const COORDS_REGEX = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/;

/**
 * Builds a universal Google Maps link that opens in the Maps app on mobile
 * or Google Maps on desktop without requiring an API key.
 */
export function buildGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

/**
 * Validates and normalizes a user-supplied Google Maps link or raw `lat, lng`
 * coordinate pair. Only `http:` and `https:` URLs are allowed.
 */
export function normalizeMapsUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const coordsMatch = trimmed.match(COORDS_REGEX);
  if (coordsMatch) {
    const lat = Number(coordsMatch[1]);
    const lng = Number(coordsMatch[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return buildGoogleMapsUrl(lat, lng);
    }
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Requests the device's current GPS coordinates via the browser Geolocation API.
 */
export function getCurrentPosition(): Promise<ClientLocation> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      (err) => {
        switch (err.code) {
          case 1:
            reject(
              new Error(
                'Location permission was denied. Please allow location access or paste a Google Maps link manually.'
              )
            );
            break;
          case 2:
            reject(
              new Error(
                'Location is currently unavailable. Please check GPS/signal or paste a Google Maps link manually.'
              )
            );
            break;
          case 3:
            reject(
              new Error(
                'Location request timed out. Please try again or paste a Google Maps link manually.'
              )
            );
            break;
          default:
            reject(new Error('Could not get your current location.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  });
}
