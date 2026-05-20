import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  InMemoryInboxConnector,
  InboxWesselbyAgent,
  classifyEmail,
  type EmailMessage
} from "../src/index.js";

const voiceProfile = {
  name: "Stuart",
  signature: "Best,\nStuart",
  preferredPhrases: ["Appreciate you sending this over."]
};

describe("Inbox Wesselby", () => {
  it("classifies urgency and intent from customer email", () => {
    const message = email({
      id: "refund",
      subject: "Urgent refund needed",
      body: "I was charged twice and need a refund ASAP."
    });

    const classification = classifyEmail(message);

    assert.equal(classification.urgency, "high");
    assert.equal(classification.intent, "billing");
    assert.ok(classification.confidence > 0.7);
    assert.match(classification.summary, /high billing email/);
  });

  it("sorts urgent messages first, drafts routine replies, and escalates tricky ones", async () => {
    const messages = [
      email({
        id: "sales",
        subject: "Pricing question",
        body: "Can you send pricing for the team plan?",
        receivedAt: new Date("2026-05-20T09:00:00.000Z")
      }),
      email({
        id: "legal",
        subject: "Legal issue",
        body: "Our lawyer wants to discuss a possible data breach immediately.",
        receivedAt: new Date("2026-05-20T10:00:00.000Z")
      }),
      email({
        id: "thanks",
        subject: "Thanks",
        body: "Thanks for the quick answer.",
        receivedAt: new Date("2026-05-20T11:00:00.000Z")
      })
    ];
    const connector = new InMemoryInboxConnector({ messages });
    const agent = new InboxWesselbyAgent({ connector, voiceProfile });

    const decisions = await agent.processIncoming();

    assert.equal(decisions[0]?.message.id, "legal");
    assert.equal(decisions[0]?.status, "escalated");
    assert.equal(connector.escalations.length, 1);

    assert.equal(connector.drafts.length, 2);
    assert.deepEqual(
      connector.drafts.map((draft) => draft.message.id).sort(),
      ["sales", "thanks"]
    );
    assert.deepEqual(connector.readMessageIds.sort(), ["sales", "thanks"]);
  });

  it("drafts in the configured voice for one-click approval", async () => {
    const connector = new InMemoryInboxConnector({
      messages: [
        email({
          id: "demo",
          from: "Maya Patel <maya@example.com>",
          subject: "Can I book a demo?",
          body: "We would like a product demo and a quote."
        })
      ]
    });
    const agent = new InboxWesselbyAgent({ connector, voiceProfile });

    await agent.processIncoming();

    assert.equal(connector.drafts[0]?.draft.approvalLabel, "Approve and send");
    assert.match(connector.drafts[0]?.draft.body ?? "", /Hi Maya,/);
    assert.match(connector.drafts[0]?.draft.body ?? "", /Appreciate you sending this over/);
    assert.match(connector.drafts[0]?.draft.body ?? "", /Best,\nStuart/);
  });
});

function email(overrides: Partial<EmailMessage>): EmailMessage {
  return {
    id: "message",
    from: "Customer <customer@example.com>",
    subject: "Question",
    body: "Can you help?",
    receivedAt: new Date("2026-05-20T08:00:00.000Z"),
    ...overrides
  };
}
