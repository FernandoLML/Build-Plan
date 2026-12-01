// Caminho: /frontend/src/hooks/useMembros.ts
// Membros da obra (TanStack Query). Mudanças invalidam a lista de membros e a
// de obras, porque o papel de cada um aparece nos cards.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { membrosApi } from "@/api/membros";
import { OBRAS_QUERY_KEY } from "@/hooks/useObras";
import type { PapelMembro } from "@/types/membro";

export const membrosQueryKey = (obraId: string) => ["membros", obraId] as const;

export function useMembros(obraId: string | null) {
  return useQuery({
    queryKey: membrosQueryKey(obraId ?? ""),
    queryFn: () => membrosApi.listar(obraId as string),
    enabled: Boolean(obraId),
  });
}

function useInvalidarMembros(obraId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: membrosQueryKey(obraId) });
    void queryClient.invalidateQueries({ queryKey: OBRAS_QUERY_KEY });
  };
}

export function useAdicionarMembro(obraId: string) {
  const invalidar = useInvalidarMembros(obraId);
  return useMutation({
    mutationFn: (args: { email: string; papel: PapelMembro }) =>
      membrosApi.adicionar(obraId, args.email, args.papel),
    onSuccess: invalidar,
  });
}

export function useAlterarPapelMembro(obraId: string) {
  const invalidar = useInvalidarMembros(obraId);
  return useMutation({
    mutationFn: (args: { usuarioId: string; papel: PapelMembro }) =>
      membrosApi.alterarPapel(obraId, args.usuarioId, args.papel),
    onSuccess: invalidar,
  });
}

export function useRemoverMembro(obraId: string) {
  const invalidar = useInvalidarMembros(obraId);
  return useMutation({
    mutationFn: (usuarioId: string) => membrosApi.remover(obraId, usuarioId),
    onSuccess: invalidar,
  });
}
