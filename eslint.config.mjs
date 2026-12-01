import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/src/generated/**',
      '**/next-env.d.ts',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    files: ['apps/{web,admin}/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            '@hostelfit/db',
            '@hostelfit/db/*',
            '**/apps/api/**',
            '**/packages/db/**',
            'prisma',
            '@prisma/*',
            'fastify',
            'node:*',
          ],
        },
      ],
    },
  },
  {
    files: ['packages/{domain,contracts,ui}/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            'react',
            'react/*',
            'next',
            'next/*',
            'fastify',
            '@prisma/*',
            '@hostelfit/db',
            '@hostelfit/db/*',
            '**/apps/**',
            '**/db/**',
            'node:*',
          ],
        },
      ],
    },
  },
);
