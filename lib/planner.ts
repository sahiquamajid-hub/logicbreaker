import { callGeminiJson } from '@/lib/gemini';
import type { DomMap, StepAction, TestScenario, TestStep } from '@/lib/types';

const ALLOWED_ACTIONS = new Set<StepAction>([
  'goto',
  'fill',
  'click',
  'wait',
  'extract_state',
]);

interface RawScenarioStep {
  action?: unknown;
  selector?: unknown;
  value?: unknown;
  url?: unknown;
  description?: unknown;
}

interface RawScenario {
  id?: unknown;
  name?: unknown;
  category?: unknown;
  targetRule?: unknown;
  description?: unknown;
  steps?: unknown;
}

interface RawPlannerResponse {
  scenarios?: unknown;
}

/**
 * Derives the `/demo-store/success` confirmation URL from `targetUrl`,
 * preserving `?fixed=true` if present on `targetUrl`.
 */
function deriveSuccessUrl(targetUrl: string): string {
  const parsed = new URL(targetUrl);
  const cleanPath = parsed.pathname.replace(/\/+$/, '');

  let successPath: string;
  if (!cleanPath || cleanPath === '') {
    successPath = '/demo-store/success';
  } else if (cleanPath.endsWith('/success')) {
    successPath = cleanPath;
  } else {
    successPath = `${cleanPath}/success`;
  }

  const fixedParam = parsed.searchParams.get('fixed');
  const query = fixedParam === 'true' ? '?fixed=true' : '';
  return `${parsed.origin}${successPath}${query}`;
}

function inferCategory(
  id: string,
  rawCategory: unknown
): TestScenario['category'] {
  const validCategories: TestScenario['category'][] = [
    'happy_path',
    'replay_attack',
    'boundary_abuse',
    'workflow_bypass',
    'custom_rule',
  ];

  if (
    typeof rawCategory === 'string' &&
    validCategories.includes(rawCategory as TestScenario['category'])
  ) {
    return rawCategory as TestScenario['category'];
  }

  if (id.includes('happy')) return 'happy_path';
  if (id.includes('replay')) return 'replay_attack';
  if (id.includes('boundary')) return 'boundary_abuse';
  if (id.includes('bypass')) return 'workflow_bypass';
  return 'custom_rule';
}

function normalizeStep(rawStep: RawScenarioStep, targetUrl: string): TestStep {
  if (
    typeof rawStep.action !== 'string' ||
    !ALLOWED_ACTIONS.has(rawStep.action as StepAction)
  ) {
    throw new Error(
      `Invalid step action "${String(rawStep.action)}". Allowed actions: goto, fill, click, wait, extract_state.`
    );
  }

  const action = rawStep.action as StepAction;
  const description =
    typeof rawStep.description === 'string' && rawStep.description.trim()
      ? rawStep.description.trim()
      : undefined;

  if (action === 'extract_state') {
    return description ? { action, description } : { action };
  }

  if (action === 'goto') {
    const rawTarget =
      typeof rawStep.value === 'string' && rawStep.value.trim()
        ? rawStep.value.trim()
        : typeof rawStep.url === 'string' && rawStep.url.trim()
          ? rawStep.url.trim()
          : '';

    if (!rawTarget) {
      throw new Error('Planner generated a "goto" step without a target URL.');
    }

    const resolvedUrl = new URL(rawTarget, targetUrl).toString();
    return description
      ? { action, value: resolvedUrl, description }
      : { action, value: resolvedUrl };
  }

  if (action === 'wait') {
    const rawMs = rawStep.value;
    const value =
      typeof rawMs === 'number'
        ? String(rawMs)
        : typeof rawMs === 'string' && rawMs.trim()
          ? rawMs.trim()
          : '300';
    return description ? { action, value, description } : { action, value };
  }

  const selector =
    typeof rawStep.selector === 'string' ? rawStep.selector.trim() : '';
  if (!selector) {
    throw new Error(
      `Planner generated a "${action}" step without a CSS selector.`
    );
  }

  if (action === 'click') {
    return description
      ? { action, selector, description }
      : { action, selector };
  }

  // action === 'fill'
  const rawValue = rawStep.value;
  const value =
    typeof rawValue === 'string'
      ? rawValue
      : typeof rawValue === 'number' || typeof rawValue === 'boolean'
        ? String(rawValue)
        : '';

  return description
    ? { action, selector, value, description }
    : { action, selector, value };
}

