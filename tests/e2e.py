# End-to-end check in headless Chromium with a fake GitHub API. Run: python3 tests/e2e.py
import json, subprocess, sys, time, hashlib
from playwright.sync_api import sync_playwright

FILES = {
  'webgame.json': json.dumps({'title': 'Demo', 'icon': 'icon.png', 'include': ['index.html', 'icon.png']}),
  'index.html': '<!doctype html><html><head><title>x</title></head><body><div id=v></div><script>document.getElementById("v").textContent="v:"+WG_VERSION.shortSha+":"+WG_VERSION.date</script></body></html>',
  'icon.png': 'PNGDATA',
}
sha = lambda s: hashlib.sha1(s.encode()).hexdigest()
state = {'offline': False, 'commit': 'a' * 40}
def api(route):
    url = route.request.url
    if state['offline']: return route.abort()
    if route.request.headers.get('authorization') != 'Bearer tok': return route.fulfill(status=404, body='{}')
    if '/git/trees/' in url:
        et = 'W/"%s"' % state['commit']
        if route.request.headers.get('if-none-match') == et: return route.fulfill(status=304, body='')
        tree = [{'path': p, 'type': 'blob', 'sha': sha(c), 'size': len(c)} for p, c in FILES.items()]
        return route.fulfill(headers={'ETag': et, 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'ETag'}, body=json.dumps({'tree': tree, 'truncated': False}))
    if '/git/blobs/' in url:
        c = next(c for c in FILES.values() if sha(c) == url.split('/')[-1])
        return route.fulfill(headers={'Access-Control-Allow-Origin': '*'}, body=c)
    if '/commits/' in url:
        return route.fulfill(headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'sha': state['commit'], 'commit': {'committer': {'date': '2026-12-06T10:00:00Z'}, 'message': 'm'}}))
    route.continue_()

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8123'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
ok = True
def check(name, cond, extra=''):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, extra if not cond else '')
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(); ctx.route('https://api.github.com/**', api)
        pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8123/index.html'); pg.wait_for_function('navigator.serviceWorker.controller || true'); time.sleep(1); pg.reload()
        pg.click('#addBtn'); pg.fill('#repoIn', 'https://github.com/me/demo'); pg.fill('#tokIn', 'tok'); pg.click('#addGo')
        pg.wait_for_url('**/app.html?app=me--demo'); pg.wait_for_function('document.getElementById("title").textContent=="Demo"')
        check('app page shows title from webgame.json', True)
        check('versionLine has commit', 'Commit aaaaaaa' in pg.inner_text('#versionLine'), pg.inner_text('#versionLine'))
        link = pg.evaluate('document.getElementById("copyLink") && location.origin')
        man = pg.evaluate('fetch(document.querySelector("link[rel=manifest]").href).then(r=>r.json())')
        check('manifest name + start_url with token', man['name'] == 'Demo' and 'k=tok' in man['start_url'] and 'repo=me%2Fdemo' in man['start_url'], man)
        pg.goto('http://localhost:8123/play.html?app=me--demo'); pg.wait_for_url('**/g/me--demo/index.html')
        pg.wait_for_function('document.getElementById("v").textContent.startsWith("v:aaaaaaa")')
        check('app runs with WG_VERSION injected', 'v:aaaaaaa:2026-12-06T10:00:00Z' == pg.inner_text('#v'), pg.inner_text('#v'))
        check('version.json endpoint', pg.evaluate('fetch("../me--demo/__wg/version.json").then(r=>r.json())')['shortSha'] == 'aaaaaaa')
        state['offline'] = True
        pg.goto('http://localhost:8123/play.html?app=me--demo'); pg.wait_for_selector('text=Continue with installed version')
        check('offline shows failure + continue', 'Could not update' in pg.inner_text('#screen'))
        pg.click('text=Continue with installed version'); pg.wait_for_url('**/g/me--demo/index.html')
        check('offline continue runs installed copy', pg.inner_text('#v').startswith('v:aaaaaaa'))
        state['offline'] = False; state['commit'] = 'b' * 40
        pg.goto('http://localhost:8123/play.html?app=me--demo'); pg.wait_for_url('**/g/me--demo/index.html')
        pg.wait_for_function('document.getElementById("v").textContent.startsWith("v:bbbbbbb")')
        check('update on launch picks up new commit', True)
        pg2 = ctx.new_page()   # share link into a fresh profile
        c2 = b.new_context(); c2.route('https://api.github.com/**', api); q = c2.new_page()
        q.goto('http://localhost:8123/#repo=me%2Fdemo&k=tok'); q.wait_for_url('**/app.html?app=me--demo')
        check('share link adds the app and strips the token from the address', 'tok' not in q.url and 'k=' not in q.url, q.url)
        check('no page errors', not errs, errs)
        b.close()
finally:
    srv.terminate()
sys.exit(0 if ok else 1)
