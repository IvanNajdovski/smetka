import { Injectable, Logger } from '@nestjs/common';

import type { IShopRoute, IShopRouteResult } from '@smetka/shared-types';
import type { TShopRouteInput } from '@smetka/validation';

import { osrmCoordinates, toShopRoute, tripPoints } from './shop-route.helpers.js';
import type { IOsrmTrip } from './shop-route.helpers.js';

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
}
