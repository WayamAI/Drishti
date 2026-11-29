import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApiList, useApiQuery, type ApiQueryOptions } from "@/hooks/useApiQuery";
import { api, type ApiError } from "@/lib/apiClient";
import type { ApiNotification } from "@/lib/apiTypes";

export const notificationsKey = ["notifications"] as const;
export const notificationUnreadCountKey = ["notifications", "unread-count"] as const;

export function useNotifications(
  params: { page?: number; pageSize?: number } = {},
  options?: ApiQueryOptions,
) {
  return useApiList<ApiNotification>(notificationsKey, "/api/notifications", params, options);
}

export function useNotificationUnreadCount(options?: ApiQueryOptions) {
  return useApiQuery<{ count: number }>(
    notificationUnreadCountKey,
    "/api/notifications/unread-count",
    undefined,
    options,
  );
}

function useInvalidateNotifications() {
  const queryClient = useQueryClient();
  return () => Promise.all([
    queryClient.invalidateQueries({ queryKey: notificationsKey }),
    queryClient.invalidateQueries({ queryKey: notificationUnreadCountKey }),
  ]);
}

export function useMarkNotificationRead() {
  const invalidate = useInvalidateNotifications();
  return useMutation<void, ApiError, number>({
    mutationFn: id => api.post<void>(`/api/notifications/${id}/read`),
    onSuccess: invalidate,
  });
}

export function useMarkAllNotificationsRead() {
  const invalidate = useInvalidateNotifications();
  return useMutation<void, ApiError, void>({
    mutationFn: () => api.post<void>("/api/notifications/read-all"),
    onSuccess: invalidate,
  });
}