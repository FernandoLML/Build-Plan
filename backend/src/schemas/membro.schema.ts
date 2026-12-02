// Caminho: /backend/src/schemas/membro.schema.ts
// Validação das rotas de membros da obra (Docs/plano-membros-obra.md).

import { z } from "zod";

/** Papel de um membro na obra. O dono não entra aqui: ele é Obra.usuarioId. */
export const papelMembroEnum = z.enum(["GESTOR", "PROPRIETARIO"], {
  errorMap: () => ({ message: "Papel inválido. Use GESTOR ou PROPRIETARIO." }),
});

export const adicionarMembroSchema = z.object({
  email: z
    .string({ required_error: "O e-mail é obrigatório." })
    .trim()
    .toLowerCase()
    .email("E-mail inválido."),
  papel: papelMembroEnum,
});

export const alterarPapelSchema = z.object({
  papel: papelMembroEnum,
});

export const obraIdMembroParamSchema = z.object({
  obraId: z.string().uuid("Identificador de obra inválido."),
});

export const membroParamSchema = obraIdMembroParamSchema.extend({
  usuarioId: z.string().uuid("Identificador de usuário inválido."),
});

export type AdicionarMembroInput = z.infer<typeof adicionarMembroSchema>;
export type AlterarPapelInput = z.infer<typeof alterarPapelSchema>;
