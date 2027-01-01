export type Tone = "primary" | "neutral" | "warning" | "danger";
export type RiskLevel = "high" | "medium" | "low" | "unknown";
export type ReviewDecisionValue =
  "approve" | "flag" | "exclude_pending_review" | "unknown";

export interface ApiIssue {
  code: string;
  message: string;
  status?: number;
}

export interface ConsoleSession {
  walletAddress: string;
  expiresAt: string;
}

export interface EvidenceFactor {
  name: string;
  description: string;
  weight: number;
  evidence: string[];
}

export interface AttestationEvidence {
  source: string;
  status: string;
  verified: boolean;
  trustScore: number | null;
  riskLevel: string | null;
  issuer: string | null;
  expiresAt: string | null;
  attestationPda: string | null;
}

export interface WalletAssessment {
  address: string;
  riskLevel: RiskLevel | string;
  assessmentType: string;
  attestation: AttestationEvidence | null;
  riskScore: number | null;
  factors: EvidenceFactor[];
  confidence: number;
  dataCoverage: number;
  limitations: string[];
  fundingStatus?:
    "known_service" | "funded_by_known_service" | "resolved" | "unresolved";
  fundingSource?: string | null;
  fundingReason?:
    "history_cap" | "not_found" | "rpc_error" | "unsupported" | null;
  fundingPath?: string[];
  notUserWallet?: boolean;
}

export interface ScreeningCluster {
  members: string[];
  sharedSignals: EvidenceFactor[];
  evidence: string[];
}

export interface ScreenSummary {
  walletsScreened: number;
  clustersFlagged: number;
  highRisk: number;
  mediumRisk: number;
  lowRisk: number;
  unknownRisk?: number;
  unresolvedWallets?: number;
}

export interface ScreenResponse {
  runId?: string;
  screenedAt: string;
  assessmentMode: string;
  sources: {
    transactions: string;
    attestations: string;
  };
  clusters: ScreeningCluster[];
  assessments: WalletAssessment[];
  summary: ScreenSummary;
}

export interface SignalThresholds {
  fundingWindowSeconds?: number;
  syncWindowSeconds?: number;
  syncWalletCount?: number;
  repeatedBehaviorMin?: number;
  fanThreshold?: number;
  lowHistoryTransactions?: number;
  freshnessWindowSeconds?: number;
  campaignStartedAt?: string;
  mediumRiskThreshold?: number;
  highRiskThreshold?: number;
  weights?: Record<string, number>;
}

export interface ScreenRequest {
  wallets: string[];
  thresholds?: SignalThresholds;
}

export interface ScreeningRun {
  id: string;
  ranAt: string;
  request: ScreenRequest;
  response: ScreenResponse;
}

export interface ScreeningRunPage {
  items: ScreeningRun[];
  offset: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface ReadyChecks {
  database?: string;
  solanaDataSource?: string;
  screeningAuth?: string;
  redis?: string;
  [check: string]: string | undefined;
}

export interface BackendStatusSnapshot {
  backend: {
    reachable: boolean;
    ready: boolean;
    readyStatus: string | null;
    readyHttpStatus: number | null;
    checks: ReadyChecks | null;
    apiBaseUrl: string;
  };
  screening: {
    configured: boolean;
  };
  operator: {
    connected: boolean;
    prefix: string | null;
    ownerWallet: string | null;
    connectedAt: string | null;
  };
}

export interface Campaign {
  id: string;
  name: string;
  description: string | null;
  screeningStatus: string;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignWallet {
  id: string;
  campaignId: string;
  address: string;
  screeningStatus: string;
  assessment: Partial<WalletAssessment> & {
    status?: string;
    limitations?: unknown[];
  };
  submittedAt: string;
  reviewDecision: {
    decision?: string;
    reviewer?: string;
    rationale?: string;
    recorded_at?: string;
  } | null;
}

export interface ImportWalletsResult {
  campaignId: string;
  submitted: number;
  added: number;
  duplicates: number;
  totalWallets: number;
}

export interface ApiKeyRecord {
  id: string;
  keyPrefix: string;
  ownerWallet: string;
  name: string;
  isActive: boolean;
  permissions: Record<string, unknown> | null;
  lastUsedAt: string | null;
  createdAt: string;
  expiresAt: string | null;
}

export interface ApiKeyWithSecret extends Omit<ApiKeyRecord, "lastUsedAt"> {
  key: string;
}

export interface RequestLog {
  id: string;
  ownerWallet: string;
  method: string;
  endpoint: string;
  statusCode: number;
  errorMessage: string | null;
  durationMs: number | null;
  createdAt: string;
  status?: "success" | "error" | "unauthorized" | "rate_limited" | "invalid";
}

export interface RequestLogStats {
  totalRequests: number;
  successful: number;
  errors: number;
  unauthorized: number;
  rateLimited: number;
}

export interface ConsoleUsageResponse {
  ownerWallet: string;
  stats: RequestLogStats | null;
  logs: RequestLog[] | null;
  statsError: ApiIssue | null;
  logsError: ApiIssue | null;
}
