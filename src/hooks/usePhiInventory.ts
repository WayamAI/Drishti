/**
 * PHI inventory — which categories of PHI exist, how sensitive each is,
 * which systems hold them, and aggregate volumes. Never a single patient's
 * data; see src/lib/apiTypes.ts's ApiPhiCategory for why.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApiQuery, type ApiQueryResult, type ApiQueryOptions } from "@/hooks/useApiQuery";
import { api, type ApiError } from "@/lib/apiClient";
import type { ApiPhiCategory, ApiPhiType, Sensitivity } from "@/lib/apiTypes";

export const phiInventoryKey = ["phi-inventory"] as const;
export const phiTypesKey = ["phi-types"] as const;

/** GET /api/phi-inventory — not paginated; the server returns every category. */
export function usePhiInventory(options?: ApiQueryOptions): ApiQueryResult<ApiPhiCategory[]> {
  return useApiQuery<ApiPhiCategory[]>(phiInventoryKey, "/api/phi-inventory", undefined, options);
}

/** GET /api/phi-types — the category list, for the create/rename form's duplicate check and the type picker elsewhere. */
export function usePhiTypes(options?: ApiQueryOptions): ApiQueryResult<ApiPhiType[]> {
  return useApiQuery<ApiPhiType[]>(phiTypesKey, "/api/phi-types", undefined, options);
}

function useInvalidatePhiTypes() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: phiInventoryKey }),
      qc.invalidateQueries({ queryKey: phiTypesKey }),
      qc.invalidateQueries({ queryKey: ["audit"] }),
    ]);
}

export type PhiTypeWriteInput = { name: string; sensitivity: Sensitivity };

/** POST /api/phi-types — requires `phitype:create` (ADMIN/ANALYST). */
export function useCreatePhiType() {
  const invalidate = useInvalidatePhiTypes();
  return useMutation<ApiPhiType, ApiError, PhiTypeWriteInput>({
    mutationFn: input => api.post<ApiPhiType>("/api/phi-types", input),
    onSuccess: invalidate,
  });
}

/** PATCH /api/phi-types/:id — requires `phitype:update`. */
export function useUpdatePhiType() {
  const invalidate = useInvalidatePhiTypes();
  return useMutation<ApiPhiType, ApiError, { id: number; patch: Partial<PhiTypeWriteInput> }>({
    mutationFn: ({ id, patch }) => api.patch<ApiPhiType>(`/api/phi-types/${id}`, patch),
    onSuccess: invalidate,
  });
}
