import { CAPABILITIES } from './capabilities'

const pkg = require('../../package.json') as { dependencies: Record<string, string> }

describe('deferred capabilities', () => {
  it('ships with every deferred feature disabled', () => {
    expect(CAPABILITIES).toEqual({ pushNotifications: false, signInWithApple: false, accountDeletion: false })
  })

  it('does not install push tooling while push is disabled', () => {
    if (!CAPABILITIES.pushNotifications) expect(pkg.dependencies).not.toHaveProperty('expo-notifications')
  })

  it('does not install a fake-auth or web-wrapper dependency', () => {
    const names = Object.keys(pkg.dependencies)
    for (const banned of ['react-native-web', 'react-native-webview', 'aws-amplify', '@react-native-async-storage/async-storage']) {
      expect(names).not.toContain(banned)
    }
  })
})
