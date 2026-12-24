const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'android/*', 'ios/*', 'coverage/*'],
    rules: {
      // Tokens, OAuth codes and signed URLs must never reach logs: use src/utils/logger.
      'no-console': 'error'
    }
  },
  {
    // Build/verification scripts are CLIs: printing is their job.
    files: ['scripts/**'],
    rules: { 'no-console': 'off' }
  },
  {
    // Jest mock factories run before imports are available, so they must use require().
    files: ['**/*.test.ts', '**/*.test.tsx', 'tests/**'],
    rules: { '@typescript-eslint/no-require-imports': 'off' }
  }
])
