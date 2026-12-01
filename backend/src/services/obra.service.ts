// Caminho: /backend/src/services/obra.service.ts
// Camada de negócio das obras. Consome o Prisma Client e aplica a autorização
// por obra (Seção 6.1 do RFC + Docs/plano-membros-obra.md): o usuário vê as
// obras que criou e aquelas em que é membro. Cada obra volta com `meuPapel`
// (DONO, GESTOR ou PROPRIETARIO) para o frontend saber o que mostrar.

import type { Obra } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../errors/app-error.js";
import { exigirAcesso, obraVisivel, type PapelNaObra } from "./acesso-obra.js";
import type { CreateObraInput, UpdateObraInput } from "../schemas/obra.schema.js";

export type ObraComPapel = Obra & { meuPapel: PapelNaObra };

/** Traz junto só a participação do próprio usuário, para calcular o papel. */
const comMinhaParticipacao = (usuarioId: string) => ({
  membros: { where: { usuarioId }, select: { papel: true } },
});

function comPapel(
  { membros, ...obra }: Obra & { membros: { papel: PapelNaObra }[] },
  usuarioId: string,
): ObraComPapel {
  const meuPapel: PapelNaObra = obra.usuarioId === usuarioId ? "DONO" : (membros[0]?.papel ?? "PROPRIETARIO");
  return { ...obra, meuPapel };
}

export class ObraService {
  /** Lista as obras do usuário: as que ele criou e as compartilhadas com ele. */
  public async listar(usuarioId: string): Promise<ObraComPapel[]> {
    const obras = await prisma.obra.findMany({
      where: obraVisivel(usuarioId),
      include: comMinhaParticipacao(usuarioId),
      orderBy: { createdAt: "desc" },
    });
    return obras.map((obra) => comPapel(obra, usuarioId));
  }

  /** Busca uma obra visível ao usuário (404 se ele não participa). */
  public async buscarPorId(id: string, usuarioId: string): Promise<ObraComPapel> {
    const obra = await prisma.obra.findFirst({
      where: { id, ...obraVisivel(usuarioId) },
      include: comMinhaParticipacao(usuarioId),
    });

    if (!obra) {
      throw new AppError("Obra não encontrada.", 404);
    }

    return comPapel(obra, usuarioId);
  }

  /** Cria uma nova obra; quem cria é o dono. */
  public async criar(usuarioId: string, data: CreateObraInput) {
    return await prisma.obra.create({
      data: { ...data, usuarioId },
    });
  }

  /** Atualiza os dados da obra: dono ou gestor (proprietário recebe 403). */
  public async atualizar(id: string, usuarioId: string, data: UpdateObraInput) {
    await exigirAcesso(id, usuarioId, "EDICAO");

    return prisma.obra.update({
      where: { id },
      data,
    });
  }

  /** Remove a obra e tudo dela (cascata): só o dono. */
  public async remover(id: string, usuarioId: string): Promise<void> {
    await exigirAcesso(id, usuarioId, "DONO");

    await prisma.obra.delete({ where: { id } });
  }
}

export const obraService = new ObraService();
