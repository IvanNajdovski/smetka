import { ActivityIndicator, Text, View } from 'react-native';

interface IProps {
  /** the last search's rows are still up while this one's load */
  isLoading: boolean;
  text?: string;
}
// How many products match, in a line that keeps its height: a small spinner
// while a search is being refined
export const ResultCount = ({ isLoading, text }: IProps) =>
  isLoading || text ? (
    <View className="h-5 flex-row items-center px-5">
      {isLoading ? (
        <ActivityIndicator size="small" className="text-teal" />
      ) : (
        <Text className="text-sm text-slate">{text}</Text>
      )}
    </View>
  ) : null;
