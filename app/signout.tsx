import { Redirect } from 'expo-router'

/** Landing route for the sign-out redirect URI (`<scheme>://signout`). */
export default function SignedOut() {
  return <Redirect href="/" />
}
