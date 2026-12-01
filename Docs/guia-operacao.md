# Guia de operação do Build-Plan

Referência rápida para rodar, inspecionar e localizar qualquer parte do sistema: portas, variáveis de ambiente, banco de dados, pgAdmin e o mapa de todas as rotas (do botão no frontend até o arquivo no backend).

Para instalar a produção do zero, ver [deploy/README.md](../deploy/README.md). Para a arquitetura em detalhe, ver [arquitetura-raio-x.md](arquitetura-raio-x.md).

## 1. Portas

| Serviço | Desenvolvimento (sua máquina) | Produção (EC2) | Quem acessa em produção |
|---|---|---|---|
| Frontend (Vite) | `5173` | Vercel (HTTPS) | Público |
| API (Express) | `3333` | `127.0.0.1:3333` | Só o Nginx do host |
| Nginx | — | `80` e `443` | Público (80 só redireciona para 443) |
| PostgreSQL | `5432` (variável `POSTGRES_PORT`) | `5432` só na rede interna do Docker, **sem porta publicada** | Só a API e o `migrate` |
| pgAdmin | `5050` (variável `PGADMIN_PORT`) | não existe | — |
| Prometheus | — | `127.0.0.1:9090` | Túnel SSH |
| Grafana | — | `127.0.0.1:3000` | Túnel SSH |

O Security Group da AWS libera só `22` (seu IP), `80` e `443`. Em produção o banco não tem porta exposta de propósito: nada fora da rede interna do Docker consegue chegar a ele.

## 2. Variáveis de ambiente

| Arquivo | Variável | Para quê |
|---|---|---|
| `.env` (raiz) | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` | Postgres local do `docker-compose.yml` |
| `.env` (raiz) | `PGADMIN_DEFAULT_EMAIL`, `PGADMIN_DEFAULT_PASSWORD`, `PGADMIN_PORT` | Login e porta do pgAdmin local |
| `backend/.env` | `DATABASE_URL` | **Onde está o banco.** Única fonte para o Prisma (`prisma/schema.prisma`, linha 13) |
| `backend/.env` | `JWT_SECRET`, `JWT_EXPIRES_IN` | Assinatura e validade do token (8 h) |
| `backend/.env` | `CORS_ORIGINS` | Origens do frontend autorizadas a chamar a API |
| `backend/.env` | `SINAPI_UF_PADRAO`, `SINAPI_MES_PADRAO`, `SINAPI_ANO_PADRAO`, `SINAPI_REGIME_PADRAO` | Competência usada na precificação (padrão SC, 09/2026, não desonerado) |
| `backend/.env` | `SMTP_*`, `EMAIL_REMETENTE`, `FRONTEND_URL` | E-mail de recuperação de senha (vazio = envio desligado) |
| `backend/.env.test` | `DATABASE_URL` | Banco **de teste** (`schema=test_buildplan`), usado por `npm test` |
| `frontend/.env` / Vercel | `VITE_API_URL` | Endereço da API, embutido no build |
| `deploy/.env` (EC2) | as do backend + `GRAFANA_ADMIN_PASSWORD`, `COMPOSE_PROFILES`, `API_IMAGE`, `TOOLS_IMAGE` | Produção |

Todas são validadas na subida da API por [backend/src/config/env.ts](../backend/src/config/env.ts). Em produção a API **se recusa a iniciar** com segredo fraco, senha de exemplo na `DATABASE_URL` ou origem `http://`/`localhost` no `CORS_ORIGINS`, e o log diz qual variável corrigir.

## 3. Banco de dados

### Formato da conexão

```
DATABASE_URL="postgresql://USUARIO:SENHA@HOST:PORTA/BANCO?schema=public"
```

- Desenvolvimento: `HOST=localhost`, `PORTA=5432` (o contêiner `buildplan_postgres`).
- Produção: `HOST=postgres`, o nome do serviço na rede do Docker Compose (montado em `deploy/docker-compose.prod.yml`).

### Como mudar onde o banco está hospedado

O código não sabe onde o banco está: ele só lê a `DATABASE_URL`. Mudar de lugar (por exemplo, para o **AWS RDS**, um banco gerenciado) é uma troca de configuração:

1. Criar o banco PostgreSQL no novo local, liberando a porta 5432 **só** para a EC2 (Security Group).
2. Gerar um backup do banco atual: `deploy/backup.sh`.
3. Aplicar as migrações no novo banco: `npx prisma migrate deploy` com a nova `DATABASE_URL`.
4. Restaurar os dados do backup no novo banco (`psql` com o arquivo `.sql.gz`, como na seção "Restaurar" do deploy/README.md).
5. Trocar a `DATABASE_URL` no `deploy/.env` (e remover o serviço `postgres` do compose, se não for mais usado).
6. Recriar a API: `docker compose -f docker-compose.prod.yml up -d`. O health-check confirma a conexão.

