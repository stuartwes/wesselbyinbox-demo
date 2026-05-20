# The Inbox Wesselby

The Inbox Wesselby is a customer-email agent that reads every incoming message,
sorts it by urgency and intent, drafts replies in your voice for one-click
approval, and escalates the genuinely tricky conversations to a daily human
review queue.

It is designed to sit behind Gmail, Outlook, or a shared inbox integration. The
first version in this repo focuses on the agent contract and workflow so each
provider can be connected behind the same interface.

## What it does

- Reads incoming customer emails from an inbox connector.
- Classifies urgency: `critical`, `high`, `normal`, or `low`.
- Classifies intent: support, sales, billing, account, complaint, feedback, or
  other.
- Drafts a customer reply using the configured voice profile.
- Leaves every draft in a one-click approval state rather than auto-sending.
- Escalates low-confidence, legal, security, complaint, or otherwise tricky
  emails to a human reviewer.
- Supports connector contracts for Gmail, Outlook, and shared inbox systems.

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

Real Gmail, Outlook, and shared inbox integrations should implement the
`InboxConnector` interface:

1. `readIncoming()` fetches unread or new customer emails.
2. `createDraftReply()` creates the proposed response in the provider.
3. `markAsRead()` marks drafted messages as handled by the agent.
4. `escalate()` optionally posts tricky messages into a human-review queue.

Provider-specific authentication stays outside the agent. That keeps OAuth,
Microsoft Graph permissions, and shared inbox API credentials isolated from the
classification and drafting workflow.
