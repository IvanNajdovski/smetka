import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';

import { AuthProvider } from './Auth.context.provider';
import { useAuth } from './useAuth.hook';

const getMe = vi.hoisted(() => vi.fn());
vi.mock('@/api/services/auth/auth.service', () => ({ getMe }));
vi.mock('@/api/api-client', () => ({ apiClient: {} }));
vi.mock('@/utils/services/session.services', () => ({
  SessionServices: { loadAccessToken: async () => 'token', subscribe: () => () => undefined },
}));

it('an account that failed to load can be asked for again without signing in', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let auth = {} as ReturnType<typeof useAuth>;
  const Probe = () => {
    auth = useAuth();
    return null;
  };
  // asks again until it's so: a fixed pause was too short on a busy CI machine
  const expectAuth = (expected: object) =>
    vi.waitFor(async () => {
      await act(() => new Promise<void>((resolve) => void setTimeout(resolve, 5)));
      expect(auth).toMatchObject(expected);
    });
  getMe.mockRejectedValueOnce(new Error('503'));
  await act(async () => {
    create(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </QueryClientProvider>,
    );
  });
  await expectAuth({ isUserFailed: true, isUserLoading: false, isAuthenticated: false, accessToken: 'token' });

  let answer = (_user: object) => undefined as void;
  getMe.mockReturnValueOnce(new Promise((resolve) => (answer = (user) => resolve(user))));
  await act(async () => auth.retryUser());
  // not isUserLoading: that would take the app off its screen
  await expectAuth({ isUserFailed: true, isUserRetrying: true, isUserLoading: false });
  answer({ id: 'ana' });
  await expectAuth({ isUserFailed: false, isUserRetrying: false, isAuthenticated: true, user: { id: 'ana' } });
});
