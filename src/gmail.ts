import { gmail_v1, google } from "googleapis";

import type {
  DraftRequest,
  EmailMessage,
  InboxConnector,
  InboxDecision
} from "./agent.js";

export interface GmailInboxConnectorOptions {
  userEmail: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  refreshToken: string;
  maxResults?: number;
  query?: string;
  escalate?: (decision: InboxDecision) => Promise<void>;
}

export function createGmailConnectorFromEnv(
  env: NodeJS.ProcessEnv = process.env
): GmailInboxConnector {
  const options: GmailInboxConnectorOptions = {
    userEmail: readRequiredEnv(env, "GMAIL_USER_EMAIL"),
    clientId: readRequiredEnv(env, "GOOGLE_CLIENT_ID"),
    clientSecret: readRequiredEnv(env, "GOOGLE_CLIENT_SECRET"),
    redirectUri: readRequiredEnv(env, "GOOGLE_REDIRECT_URI"),
    refreshToken: readRequiredEnv(env, "GOOGLE_REFRESH_TOKEN")
  };
  const maxResults = readOptionalInteger(env.GMAIL_MAX_RESULTS);

  if (maxResults) {
    options.maxResults = maxResults;
  }

  if (env.GMAIL_QUERY) {
    options.query = env.GMAIL_QUERY;
  }

  return new GmailInboxConnector(options);
}

export class GmailInboxConnector implements InboxConnector {
  readonly provider = "gmail" as const;
  readonly displayName: string;

  private readonly gmail: gmail_v1.Gmail;
  private readonly userEmail: string;
  private readonly maxResults: number;
  private readonly query: string;
  private readonly escalateHandler: ((decision: InboxDecision) => Promise<void>) | undefined;

  constructor(options: GmailInboxConnectorOptions) {
    const auth = new google.auth.OAuth2(
      options.clientId,
      options.clientSecret,
      options.redirectUri
    );

    auth.setCredentials({
      refresh_token: options.refreshToken
    });

    this.gmail = google.gmail({ version: "v1", auth });
    this.userEmail = options.userEmail;
    this.displayName = `Gmail (${options.userEmail})`;
    this.maxResults = options.maxResults ?? 25;
    this.query = options.query ?? "in:inbox is:unread -in:drafts";
    this.escalateHandler = options.escalate;
  }

  async readIncoming(): Promise<EmailMessage[]> {
    const response = await this.gmail.users.messages.list({
      userId: "me",
      q: this.query,
      maxResults: this.maxResults
    });

    const messageRefs = response.data.messages ?? [];
    const messages = await Promise.all(
      messageRefs.map(async (messageRef) => {
        if (!messageRef.id) {
          return undefined;
        }

        return this.readMessage(messageRef.id);
      })
    );

    return messages.filter((message): message is EmailMessage => Boolean(message));
  }

  async createDraftReply(request: DraftRequest): Promise<void> {
    const draftMessage: gmail_v1.Schema$Message = {
      raw: encodeRfc822Message(buildRfc822Input(request, this.userEmail))
    };

    if (request.message.threadId) {
      draftMessage.threadId = request.message.threadId;
    }

    await this.gmail.users.drafts.create({
      userId: "me",
      requestBody: {
        message: draftMessage
      }
    });
  }

  async markAsRead(message: EmailMessage): Promise<void> {
    await this.gmail.users.messages.modify({
      userId: "me",
      id: message.id,
      requestBody: {
        removeLabelIds: ["UNREAD"]
      }
    });
  }

  async escalate(decision: InboxDecision): Promise<void> {
    await this.escalateHandler?.(decision);
  }

  private async readMessage(messageId: string): Promise<EmailMessage> {
    const response = await this.gmail.users.messages.get({
      userId: "me",
      id: messageId,
      format: "full"
    });

    return mapGmailMessage(response.data);
  }
}

export function mapGmailMessage(message: gmail_v1.Schema$Message): EmailMessage {
  if (!message.id) {
    throw new Error("Gmail message is missing an id.");
  }

  const headers = extractHeaders(message.payload?.headers ?? []);
  const internalDate = message.internalDate ? Number(message.internalDate) : undefined;
  const dateHeader = headers.date ? Date.parse(headers.date) : undefined;
  const receivedAt = new Date(firstFiniteNumber(internalDate, dateHeader, Date.now()));

  const email: EmailMessage = {
    id: message.id,
    from: headers.from ?? "Unknown sender",
    subject: headers.subject ?? "(no subject)",
    body: extractBody(message.payload),
    receivedAt,
    headers
  };

  if (message.threadId) {
    email.threadId = message.threadId;
  }

  return email;
}

export function encodeRfc822Message(input: {
  to: string;
  from: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
}): string {
  const headers = [
    ["To", input.to],
    ["From", input.from],
    ["Subject", input.subject],
    ["Content-Type", "text/plain; charset=utf-8"]
  ];

  if (input.inReplyTo) {
    headers.push(["In-Reply-To", input.inReplyTo]);
  }

  if (input.references) {
    headers.push(["References", input.references]);
  }

  const raw = [
    ...headers.map(([name, value]) => `${name}: ${value}`),
    "",
    input.body
  ].join("\r\n");

  return base64UrlEncode(raw);
}

function buildRfc822Input(
  request: DraftRequest,
  from: string
): Parameters<typeof encodeRfc822Message>[0] {
  const input: Parameters<typeof encodeRfc822Message>[0] = {
    to: request.message.from,
    from,
    subject: request.draft.subject,
    body: request.draft.body
  };

  const inReplyTo = request.message.headers?.["message-id"];
  if (inReplyTo) {
    input.inReplyTo = inReplyTo;
  }

  const references = request.message.headers?.references;
  if (references) {
    input.references = references;
  }

  return input;
}

function extractHeaders(headers: gmail_v1.Schema$MessagePartHeader[]): Record<string, string> {
  return headers.reduce<Record<string, string>>((result, header) => {
    if (header.name && header.value) {
      result[header.name.toLowerCase()] = header.value;
    }

    return result;
  }, {});
}

function extractBody(part: gmail_v1.Schema$MessagePart | undefined): string {
  if (!part) {
    return "";
  }

  if (part.mimeType === "text/plain" && part.body?.data) {
    return base64UrlDecode(part.body.data);
  }

  const plainTextPart = findPart(part.parts ?? [], "text/plain");
  if (plainTextPart?.body?.data) {
    return base64UrlDecode(plainTextPart.body.data);
  }

  const htmlPart = findPart(part.parts ?? [], "text/html");
  if (htmlPart?.body?.data) {
    return stripHtml(base64UrlDecode(htmlPart.body.data));
  }

  if (part.body?.data) {
    return base64UrlDecode(part.body.data);
  }

  return "";
}

function findPart(
  parts: gmail_v1.Schema$MessagePart[],
  mimeType: string
): gmail_v1.Schema$MessagePart | undefined {
  for (const part of parts) {
    if (part.mimeType === mimeType) {
      return part;
    }

    const nestedPart = findPart(part.parts ?? [], mimeType);
    if (nestedPart) {
      return nestedPart;
    }
  }

  return undefined;
}

function stripHtml(value: string): string {
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function base64UrlDecode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

function base64UrlEncode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function readRequiredEnv(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function readOptionalInteger(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }

  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Expected positive integer but received: ${value}`);
  }

  return parsed;
}

function firstFiniteNumber(...values: Array<number | undefined>): number {
  const finiteValue = values.find((value) => Number.isFinite(value));
  if (finiteValue === undefined) {
    throw new Error("Expected at least one finite number.");
  }

  return finiteValue;
}
