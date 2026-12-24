import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { HomeScreen } from './HomeScreen'
import { studentService } from '@/services/api/studentService'
import { mockRouter } from '../../../tests/setup'
import { resetAuth, signInAsStudent } from '../../../tests/helpers/authMock'
import { makeDashboard } from '../../../tests/helpers/fixtures'
import { renderScreen } from '../../../tests/helpers/render'

jest.mock('@/providers/AuthProvider', () => require('@/../tests/helpers/authMock').moduleMock)
jest.mock('@/services/api/studentService', () => ({
  ...jest.requireActual('@/services/api/studentService'),
  studentService: { getDashboard: jest.fn() }
}))

const getDashboard = studentService.getDashboard as jest.Mock

beforeEach(() => {
  resetAuth()
  signInAsStudent()
  getDashboard.mockReset()
})

describe('HomeScreen', () => {
  it('shows a loading skeleton, then the backend numbers', async () => {
    let resolve: (v: unknown) => void = () => undefined
    getDashboard.mockReturnValue(new Promise((r) => (resolve = r)))
    await renderScreen(<HomeScreen />)
    expect(screen.getByTestId('dashboard-skeleton')).toBeTruthy()

    resolve(makeDashboard())
    expect(await screen.findByTestId('monthly-progress')).toBeTruthy()
    expect(screen.queryByTestId('dashboard-skeleton')).toBeNull()
    expect(screen.getByText('October 2026')).toBeTruthy()
    expect(screen.getByText('23 weekdays · 50 per day')).toBeTruthy()
  })

  it('renders progress exactly as the backend reports it', async () => {
    getDashboard.mockResolvedValue(makeDashboard())
    await renderScreen(<HomeScreen />)
    const monthly = await screen.findByTestId('monthly-progress')
    expect(monthly).toHaveTextContent(/575/)
    expect(monthly).toHaveTextContent(/1,150/)
    expect(monthly).toHaveTextContent(/50%/)
    expect(monthly).toHaveTextContent(/575 remaining/)

    // 120%: the label is not capped, the bar is.
    const today = screen.getByTestId('today-progress')
    expect(today).toHaveTextContent(/120%/)
    expect(today).toHaveTextContent(/0 remaining/)
    expect(screen.getByRole('progressbar', { name: 'Today’s Progress progress' })).toHaveProp('accessibilityValue', {
      min: 0,
      max: 100,
      now: 100,
      text: '120%'
    })
  })

  it('greets the student by the name in the same cached response', async () => {
    getDashboard.mockResolvedValue(makeDashboard())
    await renderScreen(<HomeScreen />)
    await waitFor(() => expect(screen.getByTestId('greeting')).toHaveTextContent(/, Ada!$/))
    expect(getDashboard).toHaveBeenCalledTimes(1)
  })

  it('shows preview tiles as "Coming Soon" with no invented numbers', async () => {
    getDashboard.mockResolvedValue(makeDashboard())
    await renderScreen(<HomeScreen />)
    for (const id of ['tile-in-review', 'tile-interviews', 'tile-offers', 'tile-rejected']) {
      const tile = await screen.findByTestId(id)
      expect(tile).toHaveTextContent(/Coming Soon/)
      expect(tile).not.toHaveTextContent(/\d/)
    }
    await fireEvent.press(screen.getByTestId('tile-offers'))
    expect(await screen.findByText(/Offer tracking will be available/)).toBeTruthy()
    await fireEvent.press(screen.getByText('Got it'))
    await waitFor(() => expect(screen.queryByText(/Offer tracking will be available/)).toBeNull())
  })

  it('charts the five weekdays with an accessible summary', async () => {
    getDashboard.mockResolvedValue(makeDashboard())
    await renderScreen(<HomeScreen />)
    const chart = await screen.findByTestId('weekly-activity-chart')
    expect(chart.props.accessibilityLabel).toBe(
      'Weekly application activity. Mon 50, Tue 42, Wed 55, Thu 0, Fri 10. Target 50 per weekday.'
    )
  })

  it('shows an error card with Retry and no placeholder data when the first load fails', async () => {
    getDashboard.mockRejectedValueOnce(new Error('Server is down')).mockResolvedValueOnce(makeDashboard())
    await renderScreen(<HomeScreen />)
    const error = await screen.findByTestId('dashboard-error')
    expect(error).toHaveTextContent(/Server is down/)
    expect(screen.queryByTestId('monthly-progress')).toBeNull()

    await fireEvent.press(screen.getByText('Retry'))
    expect(await screen.findByTestId('monthly-progress')).toBeTruthy()
  })

  it('keeps showing old data with a banner when a refresh fails', async () => {
    getDashboard.mockResolvedValueOnce(makeDashboard()).mockRejectedValueOnce(new Error('Network hiccup'))
    await renderScreen(<HomeScreen />)
    await screen.findByTestId('monthly-progress')

    await fireEvent.press(screen.getByTestId('refresh-dashboard'))
    const banner = await screen.findByTestId('refetch-banner')
    expect(banner).toHaveTextContent(/Showing previously loaded data\./)
    expect(banner).toHaveTextContent(/Network hiccup/)
    expect(screen.getByTestId('monthly-progress')).toBeTruthy()
  })

  it('opens notifications and profile from the header', async () => {
    getDashboard.mockResolvedValue(makeDashboard())
    await renderScreen(<HomeScreen />)
    await fireEvent.press(await screen.findByTestId('open-notifications'))
    expect(mockRouter.push).toHaveBeenCalledWith('/notifications')
    await fireEvent.press(screen.getByTestId('open-profile'))
    expect(mockRouter.push).toHaveBeenCalledWith('/profile')
  })

  it('requests data only for the signed-in student', async () => {
    resetAuth()
    signInAsStudent(42)
    getDashboard.mockResolvedValue(makeDashboard({ studentId: 42 }))
    await renderScreen(<HomeScreen />)
    await screen.findByTestId('monthly-progress')
    expect(getDashboard).toHaveBeenCalledWith(expect.objectContaining({ studentId: 42 }))
  })
})
