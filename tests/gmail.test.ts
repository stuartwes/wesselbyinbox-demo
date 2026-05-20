import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  createGmailConnectorFromEnv,
  encodeRfc822Message,
  mapGmailMessage
} from "../src/index.js";

describe("Gmail connector utilities", () => {
  it("maps Gmail API messages into Inbox Wesselby email messages", () => {
    const body = Buffer.from("I need pricing for a new team plan.", "utf8").toString(
      "base64url"
    );

    const message = mapGmailMessage({
      id: "gmail-message-1",
      threadId: "thread-1",
      internalDate: "1779284400000",
      payload: {
        headers: [
          { name: "From", value: "Maya Patel <maya@example.com>" },
          { name: "Subject", value: "Pricing question" },
          { name: "Message-ID", value: "<message-1@example.com>" }
        ],
        parts: [
          {
            mimeType: "text/plain",
            body: { data: body }
          }
        ]
      }
    });

    assert.equal(message.id, "gmail-message-1");
    assert.equal(message.threadId, "thread-1");
    assert.equal(message.from, "Maya Patel <maya@example.com>");
    assert.equal(message.subject, "Pricing question");
    assert.equal(message.body, "I need pricing for a new team plan.");
    assert.equal(message.headers?.["message-id"], "<message-1@example.com>");
  });

  it("encodes draft replies as Gmail-compatible base64url RFC 822 messages", () => {
    const raw = encodeRfc822Message({
      to: "Maya Patel <maya@example.com>",
      from: "stuart@stuartwesselby.com",
      subject: "Re: Pricing question",
      body: "Hi Maya,\n\nThanks for reaching out.\n\nBest,\nStuart",
      inReplyTo: "<message-1@example.com>",
      references: "<message-1@example.com>"
    });
    const decoded = Buffer.from(raw, "base64url").toString("utf8");

    assert.match(decoded, /To: Maya Patel <maya@example.com>/);
    assert.match(decoded, /From: stuart@stuartwesselby.com/);
    assert.match(decoded, /Subject: Re: Pricing question/);
    assert.match(decoded, /In-Reply-To: <message-1@example.com>/);
    assert.match(decoded, /Hi Maya,/);
  });

  it("loads Stuart's Gmail account from environment config", () => {
    const connector = createGmailConnectorFromEnv({
      GMAIL_USER_EMAIL: "stuart@stuartwesselby.com",
      GOOGLE_CLIENT_ID: "client-id",
      GOOGLE_CLIENT_SECRET: "client-secret",
      GOOGLE_REDIRECT_URI: "http://localhost:3000/oauth/google/callback",
      GOOGLE_REFRESH_TOKEN: "refresh-token"
    });

    assert.equal(connector.provider, "gmail");
    assert.equal(connector.displayName, "Gmail (stuart@stuartwesselby.com)");
  });
});
