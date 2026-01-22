import globals from 'globals';
import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import eslintPluginPrettier from 'eslint-plugin-prettier/recommended';

export default [
  {
    files: ['**/*.js'],
    ignores: ['node_modules/', 'dist/', 'build/', '*.min.js'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.greasemonkey,
      },
      ecmaVersion: 2021,
      sourceType: 'module',
    },
    rules: {
      indent: ['error', 2],
      'linebreak-style': ['error', 'windows'],
      quotes: ['error', 'single'],
      semi: ['error', 'always'],
      'no-unused-vars': 'warn',
      'no-console': 'off',
      'no-undef': 'off',
      'no-empty': 'off', // Allow empty blocks for try/catch
    },
  },
  js.configs.recommended,
  eslintConfigPrettier,
  eslintPluginPrettier,
];
