export type SampleRiskLevel = "high" | "medium" | "low";

export interface SampleFactor {
  name: string;
  description: string;
  weight: number;
  evidence: string[];
}

export interface SampleWallet {
  id: string;
  label: string;
  sampleRef: string;
  riskLevel: SampleRiskLevel;
  riskScore: number;
  confidence: number;
  dataCoverage: number;
  fundingStatus: "resolved" | "funded_by_known_service" | "unresolved";
  factors: SampleFactor[];
}

export const SAMPLE_WALLETS: SampleWallet[] = [
  {
    id: "amber-fox",
    label: "amber-fox",
    sampleRef: "sample-amber-fox-01",
    riskLevel: "high",
    riskScore: 65,
    confidence: 0.72,
    dataCoverage: 0.84,
    fundingStatus: "resolved",
    factors: [
      {
        name: "shared_funding_source",
        description:
          "Multiple screened wallets received funds from the same address within the configured funding window.",
        weight: 25,
        evidence: [
          "wallet:sample-common-funder",
          "wallet:sample-amber-fox-01",
          "tx:fictional-tx-441",
        ],
      },
      {
        name: "synchronized_activity",
        description:
          "Several screened wallets used the same non-generic program list within the configured short time window or slot.",
        weight: 20,
        evidence: [
          "wallet:sample-amber-fox-01",
          "wallet:sample-quartz-moth-03",
          "tx:fictional-tx-582",
        ],
      },
      {
        name: "fan_in_out",
        description:
          "Observed transfers show a fan-out pattern involving multiple counterparties.",
        weight: 20,
        evidence: [
          "wallet:sample-amber-fox-01",
          "wallet:sample-ivory-heron-04",
          "tx:fictional-tx-613",
        ],
      },
    ],
  },
  {
    id: "cobalt-wren",
    label: "cobalt-wren",
    sampleRef: "sample-cobalt-wren-02",
    riskLevel: "medium",
    riskScore: 45,
    confidence: 0.58,
    dataCoverage: 0.67,
    fundingStatus: "funded_by_known_service",
    factors: [
      {
        name: "shared_funding_source",
        description:
          "Multiple screened wallets received funds from the same address within the configured funding window.",
        weight: 25,
        evidence: [
          "wallet:sample-common-funder",
          "wallet:sample-cobalt-wren-02",
          "tx:fictional-tx-441",
        ],
      },
      {
        name: "fresh_wallet",
        description:
          "The wallet's earliest observed activity is close to the campaign start; this is not proof of account creation time.",
        weight: 10,
        evidence: ["wallet:sample-cobalt-wren-02"],
      },
      {
        name: "very_little_history",
        description:
          "Few transactions were available in the queried history; limited history reduces confidence and is not independent proof of Sybil activity.",
        weight: 10,
        evidence: ["wallet:sample-cobalt-wren-02", "tx:fictional-tx-704"],
      },
    ],
  },
  {
    id: "quartz-moth",
    label: "quartz-moth",
    sampleRef: "sample-quartz-moth-03",
    riskLevel: "low",
    riskScore: 10,
    confidence: 0.41,
    dataCoverage: 0.9,
    fundingStatus: "resolved",
    factors: [
      {
        name: "fresh_wallet",
        description:
          "The wallet's earliest observed activity is close to the campaign start; this is not proof of account creation time.",
        weight: 10,
        evidence: ["wallet:sample-quartz-moth-03"],
      },
    ],
  },
];

export const SAMPLE_WALLET_BY_ID = new Map(
  SAMPLE_WALLETS.map((wallet) => [wallet.id, wallet])
);

export const SCREENING_SCAN_STEPS = [
  "Collecting recent transaction history…",
  "Running screening rules…",
  "Assembling evidence…",
];

export const SAMPLE_FUNDING_STATUS_LABEL: Record<
  SampleWallet["fundingStatus"],
  string
> = {
  resolved: "Resolved",
  funded_by_known_service: "Funded by known service",
  unresolved: "Unresolved",
};

export interface SampleClusterNode {
  id: string;
  label: string;
  kind: "member" | "funder";
  riskLevel: SampleRiskLevel | null;
  x: number;
  y: number;
  signals: string[];
  note: string;
}

export interface SampleCluster {
  sharedSignals: SampleFactor[];
  nodes: SampleClusterNode[];
}

export const SAMPLE_CLUSTER: SampleCluster = {
  sharedSignals: [
    {
      name: "shared_funding_source",
      description:
        "Multiple screened wallets received funds from the same address within the configured funding window.",
      weight: 25,
      evidence: [
        "wallet:sample-common-funder",
        "wallet:sample-amber-fox-01",
        "wallet:sample-cobalt-wren-02",
        "tx:fictional-tx-441",
      ],
    },
    {
      name: "synchronized_activity",
      description:
        "Several screened wallets used the same non-generic program list within the configured short time window or slot.",
      weight: 20,
      evidence: [
        "wallet:sample-amber-fox-01",
        "wallet:sample-quartz-moth-03",
        "tx:fictional-tx-582",
      ],
    },
    {
      name: "fan_in_out",
      description:
        "Observed transfers show a fan-out pattern involving multiple counterparties.",
      weight: 20,
      evidence: [
        "wallet:sample-amber-fox-01",
        "wallet:sample-ivory-heron-04",
        "tx:fictional-tx-613",
      ],
    },
  ],
  nodes: [
    {
      id: "sample-amber-fox-01",
      label: "amber-fox",
      kind: "member",
      riskLevel: "high",
      x: 20,
      y: 24,
      signals: ["shared_funding_source", "synchronized_activity", "fan_in_out"],
      note: "Screened cohort member.",
    },
    {
      id: "sample-cobalt-wren-02",
      label: "cobalt-wren",
      kind: "member",
      riskLevel: "medium",
      x: 80,
      y: 24,
      signals: ["shared_funding_source"],
      note: "Screened cohort member.",
    },
    {
      id: "sample-quartz-moth-03",
      label: "quartz-moth",
      kind: "member",
      riskLevel: "low",
      x: 20,
      y: 76,
      signals: ["synchronized_activity", "fan_in_out"],
      note: "Screened cohort member.",
    },
    {
      id: "sample-ivory-heron-04",
      label: "ivory-heron",
      kind: "member",
      riskLevel: "medium",
      x: 80,
      y: 76,
      signals: ["fan_in_out"],
      note: "Screened cohort member.",
    },
    {
      id: "sample-common-funder",
      label: "funder",
      kind: "funder",
      riskLevel: null,
      x: 50,
      y: 13,
      signals: ["shared_funding_source"],
      note: "Referenced in evidence · outside the screened cohort.",
    },
  ],
};

export const API_SAMPLE_ENDPOINT = "POST /api/v1/screen";

export const API_SAMPLE_REQUEST = `{
  "wallets": ["<FICTIONAL_WALLET_1>", "<FICTIONAL_WALLET_2>"],
  "thresholds": {
    "campaignStartedAt": "2026-01-01T00:00:00Z"
  }
}`;

export const API_SAMPLE_RESPONSE_LINES: {
  text: string;
  tone?: "key" | "value" | "muted";
}[] = [
  { text: "{" },
  { text: '  "success": true,', tone: "key" },
  { text: '  "data": {' },
  { text: '    "assessmentMode": "complete",', tone: "value" },
  { text: '    "summary": {' },
  { text: '      "walletsScreened": 2, "highRisk": 1,', tone: "key" },
  { text: '      "lowRisk": 1, "clustersFlagged": 1', tone: "key" },
  { text: "    }" },
  { text: "  }" },
  { text: "}" },
];
