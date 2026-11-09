import { describe, expect, it } from 'vitest'
import { ApiError } from '../../api/client'
import { accountErrorMessage, newPasswordProblem } from './messages'

describe('accountErrorMessage', () => {
  it('403 on change-password says the CURRENT password is wrong', () => {
    expect(accountErrorMessage('change-password', new ApiError(403, 'x'))).toMatch(/current password/i)
  })

  it('403 on delete says nothing was deleted', () => {
    expect(accountErrorMessage('delete-account', new ApiError(403, 'x'))).toMatch(/not deleted/i)
  })

  it('409 on delete tells an owner to transfer ownership first', () => {
    expect(accountErrorMessage('delete-account', new ApiError(409, 'x'))).toMatch(/transfer ownership/i)
  })

  it('other API errors keep their own readable message', () => {
    expect(accountErrorMessage('change-password', new ApiError(422, 'Must differ.'))).toBe('Must differ.')
  })

  it('non-API errors get a generic sentence', () => {
    expect(accountErrorMessage('delete-account', new Error('boom'))).toBe('Something went wrong.')
  })
})

describe('newPasswordProblem', () => {
  it('rejects a short password', () => {
    expect(newPasswordProblem('old-password-123', 'short', 'short')).toMatch(/12 characters/)
  })
  it('rejects the same password', () => {
    expect(newPasswordProblem('same-password-123', 'same-password-123', 'same-password-123')).toMatch(/different/)
  })
  it('rejects a mismatch', () => {
    expect(newPasswordProblem('old-password-123', 'brand-new-password-1', 'brand-new-password-2')).toMatch(/do not match/)
  })
  it('accepts a good one', () => {
    expect(newPasswordProblem('old-password-123', 'brand-new-password-1', 'brand-new-password-1')).toBeNull()
  })
})