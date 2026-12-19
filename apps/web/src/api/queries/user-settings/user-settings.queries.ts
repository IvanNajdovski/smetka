import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TUserSettingsPatch } from '@smetka/validation';

import { apiClient } from '@/api/api-client';
import { useAuth } from '@/context/auth/useAuth.hook';

export function useUserSettings() {
  const { user, isAuthenticated } = useAuth();
  const client = useQueryClient();
  const queryKey = ['user-settings', isAuthenticated ? user?.id : undefined];
  const settings = useQuery({
    queryKey,
    queryFn: () => apiClient.getUserSettings(),
    enabled: isAuthenticated && !!user,
  });
  const save = useMutation({
    mutationFn: (input: TUserSettingsPatch) => apiClient.updateUserSettings(input),
    onSuccess: async (data) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, data);
    },
  });
  return { settings, save };
}
