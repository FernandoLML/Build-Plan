#!/usr/bin/env bash
# Caminho: /deploy/deploy.sh
# Atualiza a API em produção com as imagens publicadas pelo GitHub Actions.
# É o que o job `deploy` do CI executa na EC2 (via AWS SSM), mas também pode
# ser rodado à mão para voltar a uma versão anterior:
#
#   ./deploy.sh <tag> [repositorio-de-imagens]
#   ./deploy.sh 3f2a1b9c...                 # um commit específico (rollback)
#   ./deploy.sh latest                      # a última imagem da main
#
# O que faz:
#   1. grava em .env quais imagens usar (assim um `docker compose up -d` manual
#      continua na mesma versão);
#   2. baixa as imagens (o build acontece no CI, não nesta máquina);
#   3. recria os contêineres: as migrações rodam antes de a API subir;
#   4. espera a API responder no health-check e falha se ela não subir;
#   5. apaga imagens e cache de build sem uso, para o disco não encher.
#
# Por que limpar: cada deploy baixa ~1 GB de imagens marcadas com o commit, e
# `docker image prune -f` sozinho só remove imagens sem nome, não essas. Em
# 02/12/2026 o disco chegou a 100% e o deploy falhou com "no space left on device".
# A limpeza nunca toca em volumes (o banco fica num volume) nem em imagens de
# contêineres existentes. Rollback continua possível: a imagem é baixada de novo
# do GHCR.

set -euo pipefail

TAG="${1:?uso: ./deploy.sh <tag> [repositorio-de-imagens]}"
REPOSITORIO="${2:-ghcr.io/fernandolml/build-plan}"

cd "$(dirname "$0")"

ENV_FILE=".env"
COMPOSE=(docker compose -f docker-compose.prod.yml)

[[ -f "$ENV_FILE" ]] || { echo "ERRO: $ENV_FILE não encontrado em $(pwd)." >&2; exit 1; }

# Define VARIAVEL=valor no .env, substituindo a linha se ela já existir.
definir() {
  local nome="$1" valor="$2"
  if grep -q "^${nome}=" "$ENV_FILE"; then
    sed -i "s|^${nome}=.*|${nome}=${valor}|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$nome" "$valor" >> "$ENV_FILE"
  fi
}

definir API_IMAGE "${REPOSITORIO}-api:${TAG}"
definir TOOLS_IMAGE "${REPOSITORIO}-tools:${TAG}"

# Apaga imagens sem contêiner e cache de build. Volumes NÃO são afetados.
limpar_docker() {
  docker image prune -af > /dev/null
  docker builder prune -af > /dev/null 2>&1 || true
}

# Antes de baixar: se sobrar menos de 3 GB, limpa primeiro para o pull caber.
livre_kb="$(df -Pk / | awk 'NR==2 {print $4}')"
if (( livre_kb < 3 * 1024 * 1024 )); then
  echo "==> Pouco espaço em disco ($((livre_kb / 1024)) MB livres): limpando imagens antigas"
  limpar_docker
fi

echo "==> Baixando as imagens (${TAG})"
"${COMPOSE[@]}" pull --quiet migrate api

echo "==> Recriando os contêineres"
"${COMPOSE[@]}" up -d --no-build

echo "==> Aguardando a API responder"
for tentativa in $(seq 1 30); do
  if curl -fsS --max-time 3 http://127.0.0.1:3333/api/health > /dev/null; then
    echo "OK: API no ar (${TAG})."
    echo "==> Limpando imagens antigas"
    limpar_docker
    df -h / | awk 'NR==2 {print "    disco: " $5 " usado, " $4 " livres"}'
    exit 0
  fi
  sleep 2
done

echo "ERRO: a API não respondeu ao health-check em 60 s." >&2
"${COMPOSE[@]}" ps >&2
"${COMPOSE[@]}" logs --tail 40 api migrate >&2
exit 1
