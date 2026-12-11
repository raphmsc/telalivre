# TelaLivre

**Português** · [English](README.en.md)

Um player IPTV livre (GPL-3.0) para **Smart TVs Samsung (Tizen 5.0 ou mais novo)** e **LG (webOS)**.
É um app web empacotado: o mesmo código roda nas duas marcas, e só a camada do player muda (AVPlay na Samsung, `<video>` HTML5 na LG).

> O TelaLivre não fornece canais nem conteúdo. Cada pessoa usa a própria lista (Xtream Codes ou M3U).

## O que já funciona (v0.1)

| Área | Recursos |
|---|---|
| Fontes | Login Xtream Codes, lista M3U por URL e um **modo demonstração** com vídeos abertos |
| Ao vivo | Categorias, ★ favoritos (→ no canal ou botão no player), busca, EPG (Xtream + XMLTV), **guia em grade**, troca de canal com ↑↓/CH±, número do canal, lista de canais sobre o vídeo, canal anterior, abre no último canal, reconexão automática, catch-up (se o provedor liberar) |
| Filmes e séries | Grade de pôsteres, filtro por categoria, busca, "Continuar assistindo", temporadas e episódios, próximo episódio com contagem de 10 s, pular abertura (duração salva por série) |
| Metadados | **TMDB** (sinopse em pt-BR, capa, fundo) e **OMDb** (nota do **IMDb** e Rotten Tomatoes). Usa as chaves do próprio usuário e guarda tudo em cache por 7 dias |
| Legendas | **OpenSubtitles**: busca **por hash do arquivo** (é o que dá sincronia exata) e, se não der, por ID IMDb/TMDB ou título. Legendas internas do vídeo, **ajuste de atraso** de 0,1 s / 1 s (salvo por título), três tamanhos, detecção de UTF-8 ou Windows-1252 |
| Player | AVPlay (Samsung) e HTML5 (LG); **botões na tela** (não precisa das teclas coloridas): OK pausa, ↓ mostra os botões; avanço acelerado, troca de faixa de áudio, posição salva; legenda escolhida volta sozinha e a que bate o hash carrega automaticamente |
| Início | Continuar assistindo (filmes e séries, com "Continuar S01·E03"), favoritos de canais/filmes/séries, **lançamentos reais** pela data do TMDB (filme: lançamento digital/cinema; série: episódio ou temporada nova), busca única em canais, filmes e séries, fundo personalizável (`src/img/inicio.jpg`, 1920×1080) |
| Família | **Perfis** com idade (infantil até 11, adolescente até 17, adulto): cada um com seus favoritos e histórico; infantil só vê categorias infantis; **PIN dos pais** para sair do perfil infantil, configurações, conteúdo adulto e títulos acima da **classificação indicativa** (L/10/12/14/16/18, do TMDB) |
| Catálogo | Versões repetidas (dublado, legendado, 4K…) juntas num título só, com a preferência lembrada por perfil; ✓ assistido quando o filme ou o último episódio da última temporada termina; lembretes no guia (avisa e troca de canal); número do canal em qualquer tela |
| TV | Navegação 100% por controle remoto, listas virtuais (aguentam dezenas de milhares de canais), protetor de tela desligado durante a reprodução |

## Estrutura

```
src/                     código do app (igual para as duas marcas)
  index.html
  css/app.css
  js/core/               plataforma e teclas, utilitários, armazenamento
  js/sources/            xtream.js, m3u.js, demo.js (todas com a mesma interface)
  js/services/           metadata.js (TMDB+OMDb), opensubtitles.js, subtitles.js
  js/player/player.js    motores AVPlay e HTML5
  js/ui/                 componentes e telas (login, home, detalhes, player, configurações)
platform/tizen/          config.xml e ícone (Samsung)
platform/webos/          appinfo.json e ícones (LG)
tools/build.sh           monta dist/ e gera .wgt e .ipk se os CLIs estiverem instalados
test/smoke.py            teste automático no Chrome (modo demonstração)
```

