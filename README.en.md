# TelaLivre

[Português](README.md) · **English**

A free (GPL-3.0) IPTV player for **Samsung Smart TVs (Tizen 5.0 or newer)** and **LG (webOS)**.
It is a packaged web app: the same code runs on both brands, and only the player layer changes (AVPlay on Samsung, HTML5 `<video>` on LG).

> TelaLivre does not provide any channels or content. Everyone uses their own list (Xtream Codes or M3U).

The app's interface is in Brazilian Portuguese.

## What works (v0.1)

| Area | Features |
|---|---|
| Sources | Xtream Codes login, M3U list by URL and a **demo mode** with openly licensed videos |
| Live TV | Categories, ★ favorites (→ on the channel or a button in the player), search, EPG (Xtream + XMLTV), **grid guide**, channel switching with ↑↓/CH±, channel numbers, channel list over the video, previous channel, opens on the last channel, automatic reconnection, catch-up (if the provider allows it) |
| Movies and series | Poster grid, category filter, search, "Continue watching", seasons and episodes, next episode with a 10 s countdown, skip intro (duration saved per series) |
| Metadata | **TMDB** (synopsis in pt-BR, cover, backdrop) and **OMDb** (**IMDb** and Rotten Tomatoes ratings). Uses the user's own keys and caches everything for 7 days |
| Subtitles | **OpenSubtitles**: search **by file hash** (this gives exact sync) and, failing that, by IMDb/TMDB ID or title. Embedded subtitles, **delay adjustment** in 0.1 s / 1 s steps (saved per title), three sizes, UTF-8 or Windows-1252 detection |
| Player | AVPlay (Samsung) and HTML5 (LG); **on-screen buttons** (no need for the color keys): OK pauses, ↓ shows the buttons; fast seek, audio track selection, saved position; the chosen subtitle comes back automatically and the one matching the hash loads by itself |
| Home | Continue watching (movies and series, with "Continue S01·E03"), favorite channels/movies/series, **real new releases** by TMDB date (movie: digital/theatrical release; series: new episode or season), one search across channels, movies and series, custom background (`src/img/inicio.jpg`, 1920×1080) |
| Family | **Profiles** with age (kids up to 11, teen up to 17, adult): each with its own favorites and history; kids only see kids' categories; **parental PIN** to leave the kids profile, open settings, adult content and titles above the **age rating** (Brazilian L/10/12/14/16/18, from TMDB) |
| Catalog | Duplicate versions (dubbed, subtitled, 4K…) merged into one title, with the preference remembered per profile; ✓ watched when the movie or the last episode of the last season ends; reminders in the guide (notifies and switches channel); channel number on any screen |
| TV | 100% remote-control navigation, virtual lists (handle tens of thousands of channels), screensaver off during playback |

## Structure

```
src/                     app code (the same for both brands)
  index.html
  css/app.css
  js/core/               platform and keys, utilities, storage
  js/sources/            xtream.js, m3u.js, demo.js (all with the same interface)
  js/services/           metadata.js (TMDB+OMDb), opensubtitles.js, subtitles.js
  js/player/player.js    AVPlay and HTML5 engines
  js/ui/                 components and screens (login, home, details, player, settings)
platform/tizen/          config.xml and icon (Samsung)
platform/webos/          appinfo.json and icons (LG)
tools/build.sh           builds dist/ and creates .wgt and .ipk if the CLIs are installed
test/smoke.py            automated test in Chrome (demo mode)
```

**Compatibility rule:** Tizen 5.0 uses an old Chromium. That is why the code is "plain" JavaScript (ES2017), with no build step and no `?.`, `??`, `BigInt`, `Array.flat` or flexbox `gap`. The OpenSubtitles hash, for example, is computed without `BigInt`.

## Try it on a computer

```bash
cd src && python3 -m http.server 8000
# open http://localhost:8000 in Chrome
```

Keys: arrows, Enter (OK), Esc or Backspace (Back), Y (yellow: subtitle and audio menu), R (red), space (play/pause).
Choose **Demonstração** (demo) on the first screen.

In a desktop browser, many Xtream providers block access through **CORS**. This usually does not happen in the app installed on the TV. Also, desktop Chrome does not play HLS by itself; if you want, put `hls.js` in `src/js/lib/` and add its `<script>` tag to `index.html` (the player detects it).

## Build on Linux and macOS

Requirements: `bash`; for LG, Node.js and `npm install -g @webos-tools/cli`; for Samsung, Tizen Studio (the script looks for it in the PATH and in `~/tizen-studio`).

```bash
tools/build.sh webos                 # LG only
tools/build.sh tizen MyProfile       # Samsung only (MyProfile = Certificate Manager profile)
tools/build.sh                       # both
tools/build.sh all --public          # packages for publishing: dist/TelaLivre-lgos-<version>.ipk and dist/TelaLivre-tizen-<version>.zip
```

`--public` creates the Samsung `.zip` with `zip`, `python3` or the macOS `tar` (whichever exists first). On Linux, if none is available, install it with `sudo apt install zip`.

## Build on Windows

`tools/build.sh` is for Linux and Mac. On Windows, use `tools\build.bat`: double-click it, or run it in PowerShell from the project folder:

