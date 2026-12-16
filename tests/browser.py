"""Run from repository root with Playwright and its browsers installed."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright
import sys
import shutil

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
Thread(target=server.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{server.server_port}/?dev=1'

# Keep real workers except when explicitly injecting a delivery failure.
hooks = """
window.jobs = [];
const NativeWorker = Worker;
window.Worker = class extends NativeWorker {
  constructor(url){super(url); jobs.push(this)}
  postMessage(input){if(!window.hold) super.postMessage(input)}
};
const later = window.setTimeout;
window.setTimeout = (fn, ms, ...rest) => later(fn, window.fast && ms===30000 ? 40 : ms,...rest);
window.ticks = 0;
setInterval(()=>ticks++, 20);
"""

def check_troop_order(page):
    order = ['Infantry', 'Cavalry', 'Archers']
    groups = page.locator('.formation-grid').all()
    assert len(groups) == 4
    result = page.evaluate('analysisCache.get(analysisCacheKey(getInputs()))')
    setups = [result['recommended'], result['maxMarchSetup']]
    formations = [s[key] for s in setups for key in ('comp', 'leader')]
    for group, formation in zip(groups, formations):
        cards = group.locator('.troop-card').all()
        assert len(cards) == 3
        # Read one frame so smooth scrolling cannot move the viewport between cards.
        boxes = group.locator('.troop-card').evaluate_all(
            'cards => cards.map(c => c.getBoundingClientRect().toJSON())')
        positions = [(box['top'], box['left']) for box in boxes]
        assert all(0 <= box['left'] < box['right'] <= page.viewport_size['width'] + 1 for box in boxes)
        for card, troop in zip(cards, order):
            assert card.locator('span:last-child').text_content() == troop
            assert card.locator('strong').inner_text() == f"{formation[troop.lower()]:,}"
            percent = card.locator('.troop-percent')
            if percent.count():
                assert percent.inner_text() == page.evaluate(
                    '([count,total]) => formationPct(count,total)', [formation[troop.lower()],formation['total']])
        assert positions == sorted(positions)
    copied = page.evaluate('buildCopyRecommendationText()')
    labels = [line.split(':')[0].split()[-1] for line in copied.splitlines()
              if any(f' {name}:' in line for name in order)]
    assert labels == order * 5  # Input inventory plus the four formations.
    report = page.locator('#report > div').all_text_contents()
    assert all(icon in report[i] for i, icon in enumerate(['🛡', '🐎', '🏹']))


def test(p, name):
    mobile = name == 'mobile'
    kind = 'chromium' if mobile else name
    options = {}
    if kind == 'chromium' and shutil.which('chromium'):
        options['executable_path'] = shutil.which('chromium')
    browser = getattr(p,kind).launch(**options)
    print(name,browser.version,flush=True)
    page = browser.new_page(**(p.devices['Pixel 5'] if mobile else {}))
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.add_init_script(hooks)
    if mobile:
        page.context.new_cdp_session(page).send('Emulation.setCPUThrottlingRate',{'rate':4})
    page.goto(url)
    js = page.evaluate
    def run():
        js('ticks=0; goButton.click(); goButton.click()')
    def done():
        page.wait_for_function('!goButton.disabled',timeout=35000)
        print(js('[diagnostics.textContent,copyStatus.textContent,ticks]'),flush=True)
        assert not errors,errors
        assert js('!details.classList.contains("hidden") && analysisProgress.hidden')
    js('resetButton.click(); includeLeader.click(); includeLeader.click()')
    page.select_option('#maxMarches','6')
    page.select_option('#allianceCap','110000')
    assert js('jobs.length===0')
    run()
    assert js('!analysisProgress.hidden && goButton.disabled && jobs.length===1')
    js('includeLeader.click()')
    done()
    assert js('ticks>1 && analysisCache.size===2 && recSummary.textContent.includes("Leader")')
    print('switch ms',js('''() => {const t=performance.now();includeLeader.click();return performance.now()-t}'''))
    js('copyButton.click()')
    assert js('jobs.length===1 && hits===1 && !copyButton.disabled')
    for key,value in zip(['infantry','cavalry','archers'],[325056,262874,468796]):
        page.fill('#'+key,str(value))
    assert js('analysisCache.size===0 && details.classList.contains("hidden") && copyButton.disabled')
    run()
    js('cancelAnalysis.click()')
    assert js('!goButton.disabled && copyStatus.textContent.includes("cancelled")')
    run()
    js('infantry.dispatchEvent(new Event("input"))')
    assert js('!goButton.disabled && !analysisCache.size')
    js('hold=true')
    run()
    js('jobs[2].onmessage({data:{error:"stale"}})')
    assert js('goButton.disabled')
    js('jobs.at(-1).onerror()')
    assert js('!goButton.disabled && !analysisCache.size')
    js('fast=true')
    run()
    page.wait_for_function('copyStatus.textContent.includes("timed out")')
    js('fast=false; hold=false')
    run()
    done()
    assert js('jobs.length===6 && ticks>1')
    page.fill('#leaderSize','0')
    run()
    done()
    assert js('leaderBreakdownCard.style.display==="none"')
    page.fill('#archers','0')
    run()
    done()
    assert js('joinArchers.textContent==="—" && copyButton.disabled')
    js('resetButton.click()')
    assert js('jobs.length===8 && !analysisCache.size')
    page.route('**/optimizer-worker.js*',lambda route:route.abort())
    run()
    page.wait_for_function('!goButton.disabled && copyStatus.textContent.includes("could not run")')
    page.unroute('**/optimizer-worker.js*')
    run()
    done()
    assert not errors,errors
    check_troop_order(page)
    first = js('buildCopyRecommendationText()')
    run()
    done()
    assert first == js('buildCopyRecommendationText()')
    js('hold=true')
    run()
    js('resetButton.click()')
    assert js('!goButton.disabled && !analysisCache.size && analysisProgress.hidden')
    run()
    js('jobs.at(-1).onmessage({data:{engine:"old"}})')
    assert js('!goButton.disabled && copyStatus.textContent.includes("failed")')
    page.goto(url.split('?')[0])
    assert js('jobs.length===0 && diagnostics.hidden')
    run()
    done()
    assert js('diagnostics.hidden && !document.querySelector("#developerModePanel")')
    browser.close()
    print(name,'PASS')

with sync_playwright() as p:
    for name in sys.argv[1:] or ['chromium','firefox','webkit','mobile']:
        test(p,name)
