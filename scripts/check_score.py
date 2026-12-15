"""Browser smoke test. From the game root: python scripts/check_score.py (Playwright + Chromium)."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript',
        '.mjs': 'application/javascript',
        '.glb': 'model/gltf-binary',
    }
    def log_message(self, *args):
        pass


with ThreadingHTTPServer(('127.0.0.1', 0), Quiet) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(args=['--disable-webgl'])
    p = browser.new_page(viewport={'width': 1280, 'height': 800})
    p.set_default_timeout(12000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda msg: print(msg.text) if 'Music unavailable' in msg.text else None)
    p.goto(f'http://127.0.0.1:{server.server_port}')
    p.evaluate("document.getElementById('loading-screen')?.classList.add('is-ready')")
    p.evaluate("""async () => {
        window.sound = (await import('./src/audio.js')).sound;
        window.game = window.__INK_GAME__;
    }""")
    assert p.evaluate("sound.ctx === null")

    def check(key):
        p.wait_for_function("key => sound.score?.active?.key === key && Boolean(sound.score?.active?.source?.buffer)", arg=key)
        assert p.evaluate("sound.ctx.state === 'running' && sound.score.cache.size <= 3")

    p.click('#btn-score')
    check('title')
    for track in ('title','combat','elite','shop','boss','victory','gameover'):
        p.click(f'[data-track="{track}"]')
        check(track)
        assert p.get_attribute(f'[data-track="{track}"]', 'aria-pressed') == 'true'
        info = p.evaluate("""() => {
          const s = sound.score.active.source;
          const x = s.buffer.getChannelData(0);
          const i = Math.round(s.loopStart * s.buffer.sampleRate);
          const j = Math.round(s.loopEnd * s.buffer.sampleRate);
          // Compare to the adjacent decoded sample, not to silence: the
          // reversed cymbal can legitimately have a steep slope here.
          return [s.buffer.duration,s.loop,s.loopEnd,s.loop ? Math.abs(x[i-1]-x[j-1]) : 0];
        }""")
        print(track, info)
        duration, loop, end, jump = info
        assert loop == (track not in ('victory','gameover'))
        assert duration > end and jump < .00001
    p.click('#score-mute')
    p.wait_for_function("sound.masterBgm.gain.value < .001")
    p.click('#score-mute')
    p.keyboard.press('Escape')
    check('title')
    p.set_viewport_size({'width': 360, 'height': 740})
    p.click('#btn-score')
    assert p.evaluate("document.querySelector('#score-book').scrollWidth <= document.querySelector('#score-book').clientWidth")
    p.click('#score-book form button:last-child')
    p.set_viewport_size({'width':1280,'height':800})
    p.click('#btn-start-game')
    check('combat')
    p.evaluate("window.before = sound.score.active.source")
    p.keyboard.press('Escape')
    p.wait_for_function("sound.score.focus < .4")
    assert p.evaluate("sound.score.mixGain !== sound.masterBgm")
    p.locator('#slider-bgm').fill('0')
    p.locator('#slider-bgm').dispatch_event('input')
    p.wait_for_function("sound.masterBgm.gain.value < .001")
    p.locator('#slider-bgm').fill('100')
    p.locator('#slider-bgm').dispatch_event('input')
    p.wait_for_function("sound.masterBgm.gain.value > .9")
    p.keyboard.press('Escape')
    assert p.evaluate("sound.score.focus === 1 && before === sound.score.active.source")
    p.evaluate("game.pendingLevelUps = 1; game.finishWave()")
    check('shop')
    p.evaluate("""() => {
        if (sound.score.focus !== 0.72) throw new Error('Expected levelup focus 0.72, got ' + sound.score.focus);
        window.__levelupShopSource = sound.score.active.source;
    }""")
    p.locator('#levelup-cards > *').first.click()
    assert p.evaluate("sound.score.active?.key === 'shop' && sound.score.active.source === window.__levelupShopSource && sound.score.focus === 1")
    p.evaluate("delete window.__levelupShopSource")
    p.evaluate('game.startWave(3)')
    check('elite')
    p.evaluate('game.startWave(10)')
    check('boss')
    p.evaluate('game.finishWave()')
    check('victory')
    p.click('#btn-endless')
    check('shop')
    p.evaluate("""() => {
        game.startWave(11);
        game.desperateCount=1;
        game.player.invuln=0;
        game.player.hp=0;
        game.damagePlayer(1000);
    }""")
    check('gameover')
    p.click('#btn-play-again')
    check('title')
    p.reload()
    p.evaluate("document.getElementById('loading-screen')?.classList.add('is-ready')")
    p.click('#btn-start-game')
    p.evaluate("async () => { window.sound = (await import('./src/audio.js')).sound; }")
    check('combat')
    assert p.evaluate("!sound.score.cache.has('title')")
    p.wait_for_function("() => sound.score.cache.get('shop') instanceof AudioBuffer && sound.score.cache.size <= 3")
    assert not errors, errors
    print('Score transitions OK')
    browser.close()
    server.shutdown()
