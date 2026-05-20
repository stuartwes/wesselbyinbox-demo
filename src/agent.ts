export type InboxProvider = "gmail" | "outlook" | "shared-inbox";

export type EmailIntent =
  | "support"
  | "sales"
  | "billing"
  | "account"
  | "complaint"
  | "feedback"
  | "other";

export type EmailUrgency = "critical" | "high" | "normal" | "low";

export type InboxDecisionStatus = "drafted" | "escalated";

export interface EmailMessage {
  id: string;
  from: string;
  subject: string;
  body: string;
  receivedAt: Date;
  threadId?: string;
  headers?: Record<string, string>;
}

export interface EmailClassification {
  urgency: EmailUrgency;
  intent: EmailIntent;
  confidence: number;
  summary: string;
  signals: string[];
}

export interface VoiceProfile {
  name: string;
  signature: string;
  tone?: "warm" | "direct" | "formal";
  preferredPhrases?: string[];
}

export interface DraftReply {
  subject: string;
  body: string;
  approvalLabel: string;
  confidence: number;
}

export interface Escalation {
  reason: string;
  suggestedOwner: "human-review";
  notes: string[];
}

export interface InboxDecision {
  message: EmailMessage;
  classification: EmailClassification;
  status: InboxDecisionStatus;
  draft?: DraftReply;
  escalation?: Escalation;
}

export interface DraftRequest {
  message: EmailMessage;
  classification: EmailClassification;
  draft: DraftReply;
}

export interface InboxConnector {
  provider: InboxProvider;
  displayName: string;
  readIncoming(): Promise<EmailMessage[]>;
  createDraftReply(request: DraftRequest): Promise<void>;
  markAsRead(message: EmailMessage): Promise<void>;
  escalate?(decision: InboxDecision): Promise<void>;
}

export interface InboxWesselbyOptions {
  connector: InboxConnector;
  voiceProfile: VoiceProfile;
  escalationConfidenceThreshold?: number;
  trickyPhrases?: string[];
}

const DEFAULT_ESCALATION_CONFIDENCE_THRESHOLD = 0.55;

const URGENCY_ORDER: Record<EmailUrgency, number> = {
  critical: 0,
  high: 1,
  normal: 2,
  low: 3
};

const CRITICAL_KEYWORDS = [
  "lawsuit",
  "lawyer",
  "legal",
  "data breach",
  "security breach",
  "fraud",
  "chargeback",
  "press inquiry"
];

const HIGH_URGENCY_KEYWORDS = [
  "urgent",
  "asap",
  "immediately",
  "broken",
  "can't log in",
  "cannot log in",
  "refund",
  "cancel",
  "angry",
  "unacceptable"
];

const LOW_URGENCY_KEYWORDS = [
  "fyi",
  "thank you",
  "thanks",
  "nice to have",
  "no rush"
];

const INTENT_KEYWORDS: Record<EmailIntent, string[]> = {
  support: ["help", "issue", "problem", "bug", "broken", "error", "can't", "cannot"],
  sales: ["pricing", "demo", "trial", "quote", "purchase", "plan", "buy"],
  billing: ["invoice", "payment", "charge", "refund", "billing", "receipt"],
  account: ["login", "password", "account", "access", "sign in", "reset"],
  complaint: ["angry", "unhappy", "unacceptable", "disappointed", "complaint", "cancel"],
  feedback: ["feedback", "suggestion", "idea", "feature request", "love", "thanks"],
  other: []
};

const DEFAULT_TRICKY_PHRASES = [
  "lawyer",
  "legal",
  "lawsuit",
  "data breach",
  "security breach",
  "fraud",
  "press inquiry",
  "contract",
  "enterprise agreement"
];

export class InboxWesselbyAgent {
  private readonly connector: InboxConnector;
  private readonly voiceProfile: VoiceProfile;
  private readonly escalationConfidenceThreshold: number;
  private readonly trickyPhrases: string[];

