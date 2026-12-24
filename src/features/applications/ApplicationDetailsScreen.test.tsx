import { fireEvent, screen } from '@testing-library/react-native'
import * as WebBrowser from 'expo-web-browser'
import { ApplicationDetailsScreen } from './ApplicationDetailsScreen'
import { studentService } from '@/services/api/studentService'
import { mockRoute, mockRouter } from '../../../tests/setup'
import { resetAuth, signInAsStudent } from '../../../tests/helpers/authMock'
import { makeApplication, makeDashboard } from '../../../tests/helpers/fixtures'
import { renderScreen } from '../../../tests/helpers/render'

jest.mock('@/providers/AuthProvider', () => require('@/../tests/helpers/authMock').moduleMock)
jest.mock('@/services/api/studentService', () => ({
  ...jest.requireActual('@/services/api/studentService'),
  studentService: { getDashboard: jest.fn() }
}))
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'opened' })) }))

const mockDocHosts: { current: string[] } = { current: [] }
const mockDocDeps = {
  openInBrowser: jest.fn(async () => undefined),
  download: jest.fn(),
  isSharingAvailable: jest.fn(async () => true),
  share: jest.fn(async () => undefined)
}
jest.mock('@/config/env', () => ({ getAppConfig: () => ({ documentHosts: mockDocHosts.current }) }))
jest.mock('@/services/documents/nativeDocumentDeps', () => ({
  cleanupDocumentCache: jest.fn(async () => undefined),
  createNativeDocumentDeps: () => ({ allowedHosts: mockDocHosts.current, ...mockDocDeps })
}))

const getDashboard = studentService.getDashboard as jest.Mock
const openBrowser = WebBrowser.openBrowserAsync as jest.Mock

function withApplication(over = {}) {
  return makeDashboard({
    totalApplications: 1,
    pages: { '1': [makeApplication(12, 'Stripe', 'Backend Engineer', over)] }
  })
}

beforeEach(() => {
  resetAuth()
  signInAsStudent()
  getDashboard.mockReset()
  openBrowser.mockClear()
  Object.values(mockDocDeps).forEach((fn) => (fn as jest.Mock).mockClear())
  mockDocHosts.current = []
  mockRoute.params = { applicationId: '12' }
})

