import eslint from '@eslint/js';
import typescript from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default [
  {
    ignores: [
      'dist/',
      'coverage/',
      'src/generated/',
      '.npm-cache/',
      '.vercel/',
      '.phase2-local/',
    ],
  },
  eslint.configs.recommended,
  ...typescript.configs.recommended,
  prettier,
];
