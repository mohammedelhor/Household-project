/** Server calls about MY account: change password, delete account. */
import { useMutation } from '@tanstack/react-query'
import { api } from '../../api/client'

const BASE = '/api/v1/auth'

export function useChangePassword() {
  return useMutation({
    mutationFn: (v: { currentPassword: string; newPassword: string }) =>
      // The API answers 204 (no body) on success.
      api.post<void>(`${BASE}/change-password`, {
        current_password: v.currentPassword,
        new_password: v.newPassword,
      }),
  })
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: (password: string) =>
      api.post<void>(`${BASE}/delete-account`, { password }),
    // No onSuccess here: the screen signs the person out afterwards, because
    // after deletion the old token no longer works anyway.
  })
}