```powershell
.\tools\build.bat webos             # LG only
.\tools\build.bat tizen MyProfile   # Samsung only (MyProfile = Certificate Manager profile)
.\tools\build.bat                   # both
.\tools\build.ps1 all -Public       # packages for publishing: dist\TelaLivre-lgos-<version>.ipk and dist\TelaLivre-tizen-<version>.zip
```

The script looks for Tizen Studio in `C:\tizen-studio` and for the LG CLI in the global `npm`. On Windows, the Tizen commands are `tizen.bat` and `sdb.exe`, found in `C:\tizen-studio\tools\ide\bin` and `C:\tizen-studio\tools`.

## Install on a Samsung TV (Tizen)

1. **On the TV:** open *Apps*, type **12345** on the remote, turn on *Developer mode*, enter your computer's IP and restart the TV.
2. **On the PC:** install **Tizen Studio** and, through the *Package Manager*, the *Samsung TV* extensions.
3. **Certificate:** in the *Certificate Manager*, create a **Samsung** profile (a Samsung account is required) and add the TV's DUID.
4. **From the Release:** download `TelaLivre-tizen-<version>.zip` from [Releases](https://github.com/raphmsc/telalivre/releases), unzip it and sign it with your certificate:
   ```bash
   tizen package -t wgt -s MyProfile -- unzipped-folder -o .   # creates TelaLivre.wgt
   sdb connect TV_IP
   tizen install -n TelaLivre.wgt -t <tv-name-from-sdb-devices>
   ```
   **Or, from the source code:**
   ```bash
   tools/build.sh tizen MyProfile        # creates dist/TelaLivre.wgt
   sdb connect TV_IP
   tizen install -n dist/TelaLivre.wgt -t <tv-name-from-sdb-devices>
   ```
   Another option: import `dist/tizen` into Tizen Studio and use *Run As → Tizen Web Application*.

## Install on an LG TV (webOS)

1. **On the TV:** install the **Developer Mode** app from the LG Content Store, sign in with an LG developer account, turn on *Dev Mode Status* and *Key Server*, and restart.
2. **On the PC:** `npm install -g @webos-tools/cli`
3. **Install:** download `TelaLivre-lgos-<version>.ipk` from [Releases](https://github.com/raphmsc/telalivre/releases), or build it from source with `tools/build.sh webos` (output in `dist/`):
   ```bash
   ares-setup-device                     # adds the TV (IP + passphrase shown in the app)
   ares-novacom --device tv --getkey
   ares-install --device tv TelaLivre-lgos-0.1.1.ipk
   ares-launch --device tv app.telalivre.tv
   ```
   LG's developer mode session expires from time to time and must be extended in the *Developer Mode* app itself.

## API keys (optional, in Settings)

- **TMDB:** themoviedb.org → Settings → API (v3 key)
- **OMDb:** omdbapi.com/apikey.aspx (the free key allows 1,000 requests per day)
- **OpenSubtitles:** opensubtitles.com/consumers. Logging in is optional and raises the daily download quota.

The keys stay on the TV only. Since the app has no server of its own, everyone uses their own quota.

To build the keys into the package instead of typing them on each TV, copy `src/js/keys.example.js` to `src/js/keys.js` and fill it in.
`keys.js` is in `.gitignore`. **Do not publish that file or distribute a `.wgt`/`.ipk` built with it**, because the keys are readable inside the package.

Home background (optional): put your own 1920×1080 image at `src/img/inicio.jpg`. It also stays out of the repository. Only use images you have the right to use.

## Roadmap

- [x] Tested on real TVs: Samsung Tizen 5.0 and Tizen 9, LG webOS 4.5
- [x] EPG via XMLTV (the M3U list's url-tvg and extra URLs in Settings or in `src/js/keys.js`), as a fallback when the provider has no guide
- [x] Program guide grid (many channels × times), with reminders
- [x] Catch-up (Xtream `/timeshift/`). Still to be confirmed with a provider that serves the file: the one tested returns 404
- [x] Profiles with age, kids profile and parental PIN
- [x] Skip intro and next episode with countdown
- [ ] Multiple lists
- [ ] App translations (en, es)
- [ ] Final icons and visual identity

## Legal notice

TelaLivre is only a player. It **does not provide, host or recommend** channels, lists or any content, and it has no ties to IPTV providers.
Everyone is responsible for using only lists and content they have the right to access.

Samsung, Tizen, LG and webOS are trademarks of their respective owners. TelaLivre is not affiliated with or endorsed by them.

## Data credits

- This product uses the TMDB API but is not endorsed or certified by TMDB. Movie and series data: [themoviedb.org](https://www.themoviedb.org/).
- IMDb and Rotten Tomatoes ratings via the [OMDb API](https://www.omdbapi.com/), whose data is licensed under CC BY-NC 4.0.
- Subtitles fetched from [OpenSubtitles.com](https://www.opensubtitles.com/), under its terms of use.

## License

Copyright (C) 2026 TelaLivre contributors

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License
as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version (GPL-3.0-or-later).
It is distributed in the hope that it will be useful, but **WITHOUT ANY WARRANTY**. See the full text in [LICENSE](LICENSE).
