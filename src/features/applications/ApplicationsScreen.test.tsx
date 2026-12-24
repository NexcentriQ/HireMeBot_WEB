import { act, fireEvent, screen, within } from '@testing-library/react-native'
import { ApplicationsScreen } from './ApplicationsScreen'
import { studentService } from '@/services/api/studentService'
import { mockRouter } from '../../../tests/setup'
import { resetAuth, signInAsStudent } from '../../../tests/helpers/authMock'
import { makeApplication, makeDashboard } from '../../../tests/helpers/fixtures'
import { createTestQueryClient, renderScreen } from '../../../tests/helpers/render'

jest.mock('@/providers/AuthProvider', () => require('@/../tests/helpers/authMock').moduleMock)
jest.mock('@/services/api/studentService', () => ({
  ...jest.requireActual('@/services/api/studentService'),
  studentService: { getDashboard: jest.fn() }
}))

const getDashboard = studentService.getDashboard as jest.Mock

/** 5 applications, 2 per page => 3 server pages and 3 client pages. */
function pagedDashboard() {
  const apps = [
    makeApplication(1, 'Amazon', 'Software Engineer'),
    makeApplication(2, 'Google', 'Data Analyst'),
    makeApplication(3, 'Stripe', 'Backend Engineer'),
    makeApplication(4, 'Netflix', 'Designer'),
    makeApplication(5, 'Oracle', 'Support Engineer')
  ]
  return makeDashboard({
    pageSize: 2,
    totalPages: 3,
    totalApplications: 5,
    pages: { '1': apps.slice(0, 2), '2': apps.slice(2, 4), '3': apps.slice(4) }
  })
}

beforeEach(() => {
  resetAuth()
  signInAsStudent()
  getDashboard.mockReset()
})

describe('ApplicationsScreen', () => {
  it('lists the first page, newest first as the server ordered it', async () => {
    getDashboard.mockResolvedValue(pagedDashboard())
    await renderScreen(<ApplicationsScreen />)
    expect(await screen.findByTestId('application-1')).toBeTruthy()
    expect(screen.getByTestId('application-2')).toBeTruthy()
    expect(screen.queryByTestId('application-3')).toBeNull()
    expect(screen.getByTestId('page-indicator')).toHaveTextContent('Page 1 of 3')
    expect(screen.getByText('5 total · 2 per page')).toBeTruthy()
  })

  it('pages with Next and Prev', async () => {
    getDashboard.mockResolvedValue(pagedDashboard())
    await renderScreen(<ApplicationsScreen />)
    await screen.findByTestId('application-1')
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()

    await fireEvent.press(screen.getByRole('button', { name: 'Next page' }))
    expect(await screen.findByTestId('application-3')).toBeTruthy()
    expect(screen.queryByTestId('application-1')).toBeNull()
    expect(screen.getByTestId('page-indicator')).toHaveTextContent('Page 2 of 3')

    await fireEvent.press(screen.getByRole('button', { name: 'Next page' }))
    expect(await screen.findByTestId('application-5')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()

    await fireEvent.press(screen.getByRole('button', { name: 'Previous page' }))
    expect(await screen.findByTestId('application-3')).toBeTruthy()
  })

  it('searches every page by company or role and paginates the matches', async () => {
    getDashboard.mockResolvedValue(pagedDashboard())
    await renderScreen(<ApplicationsScreen />)
    await screen.findByTestId('application-1')
    await fireEvent.press(screen.getByRole('button', { name: 'Next page' }))

    await fireEvent.changeText(screen.getByTestId('applications-search'), 'engineer')
    // Back on page 1 of the filtered list: Amazon + Stripe; Oracle is on filtered page 2.
    expect(await screen.findByTestId('application-1')).toBeTruthy()
    expect(screen.getByTestId('application-3')).toBeTruthy()
    expect(screen.queryByTestId('application-2')).toBeNull()
    expect(screen.getByTestId('page-indicator')).toHaveTextContent('Page 1 of 2')
    expect(screen.getByText('3 of 5 match · 2 per page')).toBeTruthy()

    await fireEvent.changeText(screen.getByTestId('applications-search'), 'goog')
    expect(await screen.findByTestId('application-2')).toBeTruthy()
    expect(screen.queryByTestId('application-1')).toBeNull()
  })

  it('says so when nothing matches', async () => {
    getDashboard.mockResolvedValue(pagedDashboard())
    await renderScreen(<ApplicationsScreen />)
    await screen.findByTestId('application-1')
    await fireEvent.changeText(screen.getByTestId('applications-search'), 'zzz')
    expect(await screen.findByText('No matches today')).toBeTruthy()
    expect(screen.getByText(/No results for "zzz" across today's 5 applications\./)).toBeTruthy()
  })

  it('opens the application details', async () => {
    getDashboard.mockResolvedValue(pagedDashboard())
    await renderScreen(<ApplicationsScreen />)
    await fireEvent.press(await screen.findByTestId('application-2'))
    expect(mockRouter.push).toHaveBeenCalledWith('/application/2')
  })

  it('shows the empty state when there are no applications today', async () => {
    getDashboard.mockResolvedValue(makeDashboard({ totalApplications: 0, totalPages: 0, pages: {} }))
    await renderScreen(<ApplicationsScreen />)
    expect(await screen.findByText('No applications recorded for today yet')).toBeTruthy()
    expect(screen.queryByTestId('applications-search')).toBeNull()
  })

  it('shows an error card with Retry on first-load failure', async () => {
    getDashboard.mockRejectedValueOnce(new Error('Nope')).mockResolvedValueOnce(pagedDashboard())
    await renderScreen(<ApplicationsScreen />)
    expect(await screen.findByTestId('applications-error')).toHaveTextContent(/Nope/)
    await fireEvent.press(screen.getByText('Retry'))
    expect(await screen.findByTestId('application-1')).toBeTruthy()
  })

  it('shows a skeleton while loading', async () => {
    getDashboard.mockReturnValue(new Promise(() => undefined))
    await renderScreen(<ApplicationsScreen />)
    expect(screen.getByTestId('applications-skeleton')).toBeTruthy()
  })

  it('describes each row for screen readers', async () => {
    getDashboard.mockResolvedValue(pagedDashboard())
    await renderScreen(<ApplicationsScreen />)
    const row = await screen.findByTestId('application-1')
    expect(row.props.accessibilityLabel).toMatch(/^Amazon — Software Engineer\. Applied on /)
    expect(within(row).getByText('Amazon')).toBeTruthy()
  })

  it('stays on a valid page when a refetch shrinks the list', async () => {
    getDashboard.mockResolvedValueOnce(pagedDashboard()).mockResolvedValueOnce(
      makeDashboard({ pageSize: 2, totalApplications: 1, totalPages: 1, pages: { '1': [makeApplication(1, 'Amazon', 'SDE')] } })
    )
    const client = createTestQueryClient()
    await renderScreen(<ApplicationsScreen />, client)
    await screen.findByTestId('application-1')
    await fireEvent.press(screen.getByRole('button', { name: 'Next page' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Next page' }))
    await screen.findByTestId('application-5')

    // The next fetch (e.g. pull-to-refresh) returns one row: page 3 no longer exists.
    await act(async () => {
      await client.refetchQueries()
    })
    expect(await screen.findByTestId('application-1')).toBeTruthy()
    expect(screen.getByTestId('page-indicator')).toHaveTextContent(/Page 1 of 1/)
  })
})
