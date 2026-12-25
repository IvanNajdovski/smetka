import { View } from 'react-native';

// Over the camera while it looks for the receipt's code: a bright square to
// put it in, the rest dimmed. Only a guide, the whole picture is scanned.
export const CodeFrame = () => (
  <View pointerEvents="none" className="absolute inset-0">
    <View className="flex-1 bg-black/50" />
    <View className="flex-row">
      <View className="flex-1 bg-black/50" />
      <View className="size-52 border-4 border-teal" />
      <View className="flex-1 bg-black/50" />
    </View>
    <View className="flex-1 bg-black/50" />
  </View>
);