Nenhuma linha de código muda. O mesmo vale para o desenvolvimento: basta apontar o `backend/.env` para outro servidor.

### Acessar o banco

**Desenvolvimento, pelo pgAdmin (interface web):**

1. Na raiz do projeto: `docker compose up -d postgres pgadmin`.
2. Abrir **http://localhost:5050** e entrar com `PGADMIN_DEFAULT_EMAIL` e `PGADMIN_DEFAULT_PASSWORD` do `.env` da raiz.
3. *Add New Server* > aba **Connection**:
   - Host: **`postgres`** (nome do serviço na rede `buildplan_network`; `localhost` não funciona, porque dentro do contêiner do pgAdmin `localhost` é o próprio pgAdmin)
   - Port: `5432`
   - Username / Password: `POSTGRES_USER` / `POSTGRES_PASSWORD` do `.env`
4. As tabelas ficam em *Databases > (POSTGRES_DB) > Schemas > public > Tables*. Os nomes estão em snake_case (`vinculo_material_etapa`, `lista_compras`, `item_compra`...), por causa do `@@map` do `schema.prisma`.

Alternativa sem pgAdmin: `cd backend && npx prisma studio` (abre em http://localhost:5555).

**Produção (sem pgAdmin, de propósito):** pela linha de comando, dentro da EC2:

```bash
cd ~/Build-Plan/deploy
docker compose -f docker-compose.prod.yml exec postgres sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'
# \dt lista as tabelas · SELECT count(*) FROM obra; · \q sai
```

Expor o pgAdmin em produção abriria mais uma porta e mais uma senha para proteger. Para consultas pontuais, o `psql` pelo SSH (ou pelo Gerenciador de sessões do Systems Manager) basta.

## 4. Mapa das rotas

Todas as rotas ficam sob `/api` ([backend/src/app.ts](../backend/src/app.ts), linhas 101 a 113) e, exceto as de `/auth` (login, cadastro, recuperação) e `/health`, exigem o token (`authMiddleware`). A coluna **Frontend** é a função em `frontend/src/api/` que faz a chamada; o caminho completo segue a ordem rota → controller → service.

### Autenticação e conta

| Método e caminho | Rota (backend/src/routes) | Controller → service | Frontend |
|---|---|---|---|
| `POST /api/auth/register` | `auth.routes.ts:12` | `authController.registrar` → `auth.service` | `api/auth.ts:21` |
| `POST /api/auth/login` | `auth.routes.ts:13` | `authController.login` → `auth.service` | `api/auth.ts:16` |
| `POST /api/auth/esqueci-senha` | `auth.routes.ts:14` | `authController.esqueciSenha` → `recuperacao-senha.service` | `api/auth.ts:32` |
| `POST /api/auth/redefinir-senha` | `auth.routes.ts:15` | `authController.redefinirSenha` → `recuperacao-senha.service` | `api/auth.ts:38` |
| `GET /api/auth/me` | `auth.routes.ts:17` | `authController.perfil` → `auth.service` | `api/auth.ts:26` |
| `PUT /api/auth/me` | `auth.routes.ts:18` | `authController.atualizarPerfil` → `conta.service` | `api/auth.ts:44` |
| `DELETE /api/auth/me` | `auth.routes.ts:19` | `authController.excluirConta` → `conta.service` | `api/auth.ts:50` |

### Obras, etapas e tarefas

| Método e caminho | Rota | Controller | Frontend |
|---|---|---|---|
| `GET /api/obras` | `obra.routes.ts:21` | `obraController.listar` | `api/obras.ts:6` |
| `GET /api/obras/:id` | `obra.routes.ts:22` | `obraController.buscarPorId` | `api/obras.ts:10` |
| `POST /api/obras` | `obra.routes.ts:23` | `obraController.criar` | `api/obras.ts:14` |
| `PUT /api/obras/:id` | `obra.routes.ts:24` | `obraController.atualizar` | `api/obras.ts:18` |
| `DELETE /api/obras/:id` | `obra.routes.ts:25` | `obraController.remover` | `api/obras.ts:22` |
| `GET /api/obras/:obraId/dashboard` | `dashboard.routes.ts:12` | `dashboardController.obter` | `api/dashboard.ts:9` |
| `GET /api/obras/:obraId/etapas` | `etapa.routes.ts:18` | `etapaController.listar` | `api/materiais.ts:43` |
| `POST /api/obras/:obraId/etapas` | `etapa.routes.ts:19` | `etapaController.criar` | `api/materiais.ts:49` |
| `PUT /api/etapas/:etapaId` | `etapa.routes.ts:25` | `etapaController.atualizar` | — |
| `DELETE /api/etapas/:etapaId` | `etapa.routes.ts:26` | `etapaController.remover` | `api/materiais.ts:55` |
| `GET /api/etapas/:etapaId/tarefas` | `tarefa.routes.ts:14` | `tarefaController.listarPorEtapa` | `api/tarefas.ts:12` |
| `POST /api/etapas/:etapaId/tarefas` | `tarefa.routes.ts:15` | `tarefaController.criar` | `api/tarefas.ts:18` |
| `PUT /api/tarefas/:id` | `tarefa.routes.ts:22` | `tarefaController.atualizar` | `api/tarefas.ts:24` |
| `DELETE /api/tarefas/:id` | `tarefa.routes.ts:23` | `tarefaController.remover` | `api/tarefas.ts:30` |

### Materiais, memorial, vínculos e rastreabilidade

| Método e caminho | Rota | Controller | Frontend |
|---|---|---|---|
| `GET /api/obras/:obraId/materiais` | `material.routes.ts:15` | `materialController.listar` | `api/materiais.ts:18` |
| `POST /api/obras/:obraId/materiais` | `material.routes.ts:16` | `materialController.criar` | `api/materiais.ts:24` |
| `POST /api/obras/:obraId/materiais/preview-memorial` | `memorial.routes.ts:13` | `memorialController.preview` | `api/memorial.ts:14` |
| `POST /api/obras/:obraId/materiais/importar-memorial` | `memorial.routes.ts:19` | `memorialController.importar` | `api/memorial.ts:22` |
| `GET /api/materiais/:id` | `material.routes.ts:22` | `materialController.buscarPorId` | — |
| `PUT /api/materiais/:id` | `material.routes.ts:23` | `materialController.atualizar` | `api/materiais.ts:30` |
| `DELETE /api/materiais/:id` | `material.routes.ts:24` | `materialController.remover` | `api/materiais.ts:36` |
| `GET /api/etapas/:etapaId/materiais` | `vinculo.routes.ts:16` | `vinculoMaterialController.listarPorEtapa` | `api/materiais.ts:62` |
| `POST /api/etapas/:etapaId/materiais` | `vinculo.routes.ts:17` | `vinculoMaterialController.criar` | `api/materiais.ts:68` |
| `PATCH /api/vinculos/:id/status` | `vinculo.routes.ts:23` | `vinculoMaterialController.atualizarStatus` | `api/rastreabilidade.ts:14` |
| `DELETE /api/vinculos/:id` | `vinculo.routes.ts:24` | `vinculoMaterialController.remover` | `api/materiais.ts:74` |
| `GET /api/vinculos/:id/logs` | `vinculo.routes.ts:27` | `logController.porVinculo` | `api/rastreabilidade.ts:20` |
| `GET /api/obras/:obraId/logs` | `log.routes.ts:13` | `logController.porObra` | — |

### Membros da obra

O dono gerencia; qualquer participante lista; um membro pode remover a si mesmo (sair da obra). Autorização em `services/acesso-obra.ts`.

| Método e caminho | Rota | Controller | Frontend |
|---|---|---|---|
| `GET /api/obras/:obraId/membros` | `membro.routes.ts:11` | `membroController.listar` | `api/membros.ts` (`listar`) |
| `POST /api/obras/:obraId/membros` | `membro.routes.ts:12` | `membroController.adicionar` | `api/membros.ts` (`adicionar`) |
| `PATCH /api/obras/:obraId/membros/:usuarioId` | `membro.routes.ts:13` | `membroController.alterarPapel` | `api/membros.ts` (`alterarPapel`) |
| `DELETE /api/obras/:obraId/membros/:usuarioId` | `membro.routes.ts:14` | `membroController.remover` | `api/membros.ts` (`remover`) |

### Compras, exportação e SINAPI

| Método e caminho | Rota | Controller | Frontend |
|---|---|---|---|
| `POST /api/etapas/:etapaId/lista-compras` | `lista-compras.routes.ts:16` | `listaComprasController.gerar` | `api/compras.ts:19` |
| `GET /api/obras/:obraId/listas-compras` | `lista-compras.routes.ts:20` | `listaComprasController.listarPorObra` | `api/compras.ts:13` |
| `GET /api/listas-compras/:id` | `lista-compras.routes.ts:26` | `listaComprasController.buscar` | — |
| `DELETE /api/listas-compras/:id` | `lista-compras.routes.ts:27` | `listaComprasController.remover` | `api/compras.ts:25` |
| `GET /api/listas-compras/:id/export.csv` | `lista-compras.routes.ts:30` | `exportController.listaComprasCsv` | `api/compras.ts:41` |
| `GET /api/listas-compras/:id/export.xlsx?tema=cor\|pb` | `lista-compras.routes.ts:32` | `exportController.listaComprasXlsx` | `api/compras.ts:49` |
| `GET /api/listas-compras/:id/export.pdf?tema=cor\|pb` | `lista-compras.routes.ts:33` | `exportController.listaComprasPdf` | `api/compras.ts:58` |
| `POST /api/listas-compras/:listaId/itens` | `item-compra.routes.ts:15` | `itemCompraController.adicionar` | — |
| `PATCH /api/itens-compra/:id` | `item-compra.routes.ts:21` | `itemCompraController.atualizar` | `api/compras.ts:30` |
| `DELETE /api/itens-compra/:id` | `item-compra.routes.ts:22` | `itemCompraController.remover` | `api/compras.ts:36` |
| `GET /api/sinapi?q=&uf=&regime=&limit=` | `modules/sinapi/sinapi.routes.ts:12` | `getSinapi` → `sinapi.service` | `api/sinapi.ts:10` |

### Infraestrutura

| Método e caminho | Onde | Para quê |
|---|---|---|
| `GET /api/health` | `app.ts:96` → `health.controller.ts` | Health-check do deploy e do monitoramento |
| `GET /metrics` | `lib/metricas.ts` | Métricas para o Prometheus; bloqueada no Nginx e recusada quando chega por proxy |

## 5. Exportação da lista de compras, em detalhe

Caminho completo do botão "Exportar" até o arquivo baixado:

1. **Tela**: `frontend/src/components/compras/ExportacaoCard.tsx` (função `exportar`; a caixa "preto e branco" define `tema=pb`).
2. **Chamada**: `frontend/src/api/compras.ts:49` (Excel) e `:58` (PDF), com `responseType: "blob"`, porque a resposta é um arquivo binário.
3. **Rota**: `backend/src/routes/lista-compras.routes.ts:32` e `:33`, protegidas pelo `authMiddleware` da linha 24.
4. **Controller**: `backend/src/controllers/export.controller.ts`, que valida o `id` e o `tema` com Zod e define os **cabeçalhos HTTP da resposta** (linhas 39 a 42):
   - `Content-Type`: `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (Excel) ou `application/pdf`;
   - `Content-Disposition: attachment; filename="..."`: faz o navegador baixar o arquivo com esse nome;
   - `Content-Length`: tamanho do arquivo em bytes.
5. **Service**: `backend/src/services/export.service.ts`, que confere a posse da lista e carrega obra, etapa e itens.
6. **Geração**: `backend/src/services/export/lista-compras.xlsx.ts` (exceljs) e `lista-compras.pdf.ts` (pdfkit), com a paleta de `export/marca.ts`.
7. **Download**: `frontend/src/lib/download.ts` (`baixarBlob`) cria uma URL temporária e dispara o download.

**Cabeçalho da tabela de itens** (as colunas do arquivo):

| Excel (`COLUNAS`, `lista-compras.xlsx.ts:39`) | PDF (`COLUNAS_PDF`, `lista-compras.pdf.ts:41`) |
|---|---|
| Código SINAPI | Cód. SINAPI |
| Descrição do Insumo | Descrição do Insumo |
| Unidade | Unid. |
| Quantidade | Quantidade |
| Preço Unitário | Preço Unitário |
| Subtotal | Subtotal |
| Origem do Preço | Origem |

A coluna "Origem" diz de onde veio o preço: **SINAPI**, **MANUAL** (informado pelo usuário) ou **PENDENTE** (sem preço, fica fora do total).

## 6. Comandos do dia a dia

### Desenvolvimento

```bash
docker compose up -d postgres pgadmin     # banco e pgAdmin (raiz do projeto)
cd backend && npm run dev                 # API em http://localhost:3333
cd frontend && npm run dev                # site em http://localhost:5173
cd backend && npm test                    # testes no banco de TESTE (.env.test)
cd backend && npm run test:coverage       # idem, com cobertura
cd frontend && npm run test:coverage
```

Nunca rode `npm run test:ci` na sua máquina: ele usa a `DATABASE_URL` do ambiente, sem o `.env.test`, e é só para o CI.

### Produção (dentro da EC2, em `~/Build-Plan/deploy`)

```bash
./verificar-producao.sh buildplan-api.duckdns.org        # confere tudo de uma vez
docker compose -f docker-compose.prod.yml ps              # contêineres
docker compose -f docker-compose.prod.yml logs -f api     # logs da API
./deploy.sh latest                                        # atualiza para a última versão
./deploy.sh <hash-do-commit>                              # volta para uma versão anterior
./backup.sh                                               # backup manual
```
