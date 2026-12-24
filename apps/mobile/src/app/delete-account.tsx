import { KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { DeleteAccountForm } from '@/components/forms/delete-account-form/delete-account-form.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

// Opened from Profile, signed in only. The App Store and Google Play ask for it
// in any app that makes accounts.
const DeleteAccountScreen = () => {
  const { user } = useAuth();
  const t = useTranslations('AccountSettings');

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerClassName="gap-5 px-5 py-6" keyboardShouldPersistTaps="handled">
          <Text className="text-base font-medium text-foreground">{user?.email}</Text>
          <Text className="text-base text-slate">{t(RECEIPTS_ENABLED ? 'deleteText' : 'deleteTextNoReceipts')}</Text>
          <DeleteAccountForm />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default DeleteAccountScreen;
