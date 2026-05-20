import type {
  DraftRequest,
  EmailMessage,
  InboxConnector,
  InboxDecision,
  InboxProvider
} from "./agent.js";

export interface InboxConnectorConfig {
  provider: InboxProvider;
  displayName: string;
  readIncoming: () => Promise<EmailMessage[]>;
  createDraftReply: (request: DraftRequest) => Promise<void>;
  markAsRead?: (message: EmailMessage) => Promise<void>;
  escalate?: (decision: InboxDecision) => Promise<void>;
}

export function createInboxConnector(config: InboxConnectorConfig): InboxConnector {
  const connector: InboxConnector = {
    provider: config.provider,
    displayName: config.displayName,
    readIncoming: config.readIncoming,
    createDraftReply: config.createDraftReply,
    markAsRead: config.markAsRead ?? (() => Promise.resolve())
  };

  if (config.escalate) {
    connector.escalate = config.escalate;
  }

  return connector;
}

export class InMemoryInboxConnector implements InboxConnector {
  readonly provider: InboxProvider;
  readonly displayName: string;
  readonly drafts: DraftRequest[] = [];
  readonly readMessageIds: string[] = [];
  readonly escalations: InboxDecision[] = [];

  private readonly messages: EmailMessage[];

  constructor(options: {
    provider?: InboxProvider;
    displayName?: string;
    messages: EmailMessage[];
  }) {
    this.provider = options.provider ?? "shared-inbox";
    this.displayName = options.displayName ?? "Demo shared inbox";
    this.messages = [...options.messages];
  }

  async readIncoming(): Promise<EmailMessage[]> {
    return this.messages.filter((message) => !this.readMessageIds.includes(message.id));
  }

  async createDraftReply(request: DraftRequest): Promise<void> {
    this.drafts.push(request);
  }

  async markAsRead(message: EmailMessage): Promise<void> {
    if (!this.readMessageIds.includes(message.id)) {
      this.readMessageIds.push(message.id);
    }
  }

  async escalate(decision: InboxDecision): Promise<void> {
    this.escalations.push(decision);
  }
}

export const inboxProviders = {
  gmail: {
    provider: "gmail",
    label: "Gmail",
    integrationNote:
      "Use Google OAuth and the Gmail API to read unread messages and create draft replies."
  },
  outlook: {
    provider: "outlook",
    label: "Outlook",
    integrationNote:
      "Use Microsoft Graph permissions to read mail folders and create reply drafts."
  },
  sharedInbox: {
    provider: "shared-inbox",
    label: "Shared inbox",
    integrationNote:
      "Wrap the shared inbox vendor API behind the InboxConnector contract."
  }
} as const;