describe('ApplicationDetailsScreen', () => {
  it('shows the application fields from the cached dashboard', async () => {
    getDashboard.mockResolvedValue(withApplication())
    await renderScreen(<ApplicationDetailsScreen />)
    expect(await screen.findByTestId('details-screen')).toBeTruthy()
    expect(screen.getAllByText('Stripe').length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Location: Austin, TX')).toBeTruthy()
    expect(screen.getByLabelText('Source: LinkedIn')).toBeTruthy()
    expect(screen.getByLabelText('Reference: #12')).toBeTruthy()
    expect(screen.getByLabelText(/^Applied On: /)).toBeTruthy()
    expect(getDashboard).toHaveBeenCalledTimes(1)
  })

  it('opens the job posting in the system browser', async () => {
    getDashboard.mockResolvedValue(withApplication({ jobLink: 'https://jobs.example.com/12' }))
    await renderScreen(<ApplicationDetailsScreen />)
    await fireEvent.press(await screen.findByTestId('view-job-posting'))
    expect(openBrowser).toHaveBeenCalledWith('https://jobs.example.com/12')
  })

  it.each(['javascript:alert(1)', 'file:///etc/passwd', 'hiremebot://oauthredirect?code=1', 'not a url'])(
    'refuses to open an unsafe job link (%s)',
    async (jobLink) => {
      getDashboard.mockResolvedValue(withApplication({ jobLink }))
      await renderScreen(<ApplicationDetailsScreen />)
      const button = await screen.findByTestId('view-job-posting')
      expect(button).toBeDisabled()
      await fireEvent.press(button)
      expect(openBrowser).not.toHaveBeenCalled()
    }
  )

  it('hides the documents section when the backend sends no document URLs', async () => {
    getDashboard.mockResolvedValue(withApplication())
    await renderScreen(<ApplicationDetailsScreen />)
    await screen.findByTestId('details-screen')
    expect(screen.queryByTestId('documents-card')).toBeNull()
  })

  it('blocks every document while no host is allowlisted', async () => {
    getDashboard.mockResolvedValue(withApplication({ resumeUrl: 'https://docs.example.com/r.pdf' }))
    await renderScreen(<ApplicationDetailsScreen />)
    const row = await screen.findByTestId('document-resume')
    expect(row).toBeDisabled()
    expect(row).toHaveTextContent(/Unavailable/)
    await fireEvent.press(row)
    expect(mockDocDeps.openInBrowser).not.toHaveBeenCalled()
  })

  it('opens an allowlisted PDF in the browser, with no auth header involved', async () => {
    mockDocHosts.current = ['docs.example.com']
    getDashboard.mockResolvedValue(withApplication({ resumeUrl: 'https://docs.example.com/r.pdf?sig=abc' }))
    await renderScreen(<ApplicationDetailsScreen />)
    const row = await screen.findByTestId('document-resume')
    expect(row).toHaveTextContent(/PDF/)
    expect(row).toHaveTextContent(/View/)
    await fireEvent.press(row)
    expect(mockDocDeps.openInBrowser).toHaveBeenCalledWith('https://docs.example.com/r.pdf?sig=abc')
  })

  it('labels DOCX as a download', async () => {
    mockDocHosts.current = ['docs.example.com']
    getDashboard.mockResolvedValue(withApplication({ coverLetterUrl: 'https://docs.example.com/c.docx' }))
    await renderScreen(<ApplicationDetailsScreen />)
    const row = await screen.findByTestId('document-cover-letter')
    expect(row).toHaveTextContent(/DOCX/)
    expect(row).toHaveTextContent(/Download/)
  })

  it('shows a user-safe message (never the URL) when a document cannot be opened', async () => {
    mockDocHosts.current = ['docs.example.com']
    mockDocDeps.openInBrowser.mockRejectedValueOnce(new Error('https://docs.example.com/r.pdf?sig=SECRET'))
    getDashboard.mockResolvedValue(withApplication({ resumeUrl: 'https://docs.example.com/r.pdf?sig=SECRET' }))
    await renderScreen(<ApplicationDetailsScreen />)
    await fireEvent.press(await screen.findByTestId('document-resume'))
    const message = await screen.findByTestId('document-error')
    expect(message).toHaveTextContent(/couldn’t open this document/)
    expect(message).not.toHaveTextContent(/SECRET/)
  })

  it.each(['abc', '0', '-3', '1.5', '', '12abc'])('treats the id %j as unavailable without waiting for the network', async (id) => {
    mockRoute.params = { applicationId: id }
    getDashboard.mockReturnValue(new Promise(() => undefined))
    await renderScreen(<ApplicationDetailsScreen />)
    expect(screen.getByTestId('details-unavailable')).toBeTruthy()
  })

  it('says the application is unavailable when it is not in the current data', async () => {
    mockRoute.params = { applicationId: '999' }
    getDashboard.mockResolvedValue(withApplication())
    await renderScreen(<ApplicationDetailsScreen />)
    expect(await screen.findByTestId('details-unavailable')).toBeTruthy()
    expect(screen.getByText(/could not find application #999/)).toBeTruthy()
    await fireEvent.press(screen.getByText("Return to Today's Applications"))
    expect(mockRouter.replace).toHaveBeenCalledWith('/applications')
  })

  it('shows an error with Retry when the data cannot be loaded', async () => {
    getDashboard.mockRejectedValueOnce(new Error('Server error')).mockResolvedValueOnce(withApplication())
    await renderScreen(<ApplicationDetailsScreen />)
    expect(await screen.findByTestId('details-error')).toHaveTextContent(/Server error/)
    await fireEvent.press(screen.getByText('Retry'))
    expect(await screen.findByTestId('details-screen')).toBeTruthy()
  })

  it('shows a skeleton while loading', async () => {
    getDashboard.mockReturnValue(new Promise(() => undefined))
    await renderScreen(<ApplicationDetailsScreen />)
    expect(screen.getByTestId('details-skeleton')).toBeTruthy()
  })
})
