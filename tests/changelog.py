"""Check the public release notes against the release checkout, or a local preview."""
from pathlib import Path
import re
import shutil
import sys
from playwright.sync_api import sync_playwright

base = sys.argv[1] if len(sys.argv) > 1 else 'https://apxtools.org/'
expected = Path('changelog.html').read_bytes()
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    for width in (1440, 390, 320):
        page = browser.new_page(viewport={'width': width, 'height': 900})
        home = page.goto(base)
        assert home.status == 200
        version = page.locator('.version-pill').inner_text()
        link = page.locator('nav a[href="changelog.html"]')
        with page.expect_navigation() as navigation:
            link.click()
        response = navigation.value
        # Cloudflare can append its analytics beacon for browser requests only.
        html = re.sub(
            rb'(?<=</main>\n)<script [^>]*src="https://static\.cloudflareinsights\.com/beacon\.min\.js/[^"]+"'
            rb'[^>]*data-cf-beacon=[^>]*></script>\n(?=</body>)',
            b'', response.body(), count=1)
        assert response.status == 200 and html == expected, 'Public release notes differ from checkout'
        assert page.locator('.version-pill').inner_text() == version
        entries = page.locator('article.changelog-entry')
        assert entries.first.locator('h2').inner_text() == version, 'Latest entry must match the optimizer'
        assert entries.count() > 1 and entries.last.is_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert page.evaluate('''Array.from(document.querySelectorAll("article, h2, dd, li")).every(el =>
            el.clientWidth >= el.scrollWidth && el.getBoundingClientRect().height > 0)''')
        print(response.url, response.status, version, width, entries.count(), 'entries')
        page.close()
    browser.close()
