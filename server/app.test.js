import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import request from "supertest";
import { createApp, verify } from "./app.js";
const token = randomBytes(32).toString("hex");
function sign(id, age = 0) {
  const data = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000) - age),
    user: JSON.stringify({ id, username: "test_user" }),
  });
  const key = createHmac("sha256", "WebAppData").update(token).digest();
  data.set(
    "hash",
    createHmac("sha256", key)
      .update(decodeURIComponent(data.toString()).replace("&", "\n"))
      .digest("hex"),
  );
  return data.toString();
}
const db = process.env.TEST_DATABASE_URL
  ? new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL })
  : new PGlite();
const sql = await readFile("migrations/001.sql", "utf8");
if (db.exec) await db.exec(sql);
else await db.query(sql);
const api = request(createApp(db, token));
after(() => (db.end ? db.end() : db.close()));
const auth = (id) => ({ Authorization: "tma " + sign(id) });
test("API rejects anonymous requests", async () => {
  await api.get("/api/me").expect(401);
});
test("profile ownership, filters and moderation", async () => {
  const p = {
    name: "Alpha",
    role: "clan",
    region: "Азия",
    rank: "Ас",
    bio: "",
    id: "2",
  };
  const save = (body) => api.put("/api/me").set(auth(1)).send(body);
  await save({ ...p, name: " " }).expect(400);
  await save(p).expect(200);
  await save({ ...p, name: "Bravo" }).expect(200);
  assert.equal(
    String((await api.get("/api/me").set(auth(1))).body.profile.id),
    "1",
  );
  const count = async (q = {}, id = 2) =>
    (
      await api
        .get("/api/search")
        .query({ role: "clan", ...q })
        .set(auth(id))
        .expect(200)
    ).body.length;
  assert.equal(await count({ q: "bra", region: "Азия", rank: "Ас" }), 1);
  for (const q of [
    { region: "Европа" },
    { rank: "Золото" },
    { role: "player" },
    { q: "Alpha" },
  ])
    assert.equal(await count(q), 0);
  const act = (action, id = 2) =>
    api
      .post("/api/" + action + "/1")
      .set(auth(id))
      .send({ reason: "Спам" });
  await act("report").expect(200);
  assert.equal(
    (await db.query("SELECT reason FROM reports")).rows[0].reason,
    "Спам",
  );
  await act("block", 1).expect(400);
  await act("block").expect(200);
  assert.equal(await count(), 0);
  await api.put("/api/me").set(auth(2)).send(p).expect(200);
  assert.equal(await count({}, 1), 0);
  await act("unblock").expect(200);
  assert.equal(await count(), 1);
});
test("signature and time", () => {
  assert.equal(verify(sign(2), token).id, "2");
  for (const raw of [
    sign(1, 3700),
    sign(1, -60),
    sign(2) + "&extra=1",
    sign(2) + "&user=x",
    "",
  ])
    assert.equal(verify(raw, token), undefined);
});
