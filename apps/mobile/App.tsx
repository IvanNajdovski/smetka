import './global.css';

import { StatusBar } from 'expo-status-bar';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView className="flex-1 bg-background">
        <View className="flex-1 items-center justify-center gap-4 px-8">
          <Text className="text-sm font-medium uppercase tracking-wide text-teal">
            Сметка
          </Text>
          <Text className="text-center text-3xl font-semibold text-foreground">
            Know what your groceries actually cost.
          </Text>
          <Text className="text-center text-base text-slate">
            Scan a receipt to get started.
          </Text>
          <Pressable className="mt-2 rounded-full bg-ink px-6 py-3 active:bg-ink-hover">
            <Text className="text-sm font-medium text-paper">
              Scan a receipt
            </Text>
          </Pressable>
        </View>
        <StatusBar style="auto" />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
