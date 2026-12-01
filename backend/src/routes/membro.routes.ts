// Caminho: /backend/src/routes/membro.routes.ts
// Membros da obra, aninhados em /api/obras/:obraId/membros (mergeParams para
// ler o :obraId). Herdam o authMiddleware do router de obras.

import { Router } from "express";
import { membroController } from "../controllers/membro.controller.js";
import { asyncHandler } from "../middlewares/async-handler.js";

const obraMembroRoutes = Router({ mergeParams: true });

obraMembroRoutes.get("/", asyncHandler((req, res) => membroController.listar(req, res)));
obraMembroRoutes.post("/", asyncHandler((req, res) => membroController.adicionar(req, res)));
obraMembroRoutes.patch("/:usuarioId", asyncHandler((req, res) => membroController.alterarPapel(req, res)));
obraMembroRoutes.delete("/:usuarioId", asyncHandler((req, res) => membroController.remover(req, res)));

export { obraMembroRoutes };
