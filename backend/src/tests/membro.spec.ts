// Caminho: /backend/src/tests/membro.spec.ts
// Membros da obra e autorização por papel (Docs/plano-membros-obra.md):
//  - o dono gerencia os membros pelo e-mail de contas existentes;
//  - GESTOR lê e altera, PROPRIETARIO só lê e exporta (escrita → 403);
//  - quem não participa recebe 404 em tudo, como antes.

import { describe, it, expect, beforeEach } from "@jest/globals";
import request from "supertest";
import { app } from "../app.js";
import { prisma } from "../lib/prisma.js";
import {
  criarEtapa,
  criarMaterial,
  criarObra,
  criarUsuarioAutenticado,
  type UsuarioAutenticado,
} from "./helpers/auth.helper.js";

const auth = (u: UsuarioAutenticado) => ({ Authorization: `Bearer ${u.token}` });

async function adicionarMembro(dono: UsuarioAutenticado, obraId: string, email: string, papel: string) {
  return request(app).post(`/api/obras/${obraId}/membros`).set(auth(dono)).send({ email, papel });
}

describe("Membros da obra", () => {
  let dono: UsuarioAutenticado;
  let convidado: UsuarioAutenticado;
  let obraId: string;

  beforeEach(async () => {
    dono = await criarUsuarioAutenticado("dono");
    convidado = await criarUsuarioAutenticado("convidado");
    obraId = await criarObra(dono.token, "Obra Compartilhada");
  });

  it("o dono adiciona uma conta existente pelo e-mail (201) e ela aparece na lista", async () => {
    const res = await adicionarMembro(dono, obraId, convidado.email.toUpperCase(), "GESTOR");
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ usuarioId: convidado.usuarioId, papel: "GESTOR" });

    const lista = await request(app).get(`/api/obras/${obraId}/membros`).set(auth(convidado));
    expect(lista.status).toBe(200);
    expect(lista.body.map((m: { papel: string }) => m.papel)).toEqual(["DONO", "GESTOR"]);
    expect(lista.body[0]).toMatchObject({ usuarioId: dono.usuarioId });
  });

  it("recusa e-mail sem conta (404), o próprio dono (400), duplicado (409) e papel inválido (400)", async () => {
    expect((await adicionarMembro(dono, obraId, "ninguem@buildplan.test", "GESTOR")).status).toBe(404);
    expect((await adicionarMembro(dono, obraId, dono.email, "GESTOR")).status).toBe(400);
    expect((await adicionarMembro(dono, obraId, convidado.email, "PROPRIETARIO")).status).toBe(201);
    expect((await adicionarMembro(dono, obraId, convidado.email, "GESTOR")).status).toBe(409);
    expect((await adicionarMembro(dono, obraId, convidado.email, "DONO")).status).toBe(400);
  });

  it("só o dono gerencia membros: gestor recebe 403 e quem não participa recebe 404", async () => {
    const estranho = await criarUsuarioAutenticado("estranho");
    await adicionarMembro(dono, obraId, convidado.email, "GESTOR");

    expect((await adicionarMembro(convidado, obraId, estranho.email, "GESTOR")).status).toBe(403);
    expect((await adicionarMembro(estranho, obraId, convidado.email, "GESTOR")).status).toBe(404);
    const lista = await request(app).get(`/api/obras/${obraId}/membros`).set(auth(estranho));
    expect(lista.status).toBe(404);
  });

  it("o dono troca o papel e remove o membro (204), que perde o acesso (404)", async () => {
    await adicionarMembro(dono, obraId, convidado.email, "PROPRIETARIO");

    const troca = await request(app)
      .patch(`/api/obras/${obraId}/membros/${convidado.usuarioId}`)
      .set(auth(dono))
      .send({ papel: "GESTOR" });
    expect(troca.status).toBe(204);
    const obra = await request(app).get(`/api/obras/${obraId}`).set(auth(convidado));
    expect(obra.body.meuPapel).toBe("GESTOR");

    const remove = await request(app).delete(`/api/obras/${obraId}/membros/${convidado.usuarioId}`).set(auth(dono));
    expect(remove.status).toBe(204);
    expect((await request(app).get(`/api/obras/${obraId}`).set(auth(convidado))).status).toBe(404);
  });

  it("o membro pode sair da obra; o dono não pode sair da própria obra (400)", async () => {
    await adicionarMembro(dono, obraId, convidado.email, "PROPRIETARIO");

    const sair = await request(app).delete(`/api/obras/${obraId}/membros/${convidado.usuarioId}`).set(auth(convidado));
    expect(sair.status).toBe(204);

    const donoSai = await request(app).delete(`/api/obras/${obraId}/membros/${dono.usuarioId}`).set(auth(dono));
    expect(donoSai.status).toBe(400);
  });

  it("alterar ou remover quem não é membro responde 404", async () => {
    const troca = await request(app)
      .patch(`/api/obras/${obraId}/membros/${convidado.usuarioId}`)
      .set(auth(dono))
      .send({ papel: "GESTOR" });
    expect(troca.status).toBe(404);
    const remove = await request(app).delete(`/api/obras/${obraId}/membros/${convidado.usuarioId}`).set(auth(dono));
    expect(remove.status).toBe(404);
  });
});

