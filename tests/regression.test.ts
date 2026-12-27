import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import { after, before, describe, it } from "node:test";
import { detectDeterministicIssues } from "../src/services/conflicts.ts";
import type { ProjectCategory } from "../src/types.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "br-reg-"));
process.env.DB_PATH = path.join(dir, "reg.db");

const conflictsFor = (cat: ProjectCategory, text: string) =>
  detectDeterministicIssues(cat, [{ sourceId: "request", sourceLabel: "Client request", text }], [], {})
    .filter((i) => i.type === "contradiction");

describe("contradictions", () => {
  const bad: Array<[ProjectCategory, string]> = [
    ["website", "I don't want online payment. Customers should pay online by UPI."],
    ["mobile_app", "Only Android. We also need it on iPhone."],
    ["mobile_app", "No login needed. Users must sign in to see their order history."],
    ["ecommerce", "No cash on delivery. Please allow cash on delivery for local orders."],
  ];
  const fine: Array<[ProjectCategory, string]> = [
    ["website", "I don't want online payment, just store pickup."],
    ["mobile_app", "Only Android. We don't need iPhone."],
    ["mobile_app", "No login needed. Users don't have to sign in."],
    ["ecommerce", "No cash on delivery, only UPI and cards."],
    ["ecommerce", "We don't want cash on delivery."],
  ];
  for (const [c, t] of bad) it(`flags: ${t}`, () => assert.ok(conflictsFor(c, t).length > 0));
  for (const [c, t] of fine) it(`allows: ${t}`, () => assert.equal(conflictsFor(c, t).length, 0));
});

describe("server over HTTP", () => {
  let server: http.Server;
  let base = "";
  let db: typeof import("../server/db/database.ts");
  const key = (c: string) => ({ "Content-Type": "application/json", "X-Workspace-Key": c.repeat(32) });
  const start = async () => {
    const { createApp } = await import("../server.ts");
    const app = await createApp({ attachVite: false });
    await new Promise<void>((r) => { server = app.listen(0, "127.0.0.1", () => r()); });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  };
  const stop = () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); });
  before(async () => { db = await import("../server/db/database.ts"); await start(); });
  after(async () => { await stop(); db.closeDb(); fs.rmSync(dir, { recursive: true, force: true }); });

  it("answers malformed JSON with a JSON 400", async () => {
    const r = await fetch(`${base}/api/gemini/extract`, { method: "POST", headers: key("a"), body: "{bad" });
    assert.equal(r.status, 400);
    assert.equal(((await r.json()) as { code: string }).code, "BAD_JSON");
  });

  it("blocks other owners and keeps data across a restart", async () => {
    const made = await fetch(`${base}/api/projects`, {
      method: "POST", headers: key("a"),
      body: JSON.stringify({ id: "shared-id-123", name: "Mine", category: "website", state: { originalText: "x" } }),
    });
    assert.equal(made.status, 201);
    for (const method of ["GET", "PATCH", "DELETE"]) {
      const r = await fetch(`${base}/api/projects/shared-id-123`, {
        method, headers: key("b"), body: method === "PATCH" ? JSON.stringify({ name: "stolen" }) : undefined,
      });
      assert.equal(r.status, 404, method);
    }
    await stop(); db.closeDb(); await start();
    const again = await fetch(`${base}/api/projects/shared-id-123`, { headers: key("a") });
    assert.equal(((await again.json()) as { project: { name: string } }).project.name, "Mine");
  });

  it("keeps history beyond 100 events", async () => {
    const historyEvents = Array.from({ length: 130 }, (_, i) => ({ eventType: "requirement_edited", newValue: `v${i}` }));
    await fetch(`${base}/api/projects`, {
      method: "POST", headers: key("c"),
      body: JSON.stringify({ id: "long-history-1", name: "Long", category: "website", state: {}, historyEvents }),
    });
    const r = await fetch(`${base}/api/projects/long-history-1/history`, { headers: key("c") });
    assert.equal(((await r.json()) as { history: unknown[] }).history.length, 130);
  });

  it("creates one project when the same save is sent twice", async () => {
    const send = () => fetch(`${base}/api/projects`, {
      method: "POST", headers: key("d"),
      body: JSON.stringify({ id: "duplicate-id-1", name: "Once", category: "website", state: {} }),
    });
    const codes = (await Promise.all([send(), send()])).map((r) => r.status).sort();
    assert.deepEqual(codes, [201, 409]);
  });
});
