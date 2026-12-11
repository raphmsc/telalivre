#!/usr/bin/env bash
# Monta as pastas de cada plataforma em dist/ e, se as ferramentas estiverem instaladas,
# gera os pacotes instaláveis:
#   Samsung: Tizen Studio CLI ("tizen") + perfil de certificado  →  dist/TelaLivre.wgt
#   LG:      webOS CLI ("ares-package")                          →  dist/app.telalivre.tv_*.ipk
#
# Uso: tools/build.sh [tizen|webos|all] [nome-do-perfil-de-certificado]
set -euo pipefail
cd "$(dirname "$0")/.."

TARGET="${1:-all}"
PROFILE="${2:-TelaLivre}"
rm -rf dist && mkdir -p dist

build_tizen() {
  local out=dist/tizen
  mkdir -p "$out"
  cp -r src/. "$out/"
  cp platform/tizen/config.xml platform/tizen/icon.png "$out/"
  echo "✓ Pasta Tizen pronta: $out"
  if command -v tizen >/dev/null 2>&1; then
    tizen package -t wgt -s "$PROFILE" -- "$out" -o dist
    echo "✓ Pacote gerado em dist/ (assinado com o perfil '$PROFILE')"
  else
    echo "  (CLI 'tizen' não encontrado: abra a pasta no Tizen Studio ou instale o CLI para gerar o .wgt)"
  fi
}

build_webos() {
  local out=dist/webos
  mkdir -p "$out"
  cp -r src/. "$out/"
  cp platform/webos/appinfo.json platform/webos/icon.png platform/webos/largeIcon.png "$out/"
  # webapis.js só existe no Tizen; removemos a referência no pacote LG
  sed -i.bak '/\$WEBAPIS/d' "$out/index.html" && rm -f "$out/index.html.bak"
  echo "✓ Pasta webOS pronta: $out"
  if command -v ares-package >/dev/null 2>&1; then
    ares-package "$out" -o dist
    echo "✓ Pacote .ipk gerado em dist/"
  else
    echo "  (CLI 'ares-package' não encontrado: instale com  npm install -g @webos-tools/cli)"
  fi
}

case "$TARGET" in
  tizen) build_tizen ;;
  webos) build_webos ;;
  all)   build_tizen; build_webos ;;
  *) echo "Uso: $0 [tizen|webos|all] [perfil]"; exit 1 ;;
esac
