import { Link } from 'expo-router';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';

import { LoginForm } from '@/components/forms/login-form/login-form.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';

const LoginScreen = () => {
  return (
    <ScreenShell>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerClassName="flex-grow justify-center gap-8 px-6 py-10" keyboardShouldPersistTaps="handled">
          <View className="gap-2">
            <Text className="text-sm font-medium uppercase tracking-wide text-teal">Сметка</Text>
            <Text className="text-3xl font-semibold text-foreground">Sign in</Text>
            <Text className="text-base text-slate">Know what your groceries actually cost.</Text>
          </View>
          <LoginForm />
          <Link href="/register" className="text-center text-base text-teal">
            No account yet? Create one
          </Link>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenShell>
  );
};

export default LoginScreen;
