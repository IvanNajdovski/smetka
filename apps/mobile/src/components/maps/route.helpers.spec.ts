import { describe, it, expect } from 'vitest';
import { circleEnds, directions, project, unproject, viewport, viewportAround } from './route.helpers';

const a = { lat: 41.99, lng: 21.42 };
const b = { lat: 42.01, lng: 21.45 };
const c = { lat: 41.95, lng: 21.4 };

describe('shopping route', () => {
  it('keeps all waypoints in visiting order before the destination', () => {
    const url = new URL(directions([c, a, b])!);
    expect(url.searchParams.get('waypoints')).toBe('41.95,21.4|41.99,21.42');
    expect(url.searchParams.get('destination')).toBe('42.01,21.45');
    expect(url.searchParams.get('dir_action')).toBe('navigate');
  });
  it('handles one or no pinned stores', () => {
    expect(directions([])).toBeUndefined();
    expect(directions([b])).not.toContain('waypoints');
    expect(viewport([a], 350, 400).z).toBe(16);
  });
  it('keeps the shopper in the middle and the stores in view, however far', () => {
    for (const far of [b, { lat: 41.2, lng: 22.4 }]) {
      const { x, y, z } = viewportAround(a, [c, far], 320, 440);
      expect({ x, y }).toEqual({ x: expect.closeTo(project(a).x, 9), y: expect.closeTo(project(a).y, 9) });
      for (const p of [c, far]) {
        expect(Math.abs(project(p).x - x) * 256 * 2 ** z).toBeLessThanOrEqual(120);
        expect(Math.abs(project(p).y - y) * 256 * 2 ** z).toBeLessThanOrEqual(170);
      }
    }
    expect(viewportAround(a, [], 320, 440).z).toBe(16);
  });
  it('fits the whole area around the shopper', () => {
    for (const km of [1, 3, 5, 10]) {
      const ends = circleEnds(a, km);
      const { x, y, z } = viewportAround(a, ends, 360, 420);
      expect(z).toBeGreaterThanOrEqual(10);
      expect(Math.abs(project(ends[1]).x - x) * 256 * 2 ** z).toBeLessThanOrEqual(180);
      expect(Math.abs(project(ends[0]).y - y) * 256 * 2 ** z).toBeLessThanOrEqual(210);
    }
  });
  it('turns a map position back into the same place', () => {
    const { lat, lng } = unproject(project(a));
    expect(lat).toBeCloseTo(a.lat, 6);
    expect(lng).toBeCloseTo(a.lng, 6);
  });
  it('fits the whole path with padding in portrait', () => {
    const { x, y, z } = viewport([a, b, c], 320, 440);
    for (const p of [a, b, c]) {
      expect(Math.abs(project(p).x - x) * 256 * 2 ** z).toBeLessThanOrEqual(120);
      expect(Math.abs(project(p).y - y) * 256 * 2 ** z).toBeLessThanOrEqual(170);
    }
  });
});
