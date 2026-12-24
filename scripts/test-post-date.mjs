// Checks which day a post belongs to (postDate in social-content.mjs). GitHub starts scheduled runs
// late, so a scheduled run that starts after midnight Nairobi belongs to the previous evening.
import assert from "node:assert/strict";
import { postDate } from "./social-content.mjs";

const at = (iso) => new Date(iso);
// The 21 Dec 2026 run started 23:16 UTC (02:16 Nairobi, 22 Dec): it is 21 Dec's post.
assert.equal(postDate(at("2026-12-21T23:16:00Z"), "schedule"), "2026-12-21");
// On time or a little late, same evening.
assert.equal(postDate(at("2026-12-22T17:30:00Z"), "schedule"), "2026-12-22");
assert.equal(postDate(at("2026-12-22T20:59:00Z"), "schedule"), "2026-12-22");
// Up to the morning after still counts as the evening before.
assert.equal(postDate(at("2026-12-23T08:59:00Z"), "schedule"), "2026-12-22");
// Noon Nairobi and later is that day.
assert.equal(postDate(at("2026-12-23T09:00:00Z"), "schedule"), "2026-12-23");
// Manual runs keep the calendar day.
assert.equal(postDate(at("2026-12-21T23:16:00Z"), "workflow_dispatch"), "2026-12-22");
assert.equal(postDate(at("2026-12-21T23:16:00Z"), ""), "2026-12-22");
console.log("post date: ok");