**Regra de compatibilidade:** o Tizen 5.0 usa um Chromium antigo. Por isso o código é JavaScript "puro" (ES2017), sem etapa de build e sem `?.`, `??`, `BigInt`, `Array.flat` ou `gap` em flexbox. O hash do OpenSubtitles, por exemplo, é calculado sem `BigInt`.

## Testar no computador

```bash
cd src && python3 -m http.server 8000
# abra http://localhost:8000 no Chrome
```

Teclas: setas, Enter (OK), Esc ou Backspace (Voltar), Y (amarelo: menu de legendas e áudio), R (vermelho), espaço (play/pause).
Escolha **Demonstração** na tela inicial.

No navegador do PC, muitos provedores Xtream bloqueiam o acesso por **CORS**. Isso normalmente não acontece no app instalado na TV, mas ainda precisa ser confirmado em aparelhos reais. Além disso, o Chrome de PC não toca HLS sozinho; se quiser, coloque o `hls.js` em `src/js/lib/` e adicione a tag `<script>` dele no `index.html` (o player já o detecta).

## Build no Linux e no macOS

Pré-requisitos: `bash`; para a LG, Node.js e `npm install -g @webos-tools/cli`; para a Samsung, o Tizen Studio (o script o procura no PATH e em `~/tizen-studio`).

```bash
tools/build.sh webos                 # só LG
tools/build.sh tizen MeuPerfil       # só Samsung (MeuPerfil = perfil do Certificate Manager)
tools/build.sh                       # as duas
tools/build.sh all --public          # pacotes para publicar: dist/TelaLivre-lgos-<versão>.ipk e dist/TelaLivre-tizen-<versão>.zip
```

O `--public` gera o `.zip` da Samsung com `zip`, `python3` ou o `tar` do macOS (o primeiro que existir). No Linux, se faltar, instale com `sudo apt install zip`.

## Build no Windows

O `tools/build.sh` é para Linux e Mac. No Windows, use o `tools\build.bat`: dá para clicar duas vezes nele, ou rodá-lo no PowerShell dentro da pasta do projeto:

```powershell
.\tools\build.bat webos             # só LG
.\tools\build.bat tizen MeuPerfil   # só Samsung (MeuPerfil = perfil do Certificate Manager)
.\tools\build.bat                   # as duas
.\tools\build.ps1 all -Public        # pacotes para publicar: dist\TelaLivre-lgos-<versão>.ipk e dist\TelaLivre-tizen-<versão>.zip
```

O script procura o Tizen Studio em `C:\tizen-studio` e o CLI da LG no `npm` global. No Windows, os comandos do Tizen são `tizen.bat` e `sdb.exe`, que ficam em `C:\tizen-studio\tools\ide\bin` e `C:\tizen-studio\tools`.

## Instalar numa TV Samsung (Tizen)

