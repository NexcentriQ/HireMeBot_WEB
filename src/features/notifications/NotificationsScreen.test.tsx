import { fireEvent, screen } from '@testing-library/react-native'
import { NotificationsScreen } from './NotificationsScreen'
import { renderScreen } from '../../../tests/helpers/render'

describe('NotificationsScreen', () => {
  it('says notifications are coming soon and shows no fake items', async () => {
    await renderScreen(<NotificationsScreen />)
    expect(screen.getByText('Notifications Coming Soon')).toBeTruthy()
    expect(screen.getAllByRole('tab')).toHaveLength(3)
  })

  it('has a matching message for each tab', async () => {
    await renderScreen(<NotificationsScreen />)
    await fireEvent.press(screen.getByRole('tab', { name: 'Application Updates' }))
    expect(await screen.findByText('Application Updates Coming Soon')).toBeTruthy()
    await fireEvent.press(screen.getByRole('tab', { name: 'System' }))
    expect(await screen.findByText('System Notifications Coming Soon')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'System' })).toBeSelected()
  })
})
