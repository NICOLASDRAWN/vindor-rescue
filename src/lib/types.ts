export type EmergencyCategory =
  | "missing_files"
  | "suspected_intrusion"
  | "phishing_accounts"
  | "slow_strange_pc";

export type OperatingSystem = "windows_11_10" | "macos" | "other";

export type PhaseStatus = "completed" | "active" | "pending";

export interface CasePhase {
  index: number;
  code: string;
  title: string;
  summary: string;
  status: PhaseStatus;
  completedAt?: string;
}

export interface EvidenceRecord {
  id: string;
  category: string;
  verdict: "clean" | "remediated" | "attention" | "pending";
  detail: string;
}

export interface RescueCase {
  id: string;
  createdAt: string;
  updatedAt: string;
  clientAlias: string;
  category: EmergencyCategory;
  categoryLabel: string;
  os: OperatingSystem;
  userNotes: string;
  severity: "ALTA" | "MEDIA" | "URGENTE";
  recoveryOutlook: string;
  doNotDo: string[];
  immediateSteps: string[];
  aiSummary: string;
  aiEngine: "ollama-local" | "forensic-rules";
  phases: CasePhase[];
  evidence: EvidenceRecord[];
  zeroTraceCertificate: {
    status: "issued" | "pending";
    sha256: string;
    issuedAt?: string;
    removedArtifactsCount: number;
  };
  whatsappUrl: string;
}

export interface TriageRequest {
  category: EmergencyCategory;
  os: OperatingSystem;
  clientAlias?: string;
  userNotes?: string;
}
