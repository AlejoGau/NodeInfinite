import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const SERVER_ONLY = 'El front no importa código de nodos: usa el catálogo como dato (docs/12 §2).';
const PURE = 'Este paquete es puro: lo comparten front y back (docs/12 §2).';
const BASE_RESTRICTED = ['react', 'react-dom', 'react/*', 'yjs', 'y-indexeddb', '@xyflow/*', 'node:*'];

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/.turbo/**', '**/coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-implied-eval': 'error',
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: '@nodeinfinite/node-sdk', message: SERVER_ONLY },
            { name: '@nodeinfinite/nodes-core', message: SERVER_ONLY },
          ],
          patterns: [
            {
              group: [
                '@nodeinfinite/node-sdk/*',
                '@nodeinfinite/nodes-core/*',
                '!@nodeinfinite/nodes-core/catalog.json',
              ],
              message: SERVER_ONLY,
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/flow-rules/src/**/*.ts', 'packages/flow-document/src/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'localStorage',
        'sessionStorage',
        'fetch',
        'navigator',
        'XMLHttpRequest',
        'Function',
      ],
      'no-restricted-imports': ['error', { patterns: [{ group: BASE_RESTRICTED, message: PURE }] }],
    },
  },
  {
    // flow-document necesita yjs: se lo permite explícitamente.
    files: ['packages/flow-document/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: BASE_RESTRICTED.filter((name) => name !== 'yjs'), message: PURE }] },
      ],
    },
  },
  {
    // Los nodos solo tocan el mundo a través de su contexto (docs/06): sin red, almacenamiento ni APIs de Node directas.
    files: ['packages/nodes-core/src/**/*.ts'],
    ignores: ['packages/nodes-core/src/**/*.test.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'localStorage',
        'sessionStorage',
        'fetch',
        'navigator',
        'XMLHttpRequest',
        'WebSocket',
        'process',
        'Function',
      ],
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: BASE_RESTRICTED, message: 'Un nodo usa solo su contexto (docs/06).' }] },
      ],
    },
  },
  {
    files: ['packages/expressions/src/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'localStorage',
        'sessionStorage',
        'fetch',
        'navigator',
        'XMLHttpRequest',
        'Function',
      ],
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: [...BASE_RESTRICTED, 'zod', '@nodeinfinite/*'], message: PURE }] },
      ],
    },
  },
  {
    files: ['**/*.test.{ts,tsx}'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
);
