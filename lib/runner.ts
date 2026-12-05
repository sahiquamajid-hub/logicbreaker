import { chromium, type Browser, type Page } from 'playwright';
import type {
  ExtractedState,
  RunExecution,
  TestScenario,
  TestStep,
} from '@/lib/types';

const STEP_TIMEOUT_MS = 8000;

function parseNumericText(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isNegative = trimmed.includes('-');
  const cleaned = trimmed.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;

  const parsed = Number.parseFloat(cleaned);
  if (Number.isNaN(parsed)) return null;

  if (parsed === 0) return 0;
  return isNegative ? -Math.abs(parsed) : parsed;
}

function emptyState(
  url: string,
  httpStatus: number | null,
  consoleErrors: number
): ExtractedState {
  return {
    url,
    unitPrice: null,
    quantity: null,
    subtotal: null,
    discount: null,
    total: null,
    appliedCouponsCount: null,
    orderConfirmed: false,
    paidSessionFlag: false,
    httpStatus,
    consoleErrors,
  };
}

async function extractDomState(
  page: Page,
  httpStatus: number | null,
  consoleErrors: number
): Promise<ExtractedState> {
  // Allow client-side React state updates or Next.js router transitions to settle briefly.
  await page.waitForTimeout(250);

  const raw = await page.evaluate(() => {
    const readText = (testId: string): string | null => {
      const el = document.querySelector(`[data-testid="${testId}"]`);
      if (!el) return null;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        return el.value ?? null;
      }
      return el.textContent ?? null;
    };

    const orderConfirmedEl = document.querySelector(
      '[data-testid="order-confirmed"]'
    );
    const isOrderConfirmedVisible = (() => {
      if (!orderConfirmedEl) return false;
      const style = window.getComputedStyle(orderConfirmedEl);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
      const rect = orderConfirmedEl.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    })();

    let paidSessionFlag = false;
    try {
      paidSessionFlag = window.sessionStorage.getItem('paid') === 'true';
    } catch {
      paidSessionFlag = false;
    }

    return {
      url: window.location.href,
      unitPriceRaw: readText('unit-price'),
      qtyRaw: readText('qty-input'),
      subtotalRaw: readText('subtotal-display'),
      discountRaw: readText('discount-display'),
      totalRaw: readText('total-display'),
      appliedCouponsRaw: readText('applied-coupons-count'),
      orderConfirmed: isOrderConfirmedVisible,
      orderConfirmedText: isOrderConfirmedVisible
        ? orderConfirmedEl?.textContent?.trim() || undefined
        : undefined,
      paidSessionFlag,
    };
  });

  return {
    url: raw.url,
    unitPrice: parseNumericText(raw.unitPriceRaw),
    quantity: parseNumericText(raw.qtyRaw),
    subtotal: parseNumericText(raw.subtotalRaw),
    discount: parseNumericText(raw.discountRaw),
    total: parseNumericText(raw.totalRaw),
    appliedCouponsCount: parseNumericText(raw.appliedCouponsRaw),
    orderConfirmed: raw.orderConfirmed,
    orderConfirmedText: raw.orderConfirmedText,
    paidSessionFlag: raw.paidSessionFlag,
    httpStatus,
    consoleErrors,
  };
}

async function captureJpegScreenshot(page: Page): Promise<string> {
  const buffer = await page.screenshot({
    type: 'jpeg',
    quality: 65,
  });
  return `data:image/jpeg;base64,${buffer.toString('base64')}`;
}

