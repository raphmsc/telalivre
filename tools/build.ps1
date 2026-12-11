# TelaLivre: build para Windows (PowerShell 5.1 ou mais novo).
# Monta dist\tizen e dist\webos e, se as ferramentas estiverem instaladas, gera:
#   Samsung: dist\TelaLivre.wgt   (Tizen Studio + perfil de certificado)
#   LG:      dist\app.telalivre.tv_*.ipk   (npm install -g @webos-tools/cli)
#
# Uso (no PowerShell, dentro da pasta do projeto):
#   .\tools\build.bat              -> as duas plataformas
#   .\tools\build.bat webos        -> só LG
#   .\tools\build.bat tizen MeuPerfil  -> só Samsung, assinando com o perfil "MeuPerfil"
#   .\tools\build.ps1 all -Public      -> pacotes para publicar (Releases): sem keys.js nem a imagem de fundo;
#                                         a Samsung sai como .zip sem assinatura (cada um assina com o próprio certificado)

param(
  [ValidateSet('tizen', 'webos', 'all')] [string]$Target = 'all',
  [string]$CertProfile = 'TelaLivre',
  [switch]$Public
)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
if (-not (Test-Path 'src\index.html')) { throw "Não encontrei src\index.html em $root. Rode o script de dentro da pasta do projeto." }

if (Test-Path 'dist') { Remove-Item 'dist' -Recurse -Force }
New-Item -ItemType Directory 'dist' | Out-Null

function Find-Tool([string[]]$names, [string[]]$paths) {
  foreach ($n in $names) {
    $c = Get-Command $n -ErrorAction SilentlyContinue
    if ($c) { return $c.Source }
  }
  foreach ($p in $paths) { if (Test-Path $p) { return $p } }
  return $null
}

# pacote público: tira o que é pessoal (chaves e senha embutidas, imagem de fundo de terceiros)
function Remove-Private($out) {
  if (-not $Public) { return }
  foreach ($p in 'js\keys.js', 'js\keys.example.js', 'img\inicio.jpg') { Remove-Item (Join-Path $out $p) -ErrorAction SilentlyContinue }
  Write-Host '    Modo público: sem keys.js e sem inicio.jpg'
}

function Build-Tizen {
  $out = Join-Path $root 'dist\tizen'
  New-Item -ItemType Directory $out | Out-Null
  Copy-Item 'src\*' $out -Recurse
  Remove-Private $out
  Copy-Item 'platform\tizen\config.xml', 'platform\tizen\icon.png' $out
  Write-Host "OK  Pasta Tizen pronta: $out" -ForegroundColor Green
  if ($Public) {   # o .wgt assinado só instala nas TVs do certificado e leva nome/e-mail de quem assinou
    $v = ([xml](Get-Content 'platform\tizen\config.xml')).widget.version
    Compress-Archive -Path (Join-Path $out '*') -DestinationPath (Join-Path $root "dist\TelaLivre-tizen-$v.zip") -Force
    Write-Host "OK  dist\TelaLivre-tizen-$v.zip (sem assinatura)" -ForegroundColor Green
    return
  }

  $tizen = Find-Tool @('tizen.bat', 'tizen') @(
    'C:\tizen-studio\tools\ide\bin\tizen.bat',
    "$env:USERPROFILE\tizen-studio\tools\ide\bin\tizen.bat",
    'D:\tizen-studio\tools\ide\bin\tizen.bat')
  if ($tizen) {
    Write-Host "    Usando $tizen (perfil de certificado: $CertProfile)"
    & $tizen package -t wgt -s $CertProfile -- $out -o (Join-Path $root 'dist')
    if ($LASTEXITCODE -ne 0) { Write-Host "ERRO ao gerar o .wgt. Confira se o perfil '$CertProfile' existe no Certificate Manager." -ForegroundColor Red }
    else { Write-Host "OK  .wgt gerado em dist\" -ForegroundColor Green }
  } else {
    Write-Host "    Tizen Studio não encontrado. Instale em C:\tizen-studio ou importe a pasta dist\tizen no Tizen Studio." -ForegroundColor Yellow
  }
}

function Build-WebOS {
  $out = Join-Path $root 'dist\webos'
  New-Item -ItemType Directory $out | Out-Null
  Copy-Item 'src\*' $out -Recurse
  Copy-Item 'platform\webos\appinfo.json', 'platform\webos\icon.png', 'platform\webos\largeIcon.png' $out
  Remove-Private $out
  # webapis.js só existe na Samsung: remove a linha no pacote da LG
  $html = Join-Path $out 'index.html'
  $lines = Get-Content $html -Encoding UTF8 | Where-Object { $_ -notmatch '\$WEBAPIS' }
  [System.IO.File]::WriteAllLines($html, $lines, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "OK  Pasta webOS pronta: $out" -ForegroundColor Green

  $ares = Find-Tool @('ares-package.cmd', 'ares-package') @("$env:APPDATA\npm\ares-package.cmd")
  if ($ares) {
    # chama o node direto (o atalho .cmd do npm depende do cmd achar "node" no PATH, o que às vezes falha)
    $node = (Get-Command node -ErrorAction SilentlyContinue).Source
    $js = Join-Path (Split-Path $ares) 'node_modules\@webos-tools\cli\bin\ares-package.js'
    if ($node -and (Test-Path $js)) { & $node $js $out -o (Join-Path $root 'dist') }
    else { & $ares $out -o (Join-Path $root 'dist') }
    if ($LASTEXITCODE -ne 0) { Write-Host 'ERRO ao gerar o .ipk' -ForegroundColor Red }
    else {
      if ($Public) {   # nome padronizado para as Releases
        $v = (Get-Content 'platform\webos\appinfo.json' -Raw | ConvertFrom-Json).version
        Get-ChildItem (Join-Path $root 'dist') -Filter '*.ipk' | Rename-Item -NewName "TelaLivre-lgos-$v.ipk" -Force
      }
      Write-Host "OK  .ipk gerado em dist\" -ForegroundColor Green
    }
  } else {
    Write-Host '    CLI da LG não encontrado. Instale o Node.js (nodejs.org) e rode:  npm install -g @webos-tools/cli' -ForegroundColor Yellow
  }
}

if ($Target -eq 'tizen' -or $Target -eq 'all') { Build-Tizen }
if ($Target -eq 'webos' -or $Target -eq 'all') { Build-WebOS }
