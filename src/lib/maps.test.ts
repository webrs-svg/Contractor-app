import { describe, it, expect } from 'vitest';
import { buildGoogleMapsUrl, normalizeMapsUrl } from './maps';

describe('maps helpers', () => {
  describe('buildGoogleMapsUrl', () => {
    it('formats coordinates to 6 decimal places in a universal Google Maps search URL', () => {
      expect(buildGoogleMapsUrl(-37.8136111, 144.9630556)).toBe(
        'https://www.google.com/maps/search/?api=1&query=-37.813611,144.963056'
      );
      expect(buildGoogleMapsUrl(0, 0)).toBe(
        'https://www.google.com/maps/search/?api=1&query=0.000000,0.000000'
      );
    });
  });

  describe('normalizeMapsUrl', () => {
    it('returns null for empty or whitespace strings', () => {
      expect(normalizeMapsUrl('')).toBeNull();
      expect(normalizeMapsUrl('   ')).toBeNull();
    });

    it('accepts standard Google Maps URLs and short links', () => {
      const fullUrl = 'https://www.google.com/maps/search/?api=1&query=-37.8136,144.9631';
      expect(normalizeMapsUrl(fullUrl)).toBe(fullUrl);
      expect(normalizeMapsUrl(`  ${fullUrl}  `)).toBe(fullUrl);

      const shortUrl = 'https://maps.app.goo.gl/abc123XYZ';
      expect(normalizeMapsUrl(shortUrl)).toBe(shortUrl);

      const httpUrl = 'http://maps.google.com/?q=Melbourne';
      expect(normalizeMapsUrl(httpUrl)).toBe(httpUrl);
    });

    it('converts valid raw lat, lng coordinates into a Google Maps URL', () => {
      expect(normalizeMapsUrl('-37.8136, 144.9631')).toBe(
        'https://www.google.com/maps/search/?api=1&query=-37.813600,144.963100'
      );
      expect(normalizeMapsUrl('23.55052,-46.633308')).toBe(
        'https://www.google.com/maps/search/?api=1&query=23.550520,-46.633308'
      );
      expect(normalizeMapsUrl('-90, 180')).toBe(
        'https://www.google.com/maps/search/?api=1&query=-90.000000,180.000000'
      );
    });

    it('rejects out-of-range coordinates', () => {
      expect(normalizeMapsUrl('91, 144')).toBeNull();
      expect(normalizeMapsUrl('-91, 144')).toBeNull();
      expect(normalizeMapsUrl('-37, 181')).toBeNull();
      expect(normalizeMapsUrl('-37, -181')).toBeNull();
    });

    it('rejects malformed inputs and unsafe URL schemes', () => {
      expect(normalizeMapsUrl('not a url')).toBeNull();
      expect(normalizeMapsUrl('123 Bridge Rd, Richmond')).toBeNull();
      expect(normalizeMapsUrl('javascript:alert(1)')).toBeNull();
      expect(normalizeMapsUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(normalizeMapsUrl('ftp://example.com/map')).toBeNull();
    });
  });
});
