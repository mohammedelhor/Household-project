import { describe, expect, it } from 'vitest'
import { ApiError } from './client'
import { shouldRetry } from './retry'

describe('shouldRetry', () => {
  it('never retries an answer the server will repeat (4xx)', () => {
    expect(shouldRetry(0, new ApiError(404, 'not found'))).toBe(false)
    expect(shouldRetry(0, new ApiError(403, 'forbidden'))).toBe(false)
    expect(shouldRetry(0, new ApiError(422, 'invalid'))).toBe(false)
  })

  it('retries a network failure or a server error once, then gives up', () => {
    expect(shouldRetry(0, new ApiError(0, 'offline'))).toBe(true)
    expect(shouldRetry(0, new ApiError(500, 'boom'))).toBe(true)
    expect(shouldRetry(1, new ApiError(0, 'offline'))).toBe(false)
  })

  it('treats an unknown error like a network failure', () => {
    expect(shouldRetry(0, new Error('x'))).toBe(true)
    expect(shouldRetry(1, new Error('x'))).toBe(false)
  })
})