1. **Na TV:** abra *Apps*, digite **12345** no controle, ligue o *Developer mode*, informe o IP do seu computador e reinicie a TV.
2. **No PC:** instale o **Tizen Studio** e, pelo *Package Manager*, as extensões *Samsung TV*.
3. **Certificado:** no *Certificate Manager*, crie um perfil do tipo **Samsung** (é preciso uma conta Samsung) e inclua o DUID da TV.
4. **Usando a Release:** baixe `TelaLivre-tizen-<versão>.zip` em [Releases](https://github.com/raphmsc/telalivre/releases), descompacte e assine com o seu certificado:
   ```bash
   tizen package -t wgt -s MeuPerfil -- pasta-descompactada -o .   # gera TelaLivre.wgt
   sdb connect IP_DA_TV
   tizen install -n TelaLivre.wgt -t <nome-da-tv-no-sdb-devices>
   ```
   **Ou, a partir do código:**
   ```bash
   tools/build.sh tizen MeuPerfil        # gera dist/TelaLivre.wgt
   sdb connect IP_DA_TV
   tizen install -n dist/TelaLivre.wgt -t <nome-da-tv-no-sdb-devices>
   ```
   Outra opção: importe `dist/tizen` no Tizen Studio e use *Run As → Tizen Web Application*.

## Instalar numa TV LG (webOS)

1. **Na TV:** instale o app **Developer Mode** da LG Content Store, entre com uma conta de desenvolvedor LG, ligue *Dev Mode Status* e *Key Server*, e reinicie.
2. **No PC:** `npm install -g @webos-tools/cli`
3. **Instalar:** baixe `TelaLivre-lgos-<versão>.ipk` em [Releases](https://github.com/raphmsc/telalivre/releases), ou gere a partir do código com `tools/build.sh webos` (sai em `dist/`):
   ```bash
   ares-setup-device                     # adiciona a TV (IP + passphrase mostrada no app)
   ares-novacom --device tv --getkey
   ares-install --device tv TelaLivre-lgos-0.1.1.ipk
   ares-launch --device tv app.telalivre.tv
   ```
   A sessão do modo desenvolvedor da LG expira de tempos em tempos e precisa ser renovada no próprio app *Developer Mode*.

## Chaves de API (opcionais, em Configurações)

- **TMDB:** themoviedb.org → Configurações → API (chave v3)
- **OMDb:** omdbapi.com/apikey.aspx (a gratuita permite 1.000 consultas por dia)
- **OpenSubtitles:** opensubtitles.com/consumers. O login é opcional e aumenta a cota diária de downloads.

As chaves ficam só na TV. Como o app não tem servidor próprio, cada pessoa usa a sua cota.

Para embutir as chaves no pacote, em vez de digitá-las em cada TV, copie `src/js/keys.example.js` para `src/js/keys.js` e preencha.
O `keys.js` está no `.gitignore`. **Não publique esse arquivo nem distribua o `.wgt`/`.ipk` gerado com ele**, porque as chaves ficam legíveis dentro do pacote.

Imagem de fundo do Início (opcional): coloque uma imagem sua de 1920×1080 em `src/img/inicio.jpg`. Ela também fica fora do repositório. Use só imagens que você tem direito de usar.

## Próximos passos

- [x] Testado em TVs reais: Samsung Tizen 5.0 e Tizen 9, LG webOS 4.5
- [x] EPG via XMLTV (url-tvg da lista M3U e URLs extras em Configurações ou em `src/js/keys.js`), como reserva quando o provedor não tem programação
- [x] Grade de programação (vários canais × horários), com lembretes
- [x] Catch-up (`/timeshift/` do Xtream). Falta confirmar num provedor que entregue o arquivo: o testado responde 404
- [x] Perfis com idade, perfil infantil e PIN dos pais
- [x] Pular abertura e próximo episódio com contagem regressiva
- [ ] Várias listas
- [ ] Traduções do app (en, es)
- [ ] Ícones e identidade visual definitivos

## Aviso legal

O TelaLivre é só um player. Ele **não fornece, hospeda nem indica** canais, listas ou qualquer conteúdo, e não tem vínculo com provedores de IPTV.
Cada pessoa é responsável por usar apenas listas e conteúdos que tem direito de acessar.

Samsung, Tizen, LG e webOS são marcas dos seus donos. O TelaLivre não é afiliado a eles nem endossado por eles.

## Créditos de dados

- Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB. Dados de filmes e séries: [themoviedb.org](https://www.themoviedb.org/).
- Notas do IMDb e Rotten Tomatoes via [OMDb API](https://www.omdbapi.com/), cujos dados são licenciados sob CC BY-NC 4.0.
- Legendas buscadas em [OpenSubtitles.com](https://www.opensubtitles.com/), de acordo com os termos de uso de lá.

## Licença

Copyright (C) 2026 Colaboradores do TelaLivre

Este programa é software livre: você pode redistribuí-lo e/ou modificá-lo sob os termos da GNU General Public License,
publicada pela Free Software Foundation, na versão 3 da licença ou (a seu critério) em qualquer versão posterior (GPL-3.0-or-later).
Ele é distribuído na esperança de ser útil, mas **SEM NENHUMA GARANTIA**. Veja o texto completo em [LICENSE](LICENSE).