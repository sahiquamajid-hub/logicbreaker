export type StepAction = 'goto' | 'fill' | 'click' | 'wait' | 'extract_state';

export interface DomElement {
  tag: string;
  'data-testid'?: string;
  id?: string;
  name?: string;
  type?: string;
  placeholder?: string;
  innerText?: string;
  href?: string;
}

export type DomElementInfo = DomElement;

export interface DomMap {
  targetUrl: string;
  title: string;
  elements: DomElement[];
  capturedAt: string;
}

export interface TestStep {
  action: StepAction;
  selector?: string;
  value?: string;
  description?: string;
}

export type AuditStep = TestStep;

export interface TestScenario {
  id: string;
  name: string;
  category:
    | 'happy_path'
    | 'replay_attack'
    | 'boundary_abuse'
    | 'workflow_bypass'
    | 'custom_rule';
  targetRule: string;
  description: string;
  steps: TestStep[];
}

export interface AuditRequest {
  targetUrl: string;
  rules: string[];
  useFallback?: boolean;
}

export interface ExtractedState {
  url: string;
  unitPrice: number | null;
  quantity: number | null;
  subtotal: number | null;
  discount: number | null;
  total: number | null;
  appliedCouponsCount: number | null;
  orderConfirmed: boolean;
  orderConfirmedText?: string;
  paidSessionFlag: boolean;
  httpStatus: number | null;
  consoleErrors: number;
}

export interface RunExecution {
  scenarioId: string;
  scenarioName: string;
  category: TestScenario['category'];
  targetRule: string;
  description: string;
  status: 'completed' | 'failed';
  error?: string;
  executedSteps: string[];
  durationMs: number;
  finalState: ExtractedState;
  screenshotBase64: string;
}

export interface OracleVerdict {
  scenarioId: string;
  scenarioName: string;
  category: TestScenario['category'];
  passed: boolean;
  vulnerable: boolean;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'none';
  ruleViolated?: string;
  reasoning: string;
  evidence: string[];
  recommendation?: string;
}

export interface AuditReport {
  id: string;
  targetUrl: string;
  rules: string[];
  domMap: DomMap;
  scenarios: TestScenario[];
  executions: RunExecution[];
  verdicts: OracleVerdict[];
  summary: {
    totalScenarios: number;
    vulnerabilitiesFound: number;
    passedCount: number;
    failedCount: number;
    overallStatus: 'VULNERABLE' | 'SECURE';
    riskScore: number;
  };
  modelsUsed?: {
    planner?: string;
    oracle?: string;
  };
  createdAt: string;
  durationMs: number;
  usedFallback?: boolean;
}

export interface PatchRequest {
  targetUrl: string;
  verdicts: OracleVerdict[];
  executions?: RunExecution[];
  rules?: string[];
}

export interface PatchResponse {
  summary: string;
  explanation: string;
  diff: string;
  filesModified: string[];
  modelUsed: string;
  verifiedUrl?: string;
}
