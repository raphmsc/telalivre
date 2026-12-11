#!/usr/bin/env bash
# TelaLivre: build para Linux e macOS.
# Monta as pastas de cada plataforma em dist/ e, se as ferramentas estiverem instaladas,
# gera os pacotes instaláveis:
#   Samsung: Tizen Studio CLI ("tizen") + perfil de certificado  →  dist/TelaLivre.wgt
#   LG:      webOS CLI ("ares-package")                          →  dist/app.telalivre.tv_*.ipk
#
# Uso: tools/build.sh [tizen|webos|all] [perfil-de-certificado] [--public]
#   tools/build.sh                      → as duas plataformas
#   tools/build.sh tizen MeuPerfil      → só Samsung, assinando com o perfil "MeuPerfil"
#   tools/build.sh all --public         → pacotes para publicar (Releases): sem keys.js nem a imagem de fundo;
#                                          dist/TelaLivre-lgos-<versão>.ipk e dist/TelaLivre-tizen-<versão>.zip (sem assinatura)
set -euo pipefail
cd "$(dirname "$0")/.."

PUBLIC=0
ARGS=()
for a in "$@"; do
  if [ "$a" = "--public" ]; then PUBLIC=1; else ARGS+=("$a"); fi
done
TARGET="${ARGS[0]:-all}"
PROFILE="${ARGS[1]:-TelaLivre}"
rm -rf dist && mkdir -p dist

# pacote público: tira o que é pessoal (chaves e senha embutidas, imagem de fundo de terceiros)
remove_private() {
  [ "$PUBLIC" = 1 ] || return 0
  rm -f "$1/js/keys.js" "$1/js/keys.example.js" "$1/img/inicio.jpg"
  echo "  Modo público: sem keys.js e sem inicio.jpg"
}

# acha a ferramenta no PATH ou na pasta padrão de instalação
find_tool() {
  local name="$1"; shift
  if command -v "$name" >/dev/null 2>&1; then command -v "$name"; return 0; fi
  for p in "$@"; do [ -x "$p" ] && { echo "$p"; return 0; }; done
  return 1
}

build_tizen() {
  local out=dist/tizen
  mkdir -p "$out"
  cp -r src/. "$out/"
  cp platform/tizen/config.xml platform/tizen/icon.png "$out/"
  remove_private "$out"
  echo "✓ Pasta Tizen pronta: $out"
  if [ "$PUBLIC" = 1 ]; then   # o .wgt assinado só instala nas TVs do certificado e leva nome/e-mail de quem assinou
    local v zipfile
    v=$(grep -v '<?xml' platform/tizen/config.xml | grep -o ' version="[^"]*"' | head -n 1 | cut -d'"' -f2)   # versão do app, não a do XML
    zipfile="$PWD/dist/TelaLivre-tizen-$v.zip"
    if command -v zip >/dev/null 2>&1; then
      (cd "$out" && zip -qr "$zipfile" .)
    elif tar --version 2>/dev/null | grep -q bsdtar; then   # tar do macOS (e do Windows) também gera .zip
      (cd "$out" && tar -a -cf "$zipfile" ./*)
    elif ! python3 -c 'import zipfile' >/dev/null 2>&1; then
      echo "ERRO: para gerar o .zip, instale 'zip' (ex.: sudo apt install zip) ou python3" >&2
      return 0
    else
      python3 - "$out" "$zipfile" <<'PY'
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
    for root, _, files in os.walk(src):
        for f in files:
            p = os.path.join(root, f)
            z.write(p, os.path.relpath(p, src))
PY
    fi
    echo "✓ dist/TelaLivre-tizen-$v.zip (sem assinatura)"
    return 0
  fi
  local tizen
  if tizen=$(find_tool tizen "$HOME/tizen-studio/tools/ide/bin/tizen" /opt/tizen-studio/tools/ide/bin/tizen); then
    echo "  Usando $tizen (perfil de certificado: $PROFILE)"
    if "$tizen" package -t wgt -s "$PROFILE" -- "$out" -o dist; then
      echo "✓ .wgt gerado em dist/"
    else
      echo "ERRO ao gerar o .wgt. Confira se o perfil '$PROFILE' existe no Certificate Manager." >&2
    fi
  else
    echo "  Tizen Studio não encontrado (procurei no PATH e em ~/tizen-studio). Instale-o ou importe dist/tizen no Tizen Studio."
  fi
}

build_webos() {
  local out=dist/webos
  mkdir -p "$out"
  cp -r src/. "$out/"
  cp platform/webos/appinfo.json platform/webos/icon.png platform/webos/largeIcon.png "$out/"
  remove_private "$out"
  # webapis.js só existe no Tizen; removemos a referência no pacote LG (sed -i.bak funciona no Linux e no macOS)
  sed -i.bak '/\$WEBAPIS/d' "$out/index.html" && rm -f "$out/index.html.bak"
  echo "✓ Pasta webOS pronta: $out"
  if command -v ares-package >/dev/null 2>&1; then
    if ares-package "$out" -o dist; then
      if [ "$PUBLIC" = 1 ]; then   # nome padronizado para as Releases
        local v
        v=$(grep -o '"version"[^,}]*' platform/webos/appinfo.json | head -n 1 | cut -d'"' -f4)
        for f in dist/*.ipk; do mv "$f" "dist/TelaLivre-lgos-$v.ipk"; done
      fi
      echo "✓ .ipk gerado em dist/"
    else
      echo "ERRO ao gerar o .ipk" >&2
    fi
  else
    echo "  CLI 'ares-package' não encontrado. Instale o Node.js e rode:  npm install -g @webos-tools/cli"
  fi
}

case "$TARGET" in
  tizen) build_tizen ;;
  webos) build_webos ;;
  all)   build_tizen; build_webos ;;
  *) echo "Uso: $0 [tizen|webos|all] [perfil] [--public]"; exit 1 ;;
esac
