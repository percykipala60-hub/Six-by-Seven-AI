import { describe, expect, it } from 'vitest';
import { formatReel, imagePourEnvoi } from '@/lib/format-image';

describe('format réel des images envoyées à l’IA', () => {
  it('lit le PNG même annoncé en JPEG (captures du navigateur)', () => {
    expect(formatReel({ type: 'image/jpeg', data: 'iVBORw0KGgoAAAANSUhEUg' })).toBe('image/png');
  });
  it('lit le JPEG, le GIF et le WebP', () => {
    expect(formatReel({ type: 'image/png', data: '/9j/4AAQSkZJRg' })).toBe('image/jpeg');
    expect(formatReel({ type: 'image/jpeg', data: 'R0lGODlhAQAB' })).toBe('image/gif');
    expect(formatReel({ type: 'image/jpeg', data: 'UklGRiQAAABXRUJQ' })).toBe('image/webp');
  });
  it('prépare une adresse data: avec son vrai format', () => {
    expect(imagePourEnvoi('data:image/png;base64,iVBORw0KGgoAAAA')).toEqual({
      type: 'image/png',
      data: 'iVBORw0KGgoAAAA',
    });
    expect(imagePourEnvoi('data:image/jpeg;base64,/9j/4AAQ').type).toBe('image/jpeg');
  });
});
