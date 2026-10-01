import { Link } from 'expo-router';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';

import { RegisterForm } from '@/components/forms/register-form/register-form.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';

const RegisterScreen = () => {
  return (
    <ScreenShell>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerClassName="flex-grow justify-center gap-8 px-6 py-10" keyboardShouldPersistTaps="handled">
          <View className="gap-2">
            <Text className="text-sm font-medium uppercase tracking-wide text-teal">Сметка</Text>
            <Text className="text-3xl font-semibold text-foreground">Create an account</Text>
            <Text className="text-base text-slate">Your receipts are only visible to you.</Text>
          </View>
          <RegisterForm />
          <Link href="/login" className="text-center text-base text-teal">
            Already have an account? Sign in
          </Link>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenShell>
  );
};

export default RegisterScreen;
