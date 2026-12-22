import { describe, it, expect } from 'vitest';
import {
  computeScaledDimensions,
  estimateDataUrlBytes,
  isHeicFileNameOrType,
} from './images';

describe('image helpers', () => {
  describe('computeScaledDimensions', () => {
    it('scales landscape images down proportionally to maxDimension', () => {
      expect(computeScaledDimensions(4000, 3000, 1280)).toEqual({
        width: 1280,
        height: 960,
      });
    });

    it('scales portrait images down proportionally to maxDimension', () => {
      expect(computeScaledDimensions(2000, 4000, 1280)).toEqual({
        width: 640,
        height: 1280,
      });
    });

    it('never upscales images smaller than maxDimension', () => {
      expect(computeScaledDimensions(800, 600, 1280)).toEqual({
        width: 800,
        height: 600,
      });
      expect(computeScaledDimensions(1280, 1280, 1280)).toEqual({
        width: 1280,
        height: 1280,
      });
    });

    it('handles square and degenerate images', () => {
      expect(computeScaledDimensions(2560, 2560, 1280)).toEqual({
        width: 1280,
        height: 1280,
      });
      expect(computeScaledDimensions(0, 100, 1280)).toEqual({
        width: 0,
        height: 0,
      });
    });
  });

  describe('estimateDataUrlBytes', () => {
    it('returns 0 for empty or malformed data URLs', () => {
      expect(estimateDataUrlBytes('')).toBe(0);
      expect(estimateDataUrlBytes('not-a-data-url')).toBe(0);
      expect(estimateDataUrlBytes('data:image/webp;base64,')).toBe(0);
    });

    it('accurately estimates decoded bytes accounting for base64 padding', () => {
      // "Hello" = 5 bytes -> "SGVsbG8=" (length 8, 1 padding char)
      expect(estimateDataUrlBytes('data:text/plain;base64,SGVsbG8=')).toBe(5);
      // "Hi" = 2 bytes -> "SGk=" (length 4, 1 padding char)
      expect(estimateDataUrlBytes('data:text/plain;base64,SGk=')).toBe(2);
      // "Hey!" = 4 bytes -> "SGV5IQ==" (length 8, 2 padding chars)
      expect(estimateDataUrlBytes('data:text/plain;base64,SGV5IQ==')).toBe(4);
      // "ABC" = 3 bytes -> "QUJD" (length 4, no padding)
      expect(estimateDataUrlBytes('data:text/plain;base64,QUJD')).toBe(3);
    });
  });

  describe('isHeicFileNameOrType', () => {
    it('detects HEIC and HEIF files by extension or MIME type', () => {
      expect(isHeicFileNameOrType({ name: '65447.heic', type: '' })).toBe(true);
      expect(isHeicFileNameOrType({ name: 'IMG_1024.HEIC', type: '' })).toBe(true);
      expect(isHeicFileNameOrType({ name: 'photo.heif', type: '' })).toBe(true);
      expect(isHeicFileNameOrType({ name: 'photo.bin', type: 'image/heic' })).toBe(true);
      expect(isHeicFileNameOrType({ name: 'photo.bin', type: 'image/heif' })).toBe(true);
      expect(isHeicFileNameOrType({ name: 'photo.bin', type: 'image/heic-sequence' })).toBe(true);
    });

    it('returns false for standard non-HEIC image formats', () => {
      expect(isHeicFileNameOrType({ name: 'photo.jpg', type: 'image/jpeg' })).toBe(false);
      expect(isHeicFileNameOrType({ name: 'photo.png', type: 'image/png' })).toBe(false);
      expect(isHeicFileNameOrType({ name: 'photo.webp', type: 'image/webp' })).toBe(false);
    });
  });
});
