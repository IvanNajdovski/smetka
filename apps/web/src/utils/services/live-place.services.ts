import { GEOLOCATION_OPTIONS, SHOP_TRIP_PLACE_STORAGE_KEY } from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';
import { hasMoved } from '@/components/layouts/shop-plan-panel/shop-plan-panel.helpers';
import { heldPoint, pointOf, type IPoint } from '@/utils/helpers/live-place.helpers';

import { LocalStorageService } from './local-storage.services';

export enum LivePlaceStatusEnum {
  Idle = 'idle',
  Locating = 'locating',
  Found = 'found',
  /** the browser isn't allowed to say */
  Denied = 'denied',
  /** no answer, or one too rough to use */
  NotFound = 'notFound',
}

export interface ILivePlace {
  status: LivePlaceStatusEnum;
  /** set only when found */
  point?: IPoint;
}

const IDLE: ILivePlace = { status: LivePlaceStatusEnum.Idle };

let state: ILivePlace = IDLE;
const listeners = new Set<() => void>();

const setState = (next: ILivePlace) => {
  state = next;
  listeners.forEach((listener) => listener());
};

const setPoint = (point: IPoint) => {
  // a few steps keep the point, so the plan isn't asked for again
  if (state.point && !hasMoved(state.point, point)) return;
  setState({ status: LivePlaceStatusEnum.Found, point });
};

const ask = (options: PositionOptions): Promise<ILivePlace> =>
  new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = pointOf(coords);
        resolve(point ? { status: LivePlaceStatusEnum.Found, point } : { status: LivePlaceStatusEnum.NotFound });
      },
      (error) =>
        resolve({ status: error.code === error.PERMISSION_DENIED ? LivePlaceStatusEnum.Denied : LivePlaceStatusEnum.NotFound }),
      options,
    );
  });

// Where the browser is now, shared by everything that uses "near me". Never
// the coordinates saved with it: they may be days old, or the phone's.
export class LivePlaceServices {
  static subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  static get(): ILivePlace {
    return state;
  }

  static getOnServer(): ILivePlace {
    return IDLE;
  }

  /** reads the position (the browser asks to allow it the first time); when
   *  that fails the last one read on this page stays, unless it's now denied */
  static async refresh(): Promise<ILivePlace> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setState({ status: LivePlaceStatusEnum.NotFound });
      return state;
    }
    if (!state.point) setState({ status: LivePlaceStatusEnum.Locating });
    let answer = await ask(GEOLOCATION_OPTIONS);
    // a phone may answer roughly first and exactly when asked for more
    if (answer.status === LivePlaceStatusEnum.NotFound) answer = await ask({ ...GEOLOCATION_OPTIONS, enableHighAccuracy: true });
    if (answer.point) setPoint(answer.point);
    else if (!state.point || answer.status === LivePlaceStatusEnum.Denied) setState(answer);
    return answer;
  }

  /** follows the browser as it moves, until the returned stop */
  static watch(): () => void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return () => undefined;
    const id = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const point = pointOf(coords);
        if (point) setPoint(point);
      },
      () => undefined,
      GEOLOCATION_OPTIONS,
    );
    return () => navigator.geolocation.clearWatch(id);
  }

  /** a trip's stores mustn't change on the way to them, nor on a reload */
  static hold(point: IPoint): void {
    LocalStorageService.set(SHOP_TRIP_PLACE_STORAGE_KEY, JSON.stringify({ ...point, at: Date.now() }));
  }

  /** back to where the trip under way started; false when that isn't known */
  static resumeTrip(): boolean {
    const point = heldPoint(LocalStorageService.get(SHOP_TRIP_PLACE_STORAGE_KEY), Date.now());
    if (!point) return false;
    if (state.point?.lat !== point.lat || state.point.lng !== point.lng) setState({ status: LivePlaceStatusEnum.Found, point });
    return true;
  }
}
