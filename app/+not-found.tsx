import { useRouter } from 'expo-router'
import { SearchX } from 'lucide-react-native'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { Screen } from '@/components/ui/Screen'

/** Unknown or disallowed deep links land here instead of a blank screen. */
export default function NotFound() {
  const router = useRouter()
  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <EmptyState icon={SearchX} title="Page not found" description="The page you opened doesn't exist or is no longer available.">
        <Button label="Go to start" size="lg" fullWidth onPress={() => router.replace('/')} />
      </EmptyState>
    </Screen>
  )
}