async function executeStep(
  page: Page,
  step: TestStep,
  targetUrl: string,
  executedSteps: string[],
  getDiagnostics: () => { httpStatus: number | null; consoleErrors: number }
): Promise<ExtractedState | null> {
  switch (step.action) {
    case 'goto': {
      const destination = step.value
        ? new URL(step.value, targetUrl).toString()
        : targetUrl;
      await page.goto(destination, {
        waitUntil: 'networkidle',
        timeout: STEP_TIMEOUT_MS,
      });
      executedSteps.push(`goto ${destination}`);
      return null;
    }

    case 'fill': {
      if (!step.selector) {
        throw new Error('Step action "fill" requires a selector.');
      }
      const value = step.value ?? '';
      await page.locator(step.selector).first().fill(value, {
        timeout: STEP_TIMEOUT_MS,
      });
      executedSteps.push(`fill ${step.selector} = "${value}"`);
      return null;
    }

    case 'click': {
      if (!step.selector) {
        throw new Error('Step action "click" requires a selector.');
      }
      await page.locator(step.selector).first().click({
        timeout: STEP_TIMEOUT_MS,
      });
      executedSteps.push(`click ${step.selector}`);
      return null;
    }

    case 'wait': {
      const parsedMs = Number(step.value);
      const ms = Number.isFinite(parsedMs)
        ? Math.min(Math.max(parsedMs, 0), STEP_TIMEOUT_MS)
        : 300;
      await page.waitForTimeout(ms);
      executedSteps.push(`wait ${ms}ms`);
      return null;
    }

    case 'extract_state': {
      const { httpStatus, consoleErrors } = getDiagnostics();
      const state = await extractDomState(page, httpStatus, consoleErrors);
      executedSteps.push(
        `extract_state (url=${state.url}, qty=${state.quantity}, coupons=${state.appliedCouponsCount}, total=${state.total}, confirmed=${state.orderConfirmed})`
      );
      return state;
    }
  }
}

/**
 * Runs each attack/verification scenario sequentially in an isolated Chromium
 * browser context so cookies, React state, and sessionStorage never leak across runs.
 */
export async function executeScenarios(
  targetUrl: string,
  scenarios: TestScenario[]
): Promise<RunExecution[]> {
  const headless = process.env.PLAYWRIGHT_HEADLESS !== 'false';
  const slowMo = headless ? 0 : 180;
  let browser: Browser | undefined;

  try {
    browser = await chromium.launch({ headless, slowMo });
    const executions: RunExecution[] = [];

    for (const scenario of scenarios) {
      const startedAt = Date.now();
      const executedSteps: string[] = [];
      let consoleErrors = 0;
      let lastHttpStatus: number | null = null;
      let status: RunExecution['status'] = 'completed';
      let errorMessage: string | undefined;
      let finalState: ExtractedState = emptyState(targetUrl, null, 0);
      let screenshotBase64 = '';

      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
      });

      try {
        const page = await context.newPage();
        page.setDefaultTimeout(STEP_TIMEOUT_MS);

        page.on('console', (msg) => {
          if (msg.type() === 'error') {
            consoleErrors++;
          }
        });
        page.on('pageerror', () => {
          consoleErrors++;
        });
        page.on('response', (res) => {
          if (
            res.url() === page.url() ||
            res.request().isNavigationRequest()
          ) {
            lastHttpStatus = res.status();
          }
        });

        let capturedState: ExtractedState | null = null;

        for (const step of scenario.steps) {
          if (step.action !== 'goto' && page.url() === 'about:blank') {
            await page.goto(targetUrl, {
              waitUntil: 'networkidle',
              timeout: STEP_TIMEOUT_MS,
            });
            executedSteps.push(`goto ${targetUrl} (auto-initial navigation)`);
          }

          const stepState = await executeStep(
            page,
            step,
            targetUrl,
            executedSteps,
            () => ({ httpStatus: lastHttpStatus, consoleErrors })
          );
          if (stepState) {
            capturedState = stepState;
          } else {
            capturedState = null;
          }
        }

        finalState =
          capturedState ??
          (await extractDomState(page, lastHttpStatus, consoleErrors));
        screenshotBase64 = await captureJpegScreenshot(page);
      } catch (error) {
        status = 'failed';
        errorMessage =
          error instanceof Error ? error.message : String(error);
        executedSteps.push(`error: ${errorMessage}`);

        try {
          const pages = context.pages();
          if (pages.length > 0) {
            const activePage = pages[pages.length - 1];
            finalState = await extractDomState(
              activePage,
              lastHttpStatus,
              consoleErrors
            );
            screenshotBase64 = await captureJpegScreenshot(activePage);
          }
        } catch {
          finalState = emptyState(targetUrl, lastHttpStatus, consoleErrors);
        }
      } finally {
        await context.close();
      }

      executions.push({
        scenarioId: scenario.id,
        scenarioName: scenario.name,
        category: scenario.category,
        targetRule: scenario.targetRule,
        description: scenario.description,
        status,
        ...(errorMessage ? { error: errorMessage } : {}),
        executedSteps,
        durationMs: Date.now() - startedAt,
        finalState,
        screenshotBase64,
      });
    }

    return executions;
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}