  constructor(options: InboxWesselbyOptions) {
    this.connector = options.connector;
    this.voiceProfile = options.voiceProfile;
    this.escalationConfidenceThreshold =
      options.escalationConfidenceThreshold ?? DEFAULT_ESCALATION_CONFIDENCE_THRESHOLD;
    this.trickyPhrases = [...DEFAULT_TRICKY_PHRASES, ...(options.trickyPhrases ?? [])];
  }

  async processIncoming(): Promise<InboxDecision[]> {
    const messages = await this.connector.readIncoming();
    const decisions = messages
      .map((message) => this.decide(message))
      .sort(compareInboxDecisions);

    for (const decision of decisions) {
      if (decision.status === "drafted" && decision.draft) {
        await this.connector.createDraftReply({
          message: decision.message,
          classification: decision.classification,
          draft: decision.draft
        });
        await this.connector.markAsRead(decision.message);
      }

      if (decision.status === "escalated") {
        await this.connector.escalate?.(decision);
      }
    }

    return decisions;
  }

  decide(message: EmailMessage): InboxDecision {
    const classification = classifyEmail(message);
    const escalation = this.getEscalation(classification, message);

    if (escalation) {
      return {
        message,
        classification,
        status: "escalated",
        escalation
      };
    }

    return {
      message,
      classification,
      status: "drafted",
      draft: draftReply(message, classification, this.voiceProfile)
    };
  }

  private getEscalation(
    classification: EmailClassification,
    message: EmailMessage
  ): Escalation | undefined {
    const text = normalize(`${message.subject} ${message.body}`);
    const matchedTrickyPhrases = this.trickyPhrases.filter((phrase) => text.includes(phrase));
    const notes: string[] = [];

    if (classification.confidence < this.escalationConfidenceThreshold) {
      notes.push(
        `Classification confidence ${classification.confidence.toFixed(2)} is below threshold ${this.escalationConfidenceThreshold.toFixed(2)}.`
      );
    }

    if (classification.urgency === "critical") {
      notes.push("Critical urgency detected.");
    }

    if (matchedTrickyPhrases.length > 0) {
      notes.push(`Matched tricky phrase(s): ${matchedTrickyPhrases.join(", ")}.`);
    }

    if (classification.intent === "complaint" && classification.urgency !== "low") {
      notes.push("Complaint with non-low urgency should be reviewed by a human.");
    }

    if (notes.length === 0) {
      return undefined;
    }

    return {
      reason: "Needs human judgment before a customer response is sent.",
      suggestedOwner: "human-review",
      notes
    };
  }
}

export function classifyEmail(message: EmailMessage): EmailClassification {
  const text = normalize(`${message.subject} ${message.body}`);
  const signals: string[] = [];
  const urgency = classifyUrgency(text, signals);
  const { intent, confidence: intentConfidence } = classifyIntent(text, signals);
  const confidence = calculateConfidence(urgency, intentConfidence, signals.length);

  return {
    urgency,
    intent,
    confidence,
    summary: summarizeMessage(message, intent, urgency),
    signals
  };
}

export function draftReply(
  message: EmailMessage,
  classification: EmailClassification,
  voiceProfile: VoiceProfile
): DraftReply {
  const greetingName = extractFirstName(message.from);
  const greeting = greetingName ? `Hi ${greetingName},` : "Hi,";
  const toneLine = buildToneLine(classification, voiceProfile);
  const phraseLine = voiceProfile.preferredPhrases?.[0]
    ? `${voiceProfile.preferredPhrases[0]} `
    : "";

  return {
    subject: message.subject.toLowerCase().startsWith("re:")
      ? message.subject
      : `Re: ${message.subject}`,
    body: [
      greeting,
      "",
      `${phraseLine}${toneLine}`,
      "",
      buildNextStepLine(classification),
      "",
      voiceProfile.signature
    ].join("\n"),
    approvalLabel: "Approve and send",
    confidence: Math.min(0.98, classification.confidence + 0.08)
  };
}

