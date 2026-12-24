const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '_legacy_web/*', '.expo/*', 'android/*', 'ios/*', 'coverage/*'],
    rules: {
      // Tokens, OAuth codes and signed URLs must never reach logs: use src/utils/logger.
      'no-console': 'error'
    }
  }
])
