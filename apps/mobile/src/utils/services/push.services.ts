import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export enum PushTokenResultEnum {
  Ok = 'ok',
  /** not allowed (yet): asking again is possible */
  Denied = 'denied',
  /** refused for good: only the phone's settings can allow it */
  Blocked = 'blocked',
  /** this build has no EAS project (or Firebase) for push */
  Unavailable = 'unavailable',
}

export type TPushTokenResult =
  | { status: PushTokenResultEnum.Ok; token: string }
  | { status: Exclude<PushTokenResultEnum, PushTokenResultEnum.Ok> };

const ANDROID_CHANNEL_ID = 'default';

// Notifications that arrive while the app is open still show
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const projectId = (): string | undefined =>
  (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId ?? Constants.easConfig?.projectId;

// The phone side of push (docs/tasks/mobile-app.md, step 6). Permission is
// asked only when `ask` is set: the first follow or bell, or the switch in
// Me (never at launch, like location).
export class PushServices {
  static async getToken(ask: boolean): Promise<TPushTokenResult> {
    const id = projectId();
    if (!id) return { status: PushTokenResultEnum.Unavailable };
    try {
      let permission = await Notifications.getPermissionsAsync();
      if (!permission.granted && ask && permission.canAskAgain) {
        permission = await Notifications.requestPermissionsAsync();
      }
      if (!permission.granted) {
        return { status: permission.canAskAgain ? PushTokenResultEnum.Denied : PushTokenResultEnum.Blocked };
      }
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
          name: 'Сметка',
          importance: Notifications.AndroidImportance.DEFAULT,
        });
      }
      const { data } = await Notifications.getExpoPushTokenAsync({ projectId: id });
      return { status: PushTokenResultEnum.Ok, token: data };
    } catch {
      // no Firebase in the build (google-services.json), or no network
      return { status: PushTokenResultEnum.Unavailable };
    }
  }
}
