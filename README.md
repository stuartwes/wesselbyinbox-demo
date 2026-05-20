# The Inbox Wesselby

The Inbox Wesselby is a customer-email agent that reads every incoming message,
sorts it by urgency and intent, drafts replies in your voice for one-click
approval, and escalates the genuinely tricky conversations to a daily human
review queue.

It is designed to sit behind Gmail, Outlook, or a shared inbox integration. The
repo includes a working Gmail connector plus a provider-agnostic connector
contract for Outlook and shared inboxes.

## What it does

- Reads incoming customer emails from an inbox connector.
- Classifies urgency: `critical`, `high`, `normal`, or `low`.
- Classifies intent: support, sales, billing, account, complaint, feedback, or
  other.
- Drafts a customer reply using the configured voice profile.
- Leaves every draft in a one-click approval state rather than auto-sending.
- Escalates low-confidence, legal, security, complaint, or otherwise tricky
  emails to a human reviewer.
- Connects to Gmail with Google OAuth and the Gmail API.
- Supports connector contracts for Outlook and shared inbox systems.

## Quick start

```bash
npm install
npm run check
```

## Example

```ts
import {
  InboxWesselbyAgent,
  InMemoryInboxConnector
} from "wesselbyinbox-demo";

const connector = new InMemoryInboxConnector({
  provider: "shared-inbox",
  messages: [
    {
      id: "customer-1",
      from: "Maya Patel <maya@example.com>",
      subject: "Can I book a demo?",
      body: "We would like a product demo and a quote.",
      receivedAt: new Date()
    }
  ]
});

const agent = new InboxWesselbyAgent({
  connector,
  voiceProfile: {
    name: "Stuart",
    signature: "Best,\nStuart",
    preferredPhrases: ["Appreciate you sending this over."]
  }
});

const decisions = await agent.processIncoming();
console.log(decisions);
```

## Connector model

Real Gmail, Outlook, and shared inbox integrations implement the
`InboxConnector` interface:

1. `readIncoming()` fetches unread or new customer emails.
2. `createDraftReply()` creates the proposed response in the provider.
3. `markAsRead()` marks drafted messages as handled by the agent.
4. `escalate()` optionally posts tricky messages into a human-review queue.

Provider-specific authentication stays outside the agent. That keeps OAuth,
Microsoft Graph permissions, and shared inbox API credentials isolated from the
classification and drafting workflow.

## Connect Gmail for Stuart

Yes: The Inbox Wesselby can connect to `stuart@stuartwesselby.com` through
Google OAuth. It needs a Google Cloud OAuth client and a refresh token with Gmail
mailbox access. Secrets should be stored in environment variables, not committed
to the repo.

Copy `.env.example` and fill in the credential values:

```bash
cp .env.example .env
```

```dotenv
GMAIL_USER_EMAIL=stuart@stuartwesselby.com
GOOGLE_CLIENT_ID=your-google-oauth-client-id
GOOGLE_CLIENT_SECRET=your-google-oauth-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3000/oauth/google/callback
GOOGLE_REFRESH_TOKEN=your-refresh-token
GMAIL_QUERY=in:inbox is:unread -in:drafts
GMAIL_MAX_RESULTS=25
```

The connector uses these Gmail API actions:

- `users.messages.list` to find unread inbox messages.
- `users.messages.get` to read message headers and body text.
- `users.drafts.create` to create a reply draft for human approval.
- `users.messages.modify` to remove the `UNREAD` label after drafting.

Example:

```ts
import {
  GmailInboxConnector,
  InboxWesselbyAgent
} from "wesselbyinbox-demo";

const connector = new GmailInboxConnector({
  userEmail: "stuart@stuartwesselby.com",
  clientId: process.env.GOOGLE_CLIENT_ID!,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
  redirectUri: process.env.GOOGLE_REDIRECT_URI!,
  refreshToken: process.env.GOOGLE_REFRESH_TOKEN!
});

const agent = new InboxWesselbyAgent({
  connector,
  voiceProfile: {
    name: "Stuart",
    signature: "Best,\nStuart",
    preferredPhrases: ["Appreciate you sending this over."]
  }
});

await agent.processIncoming();
```

The agent creates drafts only. It does not send email automatically.
