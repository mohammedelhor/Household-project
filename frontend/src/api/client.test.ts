/**
 * عميل الـ API هو الباب الوحيد إلى الـ backend، فقواعده مختبَرة: رأس الـ token،
 * كيف تتحول الأخطاء إلى رسائل مقروءة، وماذا يعني 401.
 * `fetch` يُستبدل بنسخة مزيفة: لا حاجة لخادم.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, getToken, setToken, setUnauthorizedHandler } from './client'

function reply(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status })
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  setToken(null)
  setUnauthorizedHandler(null)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('requests', () => {
  it('sends the token as a Bearer header', async () => {
    setToken('abc')
    fetchMock.mockResolvedValue(reply(200, { ok: true }))

    await api.get('/x')

    const headers = fetchMock.mock.calls[0][1].headers
    expect(headers['Authorization']).toBe('Bearer abc')
  })

  it('sends no Authorization header when signed out', async () => {
    fetchMock.mockResolvedValue(reply(200, {}))

    await api.get('/x')

    expect(fetchMock.mock.calls[0][1].headers['Authorization']).toBeUndefined()
  })

  it('returns undefined for 204 No Content', async () => {
    fetchMock.mockResolvedValue(reply(204))

    await expect(api.delete('/x')).resolves.toBeUndefined()
  })
})

describe('errors', () => {
  it('uses the API detail text', async () => {
    fetchMock.mockResolvedValue(reply(409, { detail: 'You are already in a household.' }))

    await expect(api.post('/x', {})).rejects.toMatchObject({
      status: 409,
      message: 'You are already in a household.',
    })
  })

  it('joins the messages of a 422 validation error', async () => {
    fetchMock.mockResolvedValue(
      reply(422, { detail: [{ msg: 'Too short.' }, { msg: 'Needs a number.' }] }),
    )

    await expect(api.post('/x', {})).rejects.toMatchObject({
      status: 422,
      message: 'Too short. Needs a number.',
    })
  })

  it('falls back to a generic message when the body has no detail', async () => {
    fetchMock.mockResolvedValue(reply(500, {}))

    await expect(api.get('/x')).rejects.toMatchObject({
      status: 500,
      message: 'Request failed (500).',
    })
  })

  it('turns "no answer at all" into a readable error with status 0', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const error = await api.get('/x').catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(0)
  })
})

describe('401', () => {
  it('ends the session when a signed-in request is refused', async () => {
    setToken('old')
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockResolvedValue(reply(401, { detail: 'Invalid or expired authentication token.' }))

    await expect(api.get('/x')).rejects.toBeInstanceOf(ApiError)

    expect(handler).toHaveBeenCalledOnce()
    expect(getToken()).toBeNull()
  })

  it('does NOT end a session for a wrong password (there was no token)', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockResolvedValue(reply(401, { detail: 'Invalid email or password.' }))

    await expect(api.post('/login', {})).rejects.toMatchObject({
      message: 'Invalid email or password.',
    })

    expect(handler).not.toHaveBeenCalled()
  })
})