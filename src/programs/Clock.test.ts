import { describe, expect, test, vi } from 'vitest'
import { newReplica } from './Clock.ts'

describe('newReplica', () => {
  test('eight hex digits, without crypto.randomUUID (no secure context)', () => {
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(a => { (a as Uint8Array).set([0x0a, 0xff, 0x10, 0x00]); return a })
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues })
    expect(newReplica()).toBe('0aff1000')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
})
