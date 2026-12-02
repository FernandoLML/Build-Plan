// Caminho: /frontend/src/types/membro.ts
// Membros da obra (espelha GET /api/obras/:obraId/membros) e o formulário.

import { z } from "zod";
import type { PapelNaObra } from "./obra";

export interface MembroDaObra {
  usuarioId: string;
  nome: string;
  email: string;
  papel: PapelNaObra;
}

export type PapelMembro = Exclude<PapelNaObra, "DONO">;

export const adicionarMembroSchema = z.object({
  email: z.string().trim().email("E-mail inválido."),
  papel: z.enum(["GESTOR", "PROPRIETARIO"]),
});

export type AdicionarMembroValues = z.infer<typeof adicionarMembroSchema>;
