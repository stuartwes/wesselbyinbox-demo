export {
  InboxWesselbyAgent,
  classifyEmail,
  draftReply,
  type DraftReply,
  type DraftRequest,
  type EmailClassification,
  type EmailIntent,
  type EmailMessage,
  type EmailUrgency,
  type Escalation,
  type InboxConnector,
  type InboxDecision,
  type InboxDecisionStatus,
  type InboxProvider,
  type InboxWesselbyOptions,
  type VoiceProfile
} from "./agent.js";

export {
  InMemoryInboxConnector,
  createInboxConnector,
  inboxProviders,
  type InboxConnectorConfig
} from "./connectors.js";

export {
  GmailInboxConnector,
  createGmailConnectorFromEnv,
  encodeRfc822Message,
  mapGmailMessage,
  type GmailInboxConnectorOptions
} from "./gmail.js";
