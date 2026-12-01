// Caminho: /backend/src/services/etapa.service.ts
// Regra de negócio de Etapas (M3). Toda operação valida a propriedade da
// obra pai em relação ao usuário autenticado (Seção 6.1 do RFC).

import { prisma } from "../lib/prisma.js";
import { AppError } from "../errors/app-error.js";
import { exigirAcesso, obraVisivel } from "./acesso-obra.js";
import type { NivelAcesso } from "./acesso-obra.js";
import type { CreateEtapaInput, UpdateEtapaInput } from "../schemas/etapa.schema.js";

interface EtapaComProgresso {
  id: string;
  nome: string;
  descricao: string | null;
  ordem: number;
  obraId: string;
  totalTarefas: number;
  tarefasConcluidas: number;
  progresso: number; // 0–100 (%)
  /** Materiais vinculados: o front avisa antes de excluir a etapa (RN02). */
  totalMateriaisVinculados: number;
}

export class EtapaService {
  /** Garante que a obra existe e pertence ao usuário. Lança 404 caso contrário. */
  private async assertObraDoUsuario(
    obraId: string,
    usuarioId: string,
    nivel: NivelAcesso = "LEITURA",
  ): Promise<void> {
    await exigirAcesso(obraId, usuarioId, nivel);
  }

  /** Busca uma etapa garantindo que sua obra pertence ao usuário. */
  private async buscarEtapaDoUsuario(etapaId: string, usuarioId: string, nivel: NivelAcesso) {
    const etapa = await prisma.etapa.findFirst({
      where: { id: etapaId, obra: obraVisivel(usuarioId) },
    });
    if (!etapa) {
      throw new AppError("Etapa não encontrada.", 404);
    }
    await exigirAcesso(etapa.obraId, usuarioId, nivel);
    return etapa;
  }

  /** Cria uma etapa na obra informada (validando ownership). */
  public async criar(obraId: string, usuarioId: string, data: CreateEtapaInput) {
    await this.assertObraDoUsuario(obraId, usuarioId, "EDICAO");

    return prisma.etapa.create({
      data: {
        nome: data.nome,
        descricao: data.descricao,
        ordem: data.ordem ?? 0,
        obraId,
      },
    });
  }

  /**
   * Lista as etapas de uma obra com o progresso percentual calculado
   * a partir das tarefas concluídas.
   */
  public async listarPorObra(obraId: string, usuarioId: string): Promise<EtapaComProgresso[]> {
    await this.assertObraDoUsuario(obraId, usuarioId);

    const etapas = await prisma.etapa.findMany({
      where: { obraId },
      orderBy: [{ ordem: "asc" }, { createdAt: "asc" }],
      include: {
        tarefas: { select: { status: true } },
        _count: { select: { vinculos: true } },
      },
    });

    return etapas.map((etapa): EtapaComProgresso => {
      const total = etapa.tarefas.length;
      const concluidas = etapa.tarefas.filter(
        (t: { status: string }) => t.status === "CONCLUIDA",
      ).length;
      const progresso = total === 0 ? 0 : Math.round((concluidas / total) * 100);

      return {
        id: etapa.id,
        nome: etapa.nome,
        descricao: etapa.descricao,
        ordem: etapa.ordem,
        obraId: etapa.obraId,
        totalTarefas: total,
        tarefasConcluidas: concluidas,
        progresso,
        totalMateriaisVinculados: etapa._count.vinculos,
      };
    });
  }

  /** Atualiza uma etapa (validando ownership da obra pai). */
  public async atualizar(etapaId: string, usuarioId: string, data: UpdateEtapaInput) {
    await this.buscarEtapaDoUsuario(etapaId, usuarioId, "EDICAO");

    return prisma.etapa.update({
      where: { id: etapaId },
      data,
    });
  }

  /** Remove uma etapa (validando ownership da obra pai). */
  public async remover(etapaId: string, usuarioId: string): Promise<void> {
    await this.buscarEtapaDoUsuario(etapaId, usuarioId, "EDICAO");
    await prisma.etapa.delete({ where: { id: etapaId } });
  }
}

export const etapaService = new EtapaService();