// Caminho: /frontend/src/components/obras/SeEditavel.tsx
// Mostra o conteúdo só para quem pode alterar a obra ativa (dono ou gestor).
// É só experiência: o backend responde 403 ao proprietário de qualquer forma.

import type { ReactNode } from "react";
import { usePermissaoObra } from "@/hooks/usePermissaoObra";

export function SeEditavel({ children }: Readonly<{ children: ReactNode }>) {
  const { podeEditar } = usePermissaoObra();
  return podeEditar ? <>{children}</> : null;
}
