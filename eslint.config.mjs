import js from '@eslint/js';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const TYPESCRIPT_FILES = ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'];
const TEST_FILES = [
  '**/*.spec.ts',
  '**/*.e2e-spec.ts',
  '**/*.test.ts',
  '**/test/**/*.ts',
  '**/__tests__/**/*.ts',
  '**/__tests__/**/*.tsx',
];

/**
 * Flat config shared by every workspace. Build output, runtime data and the
 * generated release artifacts are excluded so lint only reads authored source.
 */
export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-root/**',
      '**/dist-fs/**',
      '**/coverage/**',
      '**/logs/**',
      'data/**',
      'release-evidence/**',
      'release-notes/**',
      '.superpowers/**',
      '**/*.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      // TypeScript already resolves identifiers.
      'no-undef': 'off',
      'no-console': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true },
      ],
      eqeqeq: ['error', 'smart'],
    },
  },
  {
    // `import sqlite3 = require('sqlite3')` is the supported CommonJS interop
    // form for this codebase; only bare `require()` calls are reported.
    files: TYPESCRIPT_FILES,
    rules: {
      '@typescript-eslint/no-require-imports': ['error', { allowAsImport: true }],
      // TypeScript reports real redeclarations itself; the core rule otherwise
      // collides with legitimate `class File` / `const crypto` declarations that
      // share a name with a Node.js global.
      'no-redeclare': 'off',
    },
  },
  {
    // Test fixtures embed generated child-process scripts and reload modules on
    // purpose, so bare require() is expected there.
    files: TEST_FILES,
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      // These fixtures intentionally shadow Node.js globals with local stubs.
      'no-redeclare': 'off',
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    ...react.configs.flat.recommended,
    languageOptions: {
      ...react.configs.flat.recommended.languageOptions,
      globals: { ...globals.browser },
    },
    settings: { react: { version: '18.3' } },
    plugins: {
      react,
      'react-hooks': reactHooks,
    },
    rules: {
      ...react.configs.flat.recommended.rules,
      // TypeScript and the automatic JSX runtime already cover these.
      'react/prop-types': 'off',
      'react/react-in-jsx-scope': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['**/*.mjs', 'scripts/**/*.js'],
    languageOptions: { globals: { ...globals.node } },
  },
);
