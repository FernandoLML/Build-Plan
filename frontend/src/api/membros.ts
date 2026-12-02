// Caminho: /frontend/src/api/membros.ts
// Chamadas HTTP dos membros da obra.

import { api } from "@/lib/api";
import type { MembroDaObra, PapelMembro } from "@/types/membro";

export const membrosApi = {
  // GET /api/obras/:obraId/membros
  async listar(obraId: string): Promise<MembroDaObra[]> {
    const { data } = await api.get<MembroDaObra[]>(`/obras/${obraId}/membros`);
    return data;
  },
  // POST /api/obras/:obraId/membros  { email, papel }
  async adicionar(obraId: string, email: string, papel: PapelMembro): Promise<MembroDaObra> {
    const { data } = await api.post<MembroDaObra>(`/obras/${obraId}/membros`, { email, papel });
    return data;
  },
  // PATCH /api/obras/:obraId/membros/:usuarioId  { papel }
  async alterarPapel(obraId: string, usuarioId: string, papel: PapelMembro): Promise<void> {
    await api.patch(`/obras/${obraId}/membros/${usuarioId}`, { papel });
  },
  // DELETE /api/obras/:obraId/membros/:usuarioId  (o próprio usuário = sair da obra)
  async remover(obraId: string, usuarioId: string): Promise<void> {
    await api.delete(`/obras/${obraId}/membros/${usuarioId}`);
  },
};
