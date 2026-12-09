import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApiQuery, type ApiQueryOptions } from "@/hooks/useApiQuery";
import { api, type ApiError } from "@/lib/apiClient";
import type { ApiAuthSession, ApiCurrentAccount, ApiMfaEnrollment } from "@/lib/apiTypes";

export const currentAccountKey = ["auth", "me"] as const;
export const authSessionsKey = ["auth", "sessions"] as const;

export function useCurrentAccount(options?: ApiQueryOptions) {
  return useApiQuery<ApiCurrentAccount>(currentAccountKey, "/api/auth/me", undefined, {
    pollIntervalMs: 0,
    ...options,
  });
}

export function useAuthSessions(options?: ApiQueryOptions) {
  return useApiQuery<ApiAuthSession[]>(authSessionsKey, "/api/auth/sessions", undefined, {
    pollIntervalMs: 0,
    ...options,
  });
}

function useInvalidateAccount() {
  const queryClient = useQueryClient();
  return () => Promise.all([
    queryClient.invalidateQueries({ queryKey: currentAccountKey }),
    queryClient.invalidateQueries({ queryKey: authSessionsKey }),
    queryClient.invalidateQueries({ queryKey: ["members"] }),
  ]);
}

export function useChangePassword() {
  return useMutation<{ ok: boolean }, ApiError, { currentPassword: string; newPassword: string }>({
    mutationFn: body => api.post<{ ok: boolean }>("/api/auth/change-password", body),
  });
}

export function useStartMfaEnrollment() {
  return useMutation<ApiMfaEnrollment, ApiError, void>({
    mutationFn: () => api.post<ApiMfaEnrollment>("/api/auth/mfa/enroll"),
  });
}

export function useConfirmMfaEnrollment() {
  const invalidate = useInvalidateAccount();
  return useMutation<{ recoveryCodes: string[] }, ApiError, { code: string }>({
    mutationFn: body => api.post<{ recoveryCodes: string[] }>("/api/auth/mfa/confirm", body),
    onSuccess: invalidate,
  });
}

export function useDisableMfa() {
  const invalidate = useInvalidateAccount();
  return useMutation<{ ok: boolean }, ApiError, { password: string; code: string }>({
    mutationFn: body => api.post<{ ok: boolean }>("/api/auth/mfa/disable", body),
    onSuccess: invalidate,
  });
}

export function useRevokeAuthSession() {
  const invalidate = useInvalidateAccount();
  return useMutation<{ ok: boolean }, ApiError, number>({
    mutationFn: id => api.post<{ ok: boolean }>(`/api/auth/sessions/${id}/revoke`),
    onSuccess: invalidate,
  });
}

export function useRevokeOtherSessions() {
  const invalidate = useInvalidateAccount();
  return useMutation<{ ok: boolean; revokedSessions: number }, ApiError, void>({
    mutationFn: () => api.post<{ ok: boolean; revokedSessions: number }>("/api/auth/sessions/revoke-others"),
    onSuccess: invalidate,
  });
}