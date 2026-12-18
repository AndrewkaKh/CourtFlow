// Проверка JavaScript: фронтенд (браузер) и инструменты (Node).
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', '.venv/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    // «catch (_)» и «catch (e)» без использования ошибки — принятая в проекте запись.
    rules: { 'no-unused-vars': ['error', { caughtErrors: 'none', argsIgnorePattern: '^_' }] },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
  },
  {
    files: ['frontend/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: globals.browser },
  },
  {
    files: ['e2e/**/*.js', '*.config.js'],
    // В тестах часть кода выполняется в браузере (page.evaluate), поэтому нужны и его имена.
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
  },
];
