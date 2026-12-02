// Caminho: /frontend/src/hooks/usePermissaoObra.ts
// O que o usuário pode fazer na obra ativa, a partir do `meuPapel` que vem em
// GET /api/obras. Serve só para esconder botões: quem garante a regra é o
// backend, que responde 403 a um proprietário que tente alterar algo.

import { useObras } from "@/hooks/useObras";
import { useObraAtiva } from "@/contexts/useObraAtiva";
import type { PapelNaObra } from "@/types/obra";

export interface PermissaoObra {
  papel: PapelNaObra;
  podeEditar: boolean;
  ehDono: boolean;
}

export function permissaoDoPapel(papel: PapelNaObra): PermissaoObra {
  return { papel, podeEditar: papel !== "PROPRIETARIO", ehDono: papel === "DONO" };
}

export function usePermissaoObra(): PermissaoObra {
  const { obraAtivaId } = useObraAtiva();
  const { data: obras } = useObras();
  // Sem a lista ainda (carregando), assume o dono: é o caso comum, e o
  // backend recusa de qualquer forma se não for.
  const papel = obras?.find((o) => o.id === obraAtivaId)?.meuPapel ?? "DONO";
  return permissaoDoPapel(papel);
}
