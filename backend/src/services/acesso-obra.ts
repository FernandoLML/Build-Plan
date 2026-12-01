// Caminho: /backend/src/services/acesso-obra.ts
// Ponto único de autorização por obra (Docs/plano-membros-obra.md).
//
// Quem participa de uma obra:
//  - o DONO, que a criou (Obra.usuarioId);
//  - os membros (ObraMembro), cada um com um papel NESTA obra:
//      GESTOR       lê e altera tudo (menos excluir a obra e gerenciar membros);
//      PROPRIETARIO o cliente: só visualiza e exporta.
//
// Regra das respostas:
//  - quem não participa recebe 404, para não descobrir que a obra existe;
//  - quem participa, mas não tem o papel exigido, recebe 403 (já sabe que ela existe).
//
// Como os services usam:
//  - leituras filtram com `obraVisivel(usuarioId)` (dono OU membro), numa consulta só;
//  - escritas buscam o recurso com esse filtro (404) e chamam `exigirAcesso` (403).

import type { PapelUsuario, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../errors/app-error.js";

/** O que a operação exige: ver, alterar ou ser o dono. */
export type NivelAcesso = "LEITURA" | "EDICAO" | "DONO";

/** O papel de um usuário numa obra. */
export type PapelNaObra = "DONO" | PapelUsuario;

/** Filtro Prisma das obras que o usuário pode ver: as dele e as em que é membro. */
export function obraVisivel(usuarioId: string): Prisma.ObraWhereInput {
  return { OR: [{ usuarioId }, { membros: { some: { usuarioId } } }] };
}

/** Papel do usuário na obra, ou null se ele não participa (ou a obra não existe). */
export async function papelNaObra(obraId: string, usuarioId: string): Promise<PapelNaObra | null> {
  const obra = await prisma.obra.findUnique({
    where: { id: obraId },
    select: { usuarioId: true, membros: { where: { usuarioId }, select: { papel: true } } },
  });
  if (!obra) return null;
  if (obra.usuarioId === usuarioId) return "DONO";
  return obra.membros[0]?.papel ?? null;
}

/** Se o papel alcança o nível exigido. */
export function papelPermite(papel: PapelNaObra, nivel: NivelAcesso): boolean {
  if (nivel === "LEITURA") return true;
  if (nivel === "EDICAO") return papel === "DONO" || papel === "GESTOR";
  return papel === "DONO";
}

/**
 * Garante o nível de acesso do usuário à obra e devolve o papel dele.
 * 404 se não participa; 403 se participa sem o papel exigido.
 */
export async function exigirAcesso(
  obraId: string,
  usuarioId: string,
  nivel: NivelAcesso,
  mensagem404 = "Obra não encontrada.",
): Promise<PapelNaObra> {
  const papel = await papelNaObra(obraId, usuarioId);
  if (!papel) {
    throw new AppError(mensagem404, 404);
  }
  if (!papelPermite(papel, nivel)) {
    throw new AppError(
      nivel === "DONO"
        ? "Apenas o dono da obra pode fazer isso."
        : "Seu papel nesta obra (Proprietário) permite apenas visualizar e exportar.",
      403,
    );
  }
  return papel;
}
