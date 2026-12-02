// Caminho: /backend/src/services/membro.service.ts
// Membros da obra (Docs/plano-membros-obra.md). O dono adiciona pelo e-mail de
// uma conta que já existe, escolhe o papel (GESTOR ou PROPRIETARIO), troca o
// papel e remove. Um membro pode sair da obra por conta própria.

import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../errors/app-error.js";
import { exigirAcesso } from "./acesso-obra.js";
import type { AdicionarMembroInput, AlterarPapelInput } from "../schemas/membro.schema.js";

const USUARIO_PUBLICO = { id: true, nome: true, email: true } as const;

export interface MembroDaObra {
  usuarioId: string;
  nome: string;
  email: string;
  papel: "DONO" | "GESTOR" | "PROPRIETARIO";
}

export class MembroService {
  /** Dono + membros da obra. Qualquer participante pode ver quem participa. */
  public async listar(obraId: string, usuarioId: string): Promise<MembroDaObra[]> {
    await exigirAcesso(obraId, usuarioId, "LEITURA");

    const obra = await prisma.obra.findUniqueOrThrow({
      where: { id: obraId },
      select: {
        usuario: { select: USUARIO_PUBLICO },
        membros: { orderBy: { createdAt: "asc" }, select: { papel: true, usuario: { select: USUARIO_PUBLICO } } },
      },
    });

    const linha = (u: { id: string; nome: string; email: string }, papel: MembroDaObra["papel"]) => ({
      usuarioId: u.id,
      nome: u.nome,
      email: u.email,
      papel,
    });
    return [linha(obra.usuario, "DONO"), ...obra.membros.map((m) => linha(m.usuario, m.papel))];
  }

  /** Adiciona uma conta existente à obra. Só o dono. */
  public async adicionar(obraId: string, usuarioId: string, data: AdicionarMembroInput): Promise<MembroDaObra> {
    await exigirAcesso(obraId, usuarioId, "DONO");

    const convidado = await prisma.usuario.findUnique({
      where: { email: data.email },
      select: USUARIO_PUBLICO,
    });
    // Revela se o e-mail tem conta, mas só para o dono de uma obra e sob o
    // rate limit geral. O convite por link, que evitaria isso, fica como evolução.
    if (!convidado) {
      throw new AppError("Nenhum usuário cadastrado com este e-mail.", 404);
    }
    if (convidado.id === usuarioId) {
      throw new AppError("Você já é o dono desta obra.", 400);
    }

    try {
      await prisma.obraMembro.create({
        data: { obraId, usuarioId: convidado.id, papel: data.papel },
      });
    } catch (err) {
      // @@unique([obraId, usuarioId]): a pessoa já participa da obra.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError("Este usuário já participa da obra.", 409);
      }
      throw err;
    }

    return { usuarioId: convidado.id, nome: convidado.nome, email: convidado.email, papel: data.papel };
  }

  /** Troca o papel de um membro. Só o dono. */
  public async alterarPapel(
    obraId: string,
    usuarioId: string,
    membroId: string,
    data: AlterarPapelInput,
  ): Promise<void> {
    await exigirAcesso(obraId, usuarioId, "DONO");
    const { count } = await prisma.obraMembro.updateMany({
      where: { obraId, usuarioId: membroId },
      data: { papel: data.papel },
    });
    if (count === 0) {
      throw new AppError("Membro não encontrado nesta obra.", 404);
    }
  }

  /**
   * Remove um membro. O dono remove qualquer um; um membro pode remover a si
   * mesmo (sair da obra). Os logs que ele gerou continuam no histórico.
   */
  public async remover(obraId: string, usuarioId: string, membroId: string): Promise<void> {
    const saindo = membroId === usuarioId;
    await exigirAcesso(obraId, usuarioId, saindo ? "LEITURA" : "DONO");

    const { count } = await prisma.obraMembro.deleteMany({ where: { obraId, usuarioId: membroId } });
    if (count === 0) {
      // O dono tentando "sair" da própria obra também cai aqui: ele não é membro.
      throw new AppError(
        saindo ? "O dono não pode sair da própria obra." : "Membro não encontrado nesta obra.",
        saindo ? 400 : 404,
      );
    }
  }
}

export const membroService = new MembroService();
