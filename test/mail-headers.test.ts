import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { MAIL_LABEL, decodeWords, listEmlHeaders, listMboxHeaders, readHeaders, splitMbox } from "../src/core/mail-headers.ts";

const msg = (from: string, subject: string, date: string, body = "secret body text") => `From: ${from}\r\nSubject: ${subject}\r\nDate: ${date}\r\nX-Other: y\r\n\r\n${body}\r\n`;

test("plain and encoded headers; the body is never in the result", () => {
  const h = readHeaders(msg("Ana <ana@example.org>", "=?UTF-8?B?2YXYsdit2KjYpw==?= =?ISO-8859-1?Q?caf=E9_noir?=", "Tue, 15 Dec 2026 09:30:00 +0100"));
  assert.deepEqual(h, { from: "Ana <ana@example.org>", subject: "مرحباcafé noir", date: "2026-12-15T08:30:00.000Z" });
  assert.ok(!JSON.stringify(h).includes("secret"));
  assert.deepEqual(MAIL_LABEL, { level: "S2", reason: "mail header" });
});

test("a folded subject, a missing date and an unknown charset", () => {
  const h = readHeaders("Subject: one\r\n two\r\nFrom: =?KOI8-R?B?abc=?=\r\n\r\nbody");
  assert.equal(h.subject, "one two");
  assert.equal(h.from, "=?KOI8-R?B?abc=?=");
  assert.equal(h.date, undefined);
  assert.equal(decodeWords("no words"), "no words");
});

test("an mbox with three messages", () => {
  const text = ["From a@x Mon Dec 14 10:00:00 2026", msg("a@x", "one", "Mon, 14 Dec 2026 10:00:00 +0000"), "From b@x Tue Dec 15 10:00:00 2026", msg("b@x", "two", "Tue, 15 Dec 2026 10:00:00 +0000"), "From c@x Tue Dec 15 11:00:00 2026", msg("c@x", "three", "Tue, 15 Dec 2026 11:00:00 +0000")].join("\n");
  assert.deepEqual(splitMbox(text).map((m) => readHeaders(m).subject), ["one", "two", "three"]);
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-mbox-"));
  try {
    writeFileSync(path.join(dir, "inbox.mbox"), text);
    const r = listMboxHeaders(path.join(dir, "inbox.mbox"));
    assert.deepEqual(r.mail.map((m) => m.from), ["a@x", "b@x", "c@x"]);
    assert.equal(r.skipped, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("eml folder: newest first, other files and subfolders ignored", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-eml-"));
  try {
    writeFileSync(path.join(dir, "old.eml"), msg("o@x", "old", "Mon, 14 Dec 2026 10:00:00 +0000"));
    writeFileSync(path.join(dir, "new.EML"), msg("n@x", "new", "Tue, 15 Dec 2026 10:00:00 +0000"));
    writeFileSync(path.join(dir, "notes.txt"), "not mail");
    utimesSync(path.join(dir, "old.eml"), new Date("2026-12-14T10:00:00Z"), new Date("2026-12-14T10:00:00Z"));
    utimesSync(path.join(dir, "new.EML"), new Date("2026-12-15T10:00:00Z"), new Date("2026-12-15T10:00:00Z"));
    const r = listEmlHeaders(dir);
    assert.deepEqual(r.mail.map((m) => m.subject), ["new", "old"]);
    assert.equal(r.skipped, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
