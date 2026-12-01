// Caminho: /backend/src/controllers/membro.controller.ts
// Entrada HTTP dos membros da obra. Valida com Zod e delega ao service.

import { Request, Response } from "express";
import { membroService } from "../services/membro.service.js";
import {
  adicionarMembroSchema,
  alterarPapelSchema,
  membroParamSchema,
  obraIdMembroParamSchema,
} from "../schemas/membro.schema.js";

export class MembroController {
  // GET /api/obras/:obraId/membros
  public async listar(req: Request, res: Response): Promise<Response> {
    const { obraId } = obraIdMembroParamSchema.parse(req.params);
    const membros = await membroService.listar(obraId, req.userId);
    return res.status(200).json(membros);
  }

  // POST /api/obras/:obraId/membros  { email, papel }
  public async adicionar(req: Request, res: Response): Promise<Response> {
    const { obraId } = obraIdMembroParamSchema.parse(req.params);
    const data = adicionarMembroSchema.parse(req.body);
    const membro = await membroService.adicionar(obraId, req.userId, data);
    return res.status(201).json(membro);
  }

  // PATCH /api/obras/:obraId/membros/:usuarioId  { papel }
  public async alterarPapel(req: Request, res: Response): Promise<Response> {
    const { obraId, usuarioId } = membroParamSchema.parse(req.params);
    const data = alterarPapelSchema.parse(req.body);
    await membroService.alterarPapel(obraId, req.userId, usuarioId, data);
    return res.status(204).send();
  }

  // DELETE /api/obras/:obraId/membros/:usuarioId
  public async remover(req: Request, res: Response): Promise<Response> {
    const { obraId, usuarioId } = membroParamSchema.parse(req.params);
    await membroService.remover(obraId, req.userId, usuarioId);
    return res.status(204).send();
  }
}

export const membroController = new MembroController();
