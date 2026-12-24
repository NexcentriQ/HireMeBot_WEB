import { safeWebUrl } from './webUrl'

describe('safeWebUrl', () => {
  it('accepts http and https', () => {
    expect(safeWebUrl('https://jobs.example.com/p/1?x=2')).toBe('https://jobs.example.com/p/1?x=2')
    expect(safeWebUrl(' http://jobs.example.com ')).toBe('http://jobs.example.com/')
  })

  it.each([
    'javascript:alert(1)',
    'file:///etc/passwd',
    'intent://scan/#Intent;scheme=zxing;end',
    'hiremebot://oauthredirect?code=x',
    'tel:+15551234567',
    'https://user:pw@jobs.example.com',
    'jobs.example.com',
    '',
    null,
    undefined
  ])('rejects %p', (raw) => {
    expect(safeWebUrl(raw as string | null | undefined)).toBeNull()
  })
})
