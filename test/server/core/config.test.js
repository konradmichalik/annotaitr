import { describe, it, expect, afterEach, vi } from 'vitest'
import { config, parsePortSpec, parsePublicOrigins, readEnvWithFallback } from '../../../server/core/config.js'

describe('config', () => {
  it('has expected shape', () => {
    expect(config).toHaveProperty('port')
    expect(config).toHaveProperty('browser')
    expect(config).toHaveProperty('forceExitTimeoutMs')
    expect(config).toHaveProperty('jsonLimit')
  })

  it('port is a number', () => {
    expect(typeof config.port).toBe('number')
    expect(config.port).toBeGreaterThan(0)
    expect(config.port).toBeLessThan(65536)
  })

  it('has sensible defaults', () => {
    expect(config.forceExitTimeoutMs).toBe(5000)
    expect(config.jsonLimit).toBe('10mb')
  })

  it('browser defaults to null when env not set', () => {
    if (!process.env.ANNOTAITR_BROWSER && !process.env.MD_ANNOTATOR_BROWSER) {
      expect(config.browser).toBeNull()
    }
  })
})

describe('parsePortSpec', () => {
  it('parses a single port', () => {
    expect(parsePortSpec('3000')).toEqual([3000])
  })

  it('parses an inclusive range in order', () => {
    expect(parsePortSpec('19432-19435')).toEqual([19432, 19433, 19434, 19435])
  })

  it('accepts a range with surrounding whitespace and spaces around the dash', () => {
    expect(parsePortSpec('  3000 - 3002 ')).toEqual([3000, 3001, 3002])
  })

  it('treats a single-port range as one candidate', () => {
    expect(parsePortSpec('3000-3000')).toEqual([3000])
  })

  it('caps an absurd range instead of scanning every port', () => {
    const ports = parsePortSpec('1-65535')
    expect(ports).toHaveLength(256)
    expect(ports[0]).toBe(1)
    expect(ports[255]).toBe(256)
  })

  it('rejects a reversed range', () => {
    expect(parsePortSpec('3010-3000')).toBe(null)
  })

  it('rejects out-of-range ports', () => {
    expect(parsePortSpec('0')).toBe(null)
    expect(parsePortSpec('65536')).toBe(null)
    expect(parsePortSpec('3000-70000')).toBe(null)
  })

  it('rejects garbage', () => {
    expect(parsePortSpec('abc')).toBe(null)
    expect(parsePortSpec('3000abc')).toBe(null)
    expect(parsePortSpec('3000-')).toBe(null)
    expect(parsePortSpec('-3000')).toBe(null)
    expect(parsePortSpec('3000-3010-3020')).toBe(null)
  })

  it('returns null for missing or empty input', () => {
    expect(parsePortSpec(undefined)).toBe(null)
    expect(parsePortSpec('')).toBe(null)
    expect(parsePortSpec('   ')).toBe(null)
  })
})

describe('malformed ANNOTAITR_PORT', () => {
  afterEach(() => {
    delete process.env.ANNOTAITR_PORT
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it('warns on stderr and falls back to the default port', async () => {
    process.env.ANNOTAITR_PORT = 'not-a-port'
    const warnSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    vi.resetModules()
    const { config: freshConfig } = await import('../../../server/core/config.js')

    expect(freshConfig.port).toBe(3000)
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('not-a-port'))
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('malformed'))
  })
})

describe('config.ports', () => {
  it('always exposes a non-empty candidate list starting with config.port', () => {
    expect(Array.isArray(config.ports)).toBe(true)
    expect(config.ports.length).toBeGreaterThan(0)
    expect(config.ports[0]).toBe(config.port)
  })
})

describe('readEnvWithFallback', () => {
  const FAKE_NEW = '__ANNOTAITR_TEST_NEW__'
  const FAKE_OLD_A = '__ANNOTAITR_TEST_OLD_A__'
  const FAKE_OLD_B = '__ANNOTAITR_TEST_OLD_B__'

  afterEach(() => {
    delete process.env[FAKE_NEW]
    delete process.env[FAKE_OLD_A]
    delete process.env[FAKE_OLD_B]
    vi.restoreAllMocks()
  })

  it('prefers the new name when set', () => {
    process.env[FAKE_NEW] = 'new-value'
    process.env[FAKE_OLD_A] = 'old-value'
    expect(readEnvWithFallback(FAKE_NEW, [FAKE_OLD_A])).toBe('new-value')
  })

  it('falls back to the first old name that is set, with a deprecation warning', () => {
    process.env[FAKE_OLD_B] = 'old-b-value'
    const warnSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    expect(readEnvWithFallback(FAKE_NEW, [FAKE_OLD_A, FAKE_OLD_B])).toBe('old-b-value')
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining(FAKE_OLD_B))
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('deprecated'))
  })

  it('returns undefined when neither the new nor any old name is set', () => {
    expect(readEnvWithFallback(FAKE_NEW, [FAKE_OLD_A, FAKE_OLD_B])).toBeUndefined()
  })
})

describe('parsePublicOrigins', () => {
  it('returns an empty list when unset or blank', () => {
    expect(parsePublicOrigins(undefined)).toEqual({ origins: [], rejected: [] })
    expect(parsePublicOrigins('  ')).toEqual({ origins: [], rejected: [] })
  })

  it('splits on commas, trims and normalises to the origin form', () => {
    expect(parsePublicOrigins(' https://Review.example.com , http://localhost:8080/ ').origins)
      .toEqual(['https://review.example.com', 'http://localhost:8080'])
  })

  it('drops an explicit default port, as URL.origin does', () => {
    expect(parsePublicOrigins('https://review.example.com:443').origins).toEqual(['https://review.example.com'])
  })

  it('rejects wildcards, paths, credentials, bare hosts and other schemes', () => {
    const entries = ['*', 'https://*.example.com', 'https://a.example.com/review', 'https://u:p@a.example.com', 'review.example.com', 'ftp://a.example.com']
    const { origins, rejected } = parsePublicOrigins(entries.join(','))
    expect(origins).toEqual([])
    expect(rejected).toEqual(entries)
  })
})

describe('ANNOTAITR_PUBLIC_ORIGINS', () => {
  afterEach(() => {
    delete process.env.ANNOTAITR_PUBLIC_ORIGINS
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it('defaults to no public origins', () => {
    expect(config.publicOrigins).toEqual([])
  })

  it('is read into config and warns about rejected entries', async () => {
    process.env.ANNOTAITR_PUBLIC_ORIGINS = 'https://review.example.com,*'
    const warnSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    vi.resetModules()
    const { config: freshConfig } = await import('../../../server/core/config.js')

    expect(freshConfig.publicOrigins).toEqual(['https://review.example.com'])
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('ANNOTAITR_PUBLIC_ORIGINS'))
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('"*"'))
  })
})
