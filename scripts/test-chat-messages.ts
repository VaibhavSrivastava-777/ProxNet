/** Run: npx tsx scripts/test-chat-messages.ts */
import assert from "node:assert/strict";
import { lastIncoming, mergeMessages, receiptFor, restoreCached, type ChatMessage } from "../lib/chat/messages";

const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
const msg = (id: string, over: Partial<ChatMessage> = {}): ChatMessage => ({ id, body: id, created_at: at(1), isOwn: true, ...over });

// The server copy replaces the local one, so a message never appears twice.
assert.deepEqual(mergeMessages([msg("a")], [msg("a", { local: "sent" })]), [msg("a")]);
// A refresh that started before the send finished does not drop the message.
assert.deepEqual(mergeMessages([], [msg("a", { local: "sent" })]).map((m) => m.id), ["a"]);
// Failed messages stay until retried; server messages that are gone do not linger.
assert.deepEqual(mergeMessages([msg("b")], [msg("old"), msg("f", { local: "failed" })]).map((m) => m.id), ["b", "f"]);

assert.equal(receiptFor(msg("a", { local: "sending" }), at(9)), "sending");
assert.equal(receiptFor(msg("a", { local: "failed" }), at(9)), "failed");
assert.equal(receiptFor(msg("a"), null), "sent");
assert.equal(receiptFor(msg("a"), at(0)), "sent");
assert.equal(receiptFor(msg("a"), at(1)), "seen");

assert.equal(restoreCached([msg("a", { local: "sending" })])[0].local, "failed");
assert.equal(lastIncoming([msg("x", { isOwn: false }), msg("y")])?.id, "x");
console.log("chat message rules: all passed");
