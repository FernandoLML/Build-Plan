# Evidências: cobertura de testes, CI/CD e monitoramento

Capturas feitas em 03/12/2026, com o sistema em produção (API na AWS EC2, commit
[`36689fe`](https://github.com/FernandoLML/Build-Plan/commit/36689fe)). Nenhuma imagem
mostra senha, token ou variável de ambiente.

| Seção | O que comprova |
|---|---|
| [Cobertura de testes](#cobertura-de-testes) | Metas da disciplina atingidas (75% backend / 25% frontend) e Quality Gate do SonarCloud aprovado |
| [CI/CD](#cicd) | Pipeline no GitHub Actions: testes, análise estática e deploy automático na EC2 |
| [Monitoramento](#monitoramento) | Prometheus coletando métricas da API e painel no Grafana; `/metrics` fechado para a internet |

---

## Cobertura de testes

**Resumo:** 465 testes automatizados (276 no backend, 189 no frontend). No SonarCloud,
a cobertura total é de 82,7%, com notas A em segurança, confiabilidade e
manutenibilidade e 0,0% de duplicação.

| Camada | Ferramenta | Cobertura de linhas | Meta |
|---|---|---|---|
| Backend | Jest + Supertest (banco PostgreSQL de teste) | 97,1% local · 94,5% no SonarCloud | 75% |
| Frontend | Vitest + Testing Library | 72,5% local · 72,0% no SonarCloud | 25% |

Os testes exercitam as regras de negócio, e não só as linhas de código. Alguns exemplos:
- o saldo do material nunca é ultrapassado, nem com dois pedidos ao mesmo tempo;
- o status segue Previsto → Recebido → Aplicado, um passo por vez;
- a matriz de permissões por obra responde 404 para quem não participa e 403 para quem tem papel sem permissão;
- a lista de compras guarda os valores do momento em que foi gerada;
- a exportação gera Excel e PDF.

O local e o SonarCloud medem coisas um pouco diferentes, por isso os números não batem
exatamente. O valor local vem da ferramenta de cada camada (Jest ou Vitest). O SonarCloud
calcula sobre as linhas que ele próprio considera executáveis.

### SonarCloud: visão geral da `main`

Quality Gate aprovado, 0 problemas abertos e notas A/A/A.

![SonarCloud: Quality Gate aprovado, notas A e cobertura de 82,7%](evidencias/01-sonar-visao-geral.png)

### SonarCloud: cobertura por pasta

Backend com 94,5% e frontend com 72,0%. As pastas `.github/workflows` e `deploy` têm
só YAML e shell, por isso não entram na cobertura.

![SonarCloud: cobertura por pasta, backend 94,5% e frontend 72,0%](evidencias/02-sonar-cobertura-pastas.png)

### Backend: `npm run test:coverage`

27 suítes e 276 testes passando, rodados contra um banco PostgreSQL de teste separado.

![Backend: 97,1% de linhas cobertas e 276 testes passando](evidencias/03-cobertura-backend.png)

### Frontend: `npm run test:coverage`

![Frontend: 72,5% de linhas cobertas](evidencias/04-cobertura-frontend.png)

O total de 189 testes do frontend aparece no job "Frontend" de cada execução do
[CI](https://github.com/FernandoLML/Build-Plan/actions/runs/47019117821).

---

## CI/CD

O pipeline fica em [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) e roda em
todo pull request e em todo push na `main`:

1. **Backend:** lint, checagem de tipos (`tsc`) e testes com cobertura, contra um PostgreSQL de serviço.
2. **Frontend:** lint, `tsc`, testes com cobertura e build de produção.
3. **SonarCloud:** análise estática e cobertura. O PR só pode ser mesclado com o Quality Gate aprovado.
4. **Deploy:** roda só na `main`, depois que os jobs anteriores passam.
   - Gera as imagens Docker e publica no GitHub Container Registry (GHCR).
   - Manda a EC2 executar o [`deploy/deploy.sh`](../deploy/deploy.sh) pelo AWS Systems Manager (SSM), autenticado por OIDC, sem chave de acesso guardada no GitHub.
   - O script aplica as migrações, sobe a nova versão da API e só termina com sucesso se o health-check responder.

### Execução completa na `main`

Os quatro jobs aprovados, com o deploy ao final
([ver execução](https://github.com/FernandoLML/Build-Plan/actions/runs/47019117821)).

![GitHub Actions: Backend, Frontend, SonarCloud e Deploy aprovados](evidencias/05-actions-pipeline.png)

### Log do deploy na EC2

A EC2 baixou as imagens do commit, recriou os contêineres e esperou a API responder
(`OK: API no ar`). No fim, apagou as imagens antigas para não encher o disco.

![Log do deploy: API no ar e limpeza de imagens antigas](evidencias/06-actions-deploy-log.png)

### Checks de um pull request

Exemplo do PR [#34](https://github.com/FernandoLML/Build-Plan/pull/34): checks
aprovados e Quality Gate do SonarCloud aprovado antes do merge.

![PR #34: checks aprovados e Quality Gate passed](evidencias/07-pr-checks.png)

---

## Monitoramento

A API expõe métricas no formato do Prometheus (`prom-client`). O Prometheus coleta essas
métricas a cada 15 segundos, e o Grafana mostra o painel **Build-Plan · API**, que vem
pronto no repositório ([`deploy/grafana/`](../deploy/grafana/)). Os dois rodam na mesma
EC2, na rede interna do Docker. Só se acessa por túnel SSH, e o Nginx bloqueia `/metrics`
na internet. A configuração está em [`deploy/README.md`](../deploy/README.md#observabilidade-prometheus--grafana).

### Grafana: indicadores principais

Requisições por segundo, latência p95, taxa de erros 5xx e tempo no ar da API em produção.

![Grafana: requisições por segundo, latência p95, erros 5xx e tempo no ar](evidencias/08-grafana-painel.png)

### Grafana: detalhe por rota e por status

Requisições por rota, latência p50/p95/p99, respostas por classe de status (2xx, 3xx,
4xx, 5xx) e latência p95 por rota.

![Grafana: requisições e latência por rota e respostas por status](evidencias/09-grafana-por-rota.png)

### Prometheus: alvos coletados

O alvo `buildplan-api` (a API) está no estado **UP**.

![Prometheus: alvo buildplan-api UP](evidencias/10-prometheus-alvos.png)

### `/metrics` bloqueado na internet

Pelo domínio público, o Nginx responde **403** para `/metrics`. Só o Prometheus, de
dentro da rede interna, lê as métricas.

![Nginx respondendo 403 Forbidden em /metrics](evidencias/11-metrics-bloqueado.png)