function classifyUrgency(text: string, signals: string[]): EmailUrgency {
  const criticalMatches = findMatches(text, CRITICAL_KEYWORDS);
  if (criticalMatches.length > 0) {
    signals.push(...criticalMatches.map((match) => `critical:${match}`));
    return "critical";
  }

  const highMatches = findMatches(text, HIGH_URGENCY_KEYWORDS);
  if (highMatches.length > 0) {
    signals.push(...highMatches.map((match) => `high:${match}`));
    return "high";
  }

  const lowMatches = findMatches(text, LOW_URGENCY_KEYWORDS);
  if (lowMatches.length > 0) {
    signals.push(...lowMatches.map((match) => `low:${match}`));
    return "low";
  }

  signals.push("urgency:normal-default");
  return "normal";
}

function classifyIntent(
  text: string,
  signals: string[]
): { intent: EmailIntent; confidence: number } {
  const scores = Object.entries(INTENT_KEYWORDS)
    .filter(([intent]) => intent !== "other")
    .map(([intent, keywords]) => ({
      intent: intent as EmailIntent,
      matches: findMatches(text, keywords)
    }))
    .sort((a, b) => b.matches.length - a.matches.length);

  const bestMatch = scores[0];
  if (!bestMatch || bestMatch.matches.length === 0) {
    signals.push("intent:other-default");
    return { intent: "other", confidence: 0.42 };
  }

  signals.push(...bestMatch.matches.map((match) => `intent:${bestMatch.intent}:${match}`));
  return {
    intent: bestMatch.intent,
    confidence: Math.min(0.9, 0.58 + bestMatch.matches.length * 0.12)
  };
}

function calculateConfidence(
  urgency: EmailUrgency,
  intentConfidence: number,
  signalCount: number
): number {
  const urgencyBoost = urgency === "normal" ? 0 : 0.05;
  const signalBoost = Math.min(0.08, signalCount * 0.01);
  return roundToTwoDecimals(Math.min(0.96, intentConfidence + urgencyBoost + signalBoost));
}

function summarizeMessage(
  message: EmailMessage,
  intent: EmailIntent,
  urgency: EmailUrgency
): string {
  return `${urgency} ${intent} email from ${message.from}: ${message.subject}`;
}

function buildToneLine(
  classification: EmailClassification,
  voiceProfile: VoiceProfile
): string {
  const owner = voiceProfile.name;

  if (classification.intent === "sales") {
    return `Thanks for reaching out. ${owner} can help with pricing and next steps.`;
  }

  if (classification.intent === "billing") {
    return `Thanks for flagging this. ${owner} will review the billing details and make sure this is handled carefully.`;
  }

  if (classification.intent === "account") {
    return `Thanks for the note. ${owner} will help get access sorted and keep you posted.`;
  }

  if (classification.intent === "feedback") {
    return `Thanks for taking the time to send this through. ${owner} really appreciates the feedback.`;
  }

  if (classification.urgency === "high") {
    return `Thanks for raising this. ${owner} has this on the radar and will prioritize it.`;
  }

  return `Thanks for reaching out. ${owner} will take a look and come back with a clear answer.`;
}

function buildNextStepLine(classification: EmailClassification): string {
  if (classification.urgency === "high") {
    return "I will review the details and follow up with the next concrete step shortly.";
  }

  if (classification.intent === "sales") {
    return "If there is any extra context that would help, please send it over and I will include it in the reply.";
  }

  return "I will check the details and reply with the right next step.";
}

function compareInboxDecisions(a: InboxDecision, b: InboxDecision): number {
  const urgencyComparison =
    URGENCY_ORDER[a.classification.urgency] - URGENCY_ORDER[b.classification.urgency];

  if (urgencyComparison !== 0) {
    return urgencyComparison;
  }

  return b.message.receivedAt.getTime() - a.message.receivedAt.getTime();
}

function extractFirstName(from: string): string | undefined {
  const displayName = from.split("<")[0]?.trim().replace(/^"|"$/g, "");
  if (!displayName || displayName.includes("@")) {
    return undefined;
  }

  return displayName.split(/\s+/)[0];
}

function findMatches(text: string, keywords: string[]): string[] {
  return keywords.filter((keyword) => text.includes(keyword));
}

function normalize(value: string): string {
  return value.toLowerCase();
}

function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}
