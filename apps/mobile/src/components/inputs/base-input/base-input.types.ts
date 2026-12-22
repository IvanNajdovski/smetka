import type { TextInputProps } from 'react-native';

export interface IBaseInputProps
  extends Pick<
    TextInputProps,
    'value' | 'onChangeText' | 'autoComplete' | 'autoCapitalize' | 'keyboardType' | 'secureTextEntry' | 'textContentType' | 'onSubmitEditing' | 'returnKeyType' | 'placeholder' | 'maxLength'
  > {
  hasError?: boolean;
  accessibilityLabel?: string;
}
