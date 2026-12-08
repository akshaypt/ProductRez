import { afterEach, describe, expect, it, vi } from 'vitest'
import { authInUrl, hasStoredSession } from '../src/lib/util'

// Returning from Google, the sign-in is in the address before it is saved. Pages must wait for it, not send the visitor home.
const at = (url: string) => {
  const u = new URL(url)
  vi.stubGlobal('window', { location: { hash: u.hash, search: u.search } })
  vi.stubGlobal('localStorage', { length: 0, key: () => null })
}
afterEach(() => vi.unstubAllGlobals())

describe('a sign-in still in the address', () => {
  it('counts tokens in the hash and a one-time code in the query', () => {
    at('https://productrez.com/score#access_token=a&expires_in=3600&refresh_token=b&token_type=bearer')
    expect(authInUrl()).toBe(true)
    expect(hasStoredSession()).toBe(true)
    at('https://productrez.com/score?code=abc123')
    expect(hasStoredSession()).toBe(true)
    at('https://productrez.com/#error=access_denied&error_description=cancelled')
    expect(authInUrl()).toBe(true)
  })
  it('is false for a plain visit with nothing saved', () => {
    at('https://productrez.com/score')
    expect(hasStoredSession()).toBe(false)
    at('https://productrez.com/learn?path=break-in#features')
    expect(authInUrl()).toBe(false)
  })
})
