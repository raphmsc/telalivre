"""Teste de fumaça: abre o app no Chrome headless em modo demonstração e tira prints."""
import sys, os, json
from playwright.sync_api import sync_playwright

root = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'src')
outdir = sys.argv[2] if len(sys.argv) > 2 else 'test/shots'
os.makedirs(outdir, exist_ok=True)
errors = []

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 1920, 'height': 1080})
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    pg.on('console', lambda m: errors.append('console.' + m.type + ': ' + m.text) if m.type == 'error' else None)
    pg.goto('file://' + root + '/index.html')
    pg.wait_for_timeout(800)
    pg.screenshot(path=outdir + '/1-login.png')
    k = pg.keyboard
    # Tipo: Xtream -> M3U -> Demo
    k.press('ArrowRight'); k.press('ArrowRight'); pg.wait_for_timeout(200)
    k.press('ArrowDown'); k.press('Enter'); pg.wait_for_timeout(1500)
    pg.screenshot(path=outdir + '/2-home-live.png')
    k.press('ArrowRight'); pg.wait_for_timeout(300); k.press('ArrowDown'); k.press('ArrowDown'); pg.wait_for_timeout(600)
    pg.screenshot(path=outdir + '/3-live-focus.png')
    # Filmes
    k.press('ArrowLeft'); k.press('ArrowLeft'); k.press('ArrowDown'); k.press('Enter'); pg.wait_for_timeout(1200)
    k.press('ArrowRight'); pg.wait_for_timeout(300)
    pg.screenshot(path=outdir + '/4-movies.png')
    k.press('ArrowRight'); k.press('Enter'); pg.wait_for_timeout(1200)
    pg.screenshot(path=outdir + '/5-details.png')
    k.press('Enter'); pg.wait_for_timeout(2500)
    pg.screenshot(path=outdir + '/6-player.png')
    k.press('y'); pg.wait_for_timeout(500)
    pg.screenshot(path=outdir + '/7-player-menu.png')
    k.press('Escape'); k.press('Escape'); pg.wait_for_timeout(300); k.press('Escape'); pg.wait_for_timeout(500)
    # Configurações
    k.press('Escape'); pg.wait_for_timeout(300)
    k.press('ArrowLeft'); pg.wait_for_timeout(200)
    k.press('ArrowDown'); k.press('ArrowDown'); k.press('ArrowDown'); k.press('Enter'); pg.wait_for_timeout(800)
    pg.screenshot(path=outdir + '/8-settings.png')
    # Séries
    k.press('Escape'); pg.wait_for_timeout(400)
    k.press('ArrowUp'); k.press('Enter'); pg.wait_for_timeout(1000)
    k.press('ArrowRight'); k.press('Enter'); pg.wait_for_timeout(1000)
    k.press('ArrowDown'); pg.wait_for_timeout(300)
    pg.screenshot(path=outdir + '/9-series.png')
    # Parser SRT + hash helpers
    r = pg.evaluate("""() => {
      const c = TL.subs.parse('1\\r\\n00:00:01,000 --> 00:00:02,500\\r\\nOlá <font color=red>mundo</font>\\r\\n\\r\\n2\\n00:01:00.200 --> 00:01:03.000\\n<i>Linha</i>\\nDois\\n');
      const t = TL.util.cleanTitle('BR | Duna: Parte 2 (2024) [4K]');
      return {cues: c, title: t, m3u: TL.M3USource.parse('#EXTM3U\\n#EXTINF:-1 tvg-id="a" tvg-logo="x.png" group-title="Notícias",Canal A\\nhttp://h/live/u/p/1.ts\\n')};
    }""")
    print(json.dumps(r, ensure_ascii=False, indent=1))
    b.close()

print('\n'.join(errors) or 'sem erros de JS')
