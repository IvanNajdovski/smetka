import { Pressable, Text, View } from 'react-native';

interface IProps {
  title: string;
  /** the link on the right, with the site's arrow after it */
  action?: { label: string; onPress: () => void };
}
// A section's title and its "View all →", as on the website
export const SectionHeader = ({ title, action }: IProps) => (
  <View className="flex-row items-baseline justify-between gap-3">
    <Text accessibilityRole="header" className="shrink text-xl font-semibold tracking-tight text-foreground">
      {title}
    </Text>
    {action ? (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={action.label}
        hitSlop={10}
        onPress={action.onPress}
        className="active:opacity-60"
      >
        <Text className="text-sm font-medium text-teal">{action.label} →</Text>
      </Pressable>
    ) : null}
  </View>
);