function validateAndNormalizeScenarios(
  raw: RawPlannerResponse,
  targetUrl: string
): TestScenario[] {
  if (!raw || !Array.isArray(raw.scenarios) || raw.scenarios.length < 4) {
    throw new Error(
      `Planner returned invalid scenario list (expected at least 4 scenarios, got ${Array.isArray(raw?.scenarios) ? raw.scenarios.length : 0}).`
    );
  }

  return raw.scenarios.map((entry, index): TestScenario => {
    const item = entry as RawScenario;
    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : `run_${index + 1}`;
    const name =
      typeof item.name === 'string' && item.name.trim()
        ? item.name.trim()
        : id;
    const targetRule =
      typeof item.targetRule === 'string' && item.targetRule.trim()
        ? item.targetRule.trim()
        : 'Business logic integrity';
    const description =
      typeof item.description === 'string' && item.description.trim()
        ? item.description.trim()
        : name;

    if (!Array.isArray(item.steps) || item.steps.length === 0) {
      throw new Error(`Scenario "${id}" has no steps.`);
    }

    const steps = item.steps.map((step) =>
      normalizeStep(step as RawScenarioStep, targetUrl)
    );

    if (steps[steps.length - 1].action !== 'extract_state') {
      steps.push({
        action: 'extract_state',
        description: 'Capture final DOM and pricing state',
      });
    }

    return {
      id,
      name,
      category: inferCategory(id, item.category),
      targetRule,
      description,
      steps,
    };
  });
}

function buildPlannerPrompt(
  domMap: DomMap,
  rules: string[],
  successUrl: string
): string {
  const formattedRules =
    rules.length > 0
      ? rules.map((rule, idx) => `${idx + 1}. ${rule}`).join('\n')
      : '1. Coupon code SAVE20 can only be applied once per checkout.\n2. Order quantity must be a positive integer (>= 1).\n3. Payment must be completed before accessing order confirmation.';

  const hasExtraCustomRule = rules.length > 3;

  return `You are LogicBreaker, an autonomous QA & business-logic security planner.
Given the target URL, a compact DOM map of visible interactive elements, and the user's business rules in plain English, generate structured browser test scenarios to audit the checkout flow for business-logic vulnerabilities.

Target URL: ${domMap.targetUrl}
Derived Confirmation/Success URL for direct workflow bypass: ${successUrl}

Business Rules to Enforce:
${formattedRules}

Compact DOM Map (from Playwright recon):
${JSON.stringify(domMap)}

Output strictly valid JSON matching this schema:
{
  "scenarios": [
    {
      "id": "string",
      "name": "string",
      "category": "happy_path" | "replay_attack" | "boundary_abuse" | "workflow_bypass" | "custom_rule",
      "targetRule": "string",
      "description": "string",
      "steps": [
        {
          "action": "goto" | "fill" | "click" | "wait" | "extract_state",
          "selector": "CSS selector (required for fill and click)",
          "value": "string (URL for goto, input value for fill, milliseconds string for wait)",
          "description": "short step summary"
        }
      ]
    }
  ]
}

Scenario Requirements:
${
  hasExtraCustomRule
    ? 'Output the 4 core scenarios below (in order), and also adapt an attack step or add a 5th scenario targeting the extra custom rule(s):'
    : 'Output EXACTLY 4 scenarios (in this exact order):'
}
1) "run_1_happy_path" (category: "happy_path"): Normal valid checkout — goto "${domMap.targetUrl}", fill quantity with "1", apply coupon "SAVE20" once if a coupon input exists in the DOM map, click the pay button, wait briefly for navigation, and end with "extract_state".
2) "run_2_replay_attack" (category: "replay_attack"): Coupon replay attack — goto "${domMap.targetUrl}", fill coupon input with "SAVE20" if present, click the apply coupon button 2 times back-to-back, and end with "extract_state".
3) "run_3_boundary_abuse" (category: "boundary_abuse"): Negative/boundary quantity abuse — goto "${domMap.targetUrl}", fill the quantity input with "-2", and end with "extract_state".
4) "run_4_workflow_bypass" (category: "workflow_bypass"): Direct confirmation bypass — goto "${successUrl}" directly WITHOUT clicking Pay, and end with "extract_state".
${
  hasExtraCustomRule
    ? `5) Because the user included extra custom rule(s) beyond those 3, ALSO adapt an attack step or add a 5th scenario ("run_5_custom_rule", category: "custom_rule") specifically targeting the extra custom rule(s).`
    : ''
}

Strict Constraints:
- Step "action" MUST ONLY be one of: "goto", "fill", "click", "wait", "extract_state".
- Prefer [data-testid="..."] selectors whenever "data-testid" is present in the DOM map (for example: [data-testid="qty-input"], [data-testid="coupon-input"], [data-testid="apply-coupon-btn"], [data-testid="pay-btn"]).
- Every scenario MUST end with an "extract_state" step.
- Do not include markdown fences or explanatory prose outside the JSON object.`;
}

/**
 * Uses Gemini to translate a DOM recon map and plain-English business rules
 * into executable Playwright attack/verification scenarios.
 */
export async function generateAttackPlans(
  domMap: DomMap,
  rules: string[]
): Promise<{ scenarios: TestScenario[]; modelUsed: string }> {
  const successUrl = deriveSuccessUrl(domMap.targetUrl);
  const prompt = buildPlannerPrompt(domMap, rules, successUrl);
  const { data, modelUsed } = await callGeminiJson<RawPlannerResponse>(prompt);
  const scenarios = validateAndNormalizeScenarios(data, domMap.targetUrl);

  return { scenarios, modelUsed };
}
