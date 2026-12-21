// ESLint for the workspace (plan #33, 5.1). Recommended rule sets only; generated code and builds are skipped.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/generated/**', '**/.vite/**', '**/playwright-report/**', '**/test-results/**', 'lib/api-zod/**', 'lib/api-client-react/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Unused values are errors; a leading underscore marks a parameter kept for its position
    // (Express tells an error handler by its four arguments).
    rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }] },
  },
  {
    files: ['artifacts/shift-market/src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: globals.browser },
    rules: {
      // All recommended rules are errors, the React Compiler ones (refs, set-state-in-effect, purity) included (plan #33, 5.3).
      ...reactHooks.configs.recommended.rules,
      'react-hooks/refs': 'error',
      'react-hooks/set-state-in-effect': 'error',
      'react-hooks/purity': 'error',
    },
  },
  {
    files: ['artifacts/api-server/**/*.{ts,mjs,js}', 'artifacts/shift-market/e2e/**/*.{ts,mjs}', 'scripts/**/*.{ts,mjs,js}', 'lib/**/*.{ts,mjs,js}', '*.{js,mjs,ts}', 'artifacts/*/*.{js,mjs,ts}'],
    languageOptions: { globals: globals.node },
  },
);
