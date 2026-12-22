import { Injectable, Logger } from '@nestjs/common';

import type { IShopRoute, IShopRouteResult } from '@smetka/shared-types';
import type { TShopRouteInput } from '@smetka/validation';

import { osrmCoordinates, toShopRoute, tripPoints } from './shop-route.helpers.js';
import type { IOsrmTrip, IRoutePoint } from './shop-route.helpers.js';

// OSRM answers the country in milliseconds; past this the web draws straight lines
const OSRM_TIMEOUT_MS = 4000;

// car routes for Shop now's map from our own OSRM (docker-compose.yml's
// osrm service, OSRM_URL). The stops never leave our servers. Unset or
// down: no route, and the web falls back to straight lines.
@Injectable()
export class ShopRouteService {
  private readonly logger = new Logger(ShopRouteService.name);

  async route(input: TShopRouteInput): Promise<IShopRouteResult> {
    const base = process.env.OSRM_URL?.replace(/\/$/, '');
    if (!base || (!input.start && input.stops.length < 2)) return {};
    // with a start OSRM fixes it first; without one, every stop is tried
    // as the first and the quickest trip wins (at most 3 stops)
    const rotations = input.start ? [0] : input.stops.map((_, i) => i);
    let best: IShopRoute | undefined;
    for (const rotation of rotations) {
      const { points, stopAt } = tripPoints(input.stops, input.start, rotation);
      const url = `${base}/trip/v1/driving/${osrmCoordinates(points)}?source=first&destination=any&roundtrip=false&overview=full&geometries=geojson`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(OSRM_TIMEOUT_MS) });
        const route = toShopRoute((await res.json()) as IOsrmTrip, stopAt);
        if (route && (!best || route.durationMin < best.durationMin)) best = route;
      } catch (error) {
        this.logger.warn(`OSRM unavailable: ${(error as Error).message}`);
        return {};
      }
    }
    return best ? { route: best } : {};
  }

  /**
   * The road length (km) of the quickest trip from `start` through `stops`,
   * for comparing plans (docs/shopping-flow.md: one method for every plan).
   * Undefined when routing is off, down or finds no trip.
   */
  async tripKm(start: TShopRouteInput['start'], stops: TShopRouteInput['stops']): Promise<number | undefined> {
    if (!start || stops.length === 0) return undefined;
    const { route } = await this.route({ start, stops });
    return route?.distanceKm;
  }

  /**
   * Road km from `start` to each point (one OSRM table request): a single
   * store's trip. Undefined for all when routing is off, down or misses one.
   */
  async distancesFrom(start: IRoutePoint, points: IRoutePoint[]): Promise<number[] | undefined> {
    const base = process.env.OSRM_URL?.replace(/\/$/, '');
    if (!base || points.length === 0) return undefined;
    const url = `${base}/table/v1/driving/${osrmCoordinates([start, ...points])}?sources=0&annotations=distance`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(OSRM_TIMEOUT_MS) });
      const body = (await res.json()) as { code: string; distances?: (number | null)[][] };
      const row = body.code === 'Ok' ? body.distances?.[0] : undefined;
      if (!row || row.length !== points.length + 1 || row.some((d) => d === null)) return undefined;
      return row.slice(1).map((m) => Math.round((m as number) / 10) / 100);
    } catch (error) {
      this.logger.warn(`OSRM unavailable: ${(error as Error).message}`);
      return undefined;
    }
  }
}
