import { Text, View } from 'react-native';

import { BaseInput } from '@/components/inputs/base-input/base-input.component';

import type { IFormFieldProps } from './form-field.types';

export const FormField = ({ label, value, onChange, error, ...inputProps }: IFormFieldProps) => {
  return (
    <View className="gap-1.5">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      <BaseInput
        {...inputProps}
        value={value}
        onChangeText={onChange}
        hasError={Boolean(error)}
        accessibilityLabel={label}
      />
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
    </View>
  );
};