describe("Autorização por papel na obra", () => {
  let dono: UsuarioAutenticado;
  let gestor: UsuarioAutenticado;
  let proprietario: UsuarioAutenticado;
  let estranho: UsuarioAutenticado;
  let obraId: string;
  let etapaId: string;
  let materialId: string;
  let vinculoId: string;
  let listaId: string;

  beforeEach(async () => {
    [dono, gestor, proprietario, estranho] = await Promise.all([
      criarUsuarioAutenticado("dono"),
      criarUsuarioAutenticado("gestor"),
      criarUsuarioAutenticado("proprietario"),
      criarUsuarioAutenticado("estranho"),
    ]);
    obraId = await criarObra(dono.token, "Obra com Equipe");
    etapaId = await criarEtapa(dono.token, obraId, "Fundação", 0);
    materialId = await criarMaterial(dono.token, obraId, { quantidade: 100 });
    const vinculo = await request(app)
      .post(`/api/etapas/${etapaId}/materiais`)
      .set(auth(dono))
      .send({ materialId, etapaId, quantidade: 10 });
    vinculoId = vinculo.body.id;
    listaId = (await request(app).post(`/api/etapas/${etapaId}/lista-compras`).set(auth(dono))).body.id;
    await adicionarMembro(dono, obraId, gestor.email, "GESTOR");
    await adicionarMembro(dono, obraId, proprietario.email, "PROPRIETARIO");
  });

  it("a obra aparece para os membros com o papel de cada um", async () => {
    for (const [usuario, papel] of [
      [dono, "DONO"],
      [gestor, "GESTOR"],
      [proprietario, "PROPRIETARIO"],
    ] as const) {
      const res = await request(app).get("/api/obras").set(auth(usuario));
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]).toMatchObject({ id: obraId, meuPapel: papel });
    }
    expect((await request(app).get("/api/obras").set(auth(estranho))).body).toEqual([]);
  });

  it("o proprietário lê e exporta tudo (200)", async () => {
    const leituras = [
      `/api/obras/${obraId}`,
      `/api/obras/${obraId}/dashboard`,
      `/api/obras/${obraId}/etapas`,
      `/api/obras/${obraId}/materiais`,
      `/api/obras/${obraId}/listas-compras`,
      `/api/obras/${obraId}/logs`,
      `/api/etapas/${etapaId}/materiais`,
      `/api/etapas/${etapaId}/tarefas`,
      `/api/materiais/${materialId}`,
      `/api/vinculos/${vinculoId}/logs`,
      `/api/listas-compras/${listaId}`,
      `/api/listas-compras/${listaId}/export.csv`,
      `/api/listas-compras/${listaId}/export.xlsx`,
      `/api/listas-compras/${listaId}/export.pdf?tema=pb`,
    ];
    for (const url of leituras) {
      const res = await request(app).get(url).set(auth(proprietario));
      expect([url, res.status]).toEqual([url, 200]);
    }
  });

  it("o proprietário não altera nada (403)", async () => {
    const itemId = (await prisma.itemCompra.findFirstOrThrow({ where: { listaComprasId: listaId } })).id;
    const escritas = [
      request(app).put(`/api/obras/${obraId}`).send({ nome: "Outro nome" }),
      request(app).post(`/api/obras/${obraId}/etapas`).send({ nome: "Alvenaria" }),
      request(app).put(`/api/etapas/${etapaId}`).send({ nome: "Fundação 2" }),
      request(app).post(`/api/etapas/${etapaId}/tarefas`).send({ titulo: "Escavar" }),
      request(app).post(`/api/obras/${obraId}/materiais`).send({ nome: "Areia", unidade: "m3" }),
      request(app).put(`/api/materiais/${materialId}`).send({ nome: "Cimento 2" }),
      request(app).post(`/api/etapas/${etapaId}/materiais`).send({ materialId, etapaId, quantidade: 1 }),
      request(app).patch(`/api/vinculos/${vinculoId}/status`).send({ status: "RECEBIDO" }),
      request(app).post(`/api/etapas/${etapaId}/lista-compras`),
      request(app).patch(`/api/itens-compra/${itemId}`).send({ precoUnitario: 10 }),
      request(app).post(`/api/listas-compras/${listaId}/itens`).send({ descricao: "Prego", unidade: "kg", quantidade: 1 }),
      request(app).delete(`/api/listas-compras/${listaId}`),
      request(app)
        .post(`/api/obras/${obraId}/materiais/preview-memorial`)
        .set("Content-Type", "text/csv")
        .send("nome;unidade;quantidade\nAreia;m3;2"),
      request(app).delete(`/api/obras/${obraId}`),
    ];
    for (const [indice, chamada] of escritas.entries()) {
      const res = await chamada.set(auth(proprietario));
      expect([indice, res.status]).toEqual([indice, 403]); // o índice aponta qual chamada falhou
    }
  });

  it("o gestor altera a obra (2xx), mas não a exclui nem gerencia membros (403)", async () => {
    expect((await request(app).put(`/api/obras/${obraId}`).set(auth(gestor)).send({ nome: "Obra 2" })).status).toBe(200);
    expect((await request(app).post(`/api/obras/${obraId}/etapas`).set(auth(gestor)).send({ nome: "Alvenaria" })).status).toBe(201);
    const status = await request(app).patch(`/api/vinculos/${vinculoId}/status`).set(auth(gestor)).send({ status: "RECEBIDO" });
    expect(status.status).toBe(200);
    expect((await request(app).post(`/api/etapas/${etapaId}/lista-compras`).set(auth(gestor))).status).toBe(201);

    expect((await request(app).delete(`/api/obras/${obraId}`).set(auth(gestor))).status).toBe(403);
    expect((await adicionarMembro(gestor, obraId, estranho.email, "GESTOR")).status).toBe(403);
  });

  it("o log registra o membro que mudou o status, e fica no histórico se ele excluir a conta", async () => {
    await request(app).patch(`/api/vinculos/${vinculoId}/status`).set(auth(gestor)).send({ status: "RECEBIDO" });

    const logs = await request(app).get(`/api/vinculos/${vinculoId}/logs`).set(auth(dono));
    expect(logs.body.at(-1).usuario).toMatchObject({ id: gestor.usuarioId });

    const exclusao = await request(app).delete("/api/auth/me").set(auth(gestor)).send({ senha: "senhaForte123" });
    expect(exclusao.status).toBe(204);

    const depois = await request(app).get(`/api/vinculos/${vinculoId}/logs`).set(auth(dono));
    expect(depois.status).toBe(200);
    expect(depois.body.at(-1)).toMatchObject({ statusNovo: "RECEBIDO", usuarioId: null, usuario: null });
    expect(await prisma.obraMembro.count({ where: { usuarioId: gestor.usuarioId } })).toBe(0);
  });

  it("quem não participa continua recebendo 404, em leitura e escrita", async () => {
    expect((await request(app).get(`/api/obras/${obraId}`).set(auth(estranho))).status).toBe(404);
    expect((await request(app).get(`/api/listas-compras/${listaId}/export.pdf`).set(auth(estranho))).status).toBe(404);
    expect((await request(app).put(`/api/obras/${obraId}`).set(auth(estranho)).send({ nome: "Obra X" })).status).toBe(404);
    expect((await request(app).patch(`/api/vinculos/${vinculoId}/status`).set(auth(estranho)).send({ status: "RECEBIDO" })).status).toBe(404);
  });
});
