import { chromium, type Browser } from 'playwright';
import type { DomElement, DomMap } from '@/lib/types';

const RECON_TIMEOUT_MS = 15000;

/**
 * Navigates to `targetUrl` in headless Chromium and extracts a compact map
 * of visible interactive and test-id-annotated DOM elements.
 */
export async function runDomRecon(targetUrl: string): Promise<DomMap> {
  const headless = process.env.PLAYWRIGHT_HEADLESS !== 'false';
  let browser: Browser | undefined;

  try {
    browser = await chromium.launch({ headless });
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(RECON_TIMEOUT_MS);

    await page.goto(targetUrl, {
      waitUntil: 'networkidle',
      timeout: RECON_TIMEOUT_MS,
    });

    const title = await page.title();
    const elements = await page.evaluate((): DomElement[] => {
      const nodes = document.querySelectorAll('input, button, a, [data-testid]');
      const results: DomElement[] = [];

      for (const el of nodes) {
        const style = window.getComputedStyle(el);
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          parseFloat(style.opacity) === 0
        ) {
          continue;
        }

        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
          continue;
        }

        const item: DomElement = {
          tag: el.tagName.toLowerCase(),
        };

        const dataTestId = el.getAttribute('data-testid')?.trim();
        if (dataTestId) item['data-testid'] = dataTestId;

        const id = el.id?.trim();
        if (id) item.id = id;

        const name = el.getAttribute('name')?.trim();
        if (name) item.name = name;

        const type = el.getAttribute('type')?.trim();
        if (type) item.type = type;

        const placeholder = el.getAttribute('placeholder')?.trim();
        if (placeholder) item.placeholder = placeholder;

        const rawText =
          el instanceof HTMLElement ? el.innerText : (el.textContent ?? '');
        const innerText = rawText.trim().replace(/\s+/g, ' ').slice(0, 120);
        if (innerText) item.innerText = innerText;

        if (el instanceof HTMLAnchorElement) {
          const href = el.getAttribute('href')?.trim();
          if (href) item.href = href;
        }

        results.push(item);
      }

      return results;
    });

    return {
      targetUrl,
      title,
      elements,
      capturedAt: new Date().toISOString(),
    };
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}
