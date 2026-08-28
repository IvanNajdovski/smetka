module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      ['babel-preset-expo', { jsxImportSource: 'nativewind' }],
      'nativewind/babel',
    ],
    // react-native-reanimated v4 moved its babel plugin into the separate
    // react-native-worklets package — 'react-native-reanimated/plugin' no
    // longer exists. Must stay last.
    plugins: ['react-native-worklets/plugin'],
  };
};
