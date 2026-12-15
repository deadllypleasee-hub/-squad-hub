import express from "express";
import { rateLimit } from "express-rate-limit";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import options from "../src/options.json" with { type: "json" };

export function verify(raw, token) {
  if (!raw || !token) return;
  const data = new URLSearchParams(raw);
  const hash = data.get("hash");
  if (
    !/^[a-f0-9]{64}$/.test(hash || "") ||
    new Set(data.keys()).size !== data.size
  )
    return;
  data.delete("hash");
  data.sort();
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const expected = createHmac("sha256", secret)
    .update([...data].map(([k, v]) => k + "=" + v).join("\n"))
    .digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, "hex"))) return;
  const age = Date.now() / 1000 - Number(data.get("auth_date"));
  if (!(age >= -30 && age <= 3600)) return;
  try {
    const u = JSON.parse(data.get("user"));
    if (Number.isSafeInteger(u.id) && u.id > 0)
      return {
        id: String(u.id),
        username: /^[a-zA-Z0-9_]{1,32}$/.test(u.username || "")
          ? u.username
          : null,
      };
  } catch {
    return;
  }
}
const profile = z.object({
  name: z.string().trim().min(2).max(32),
  role: z.enum(["player", "clan", "organizer"]),
  region: z.enum(options.regions),
  rank: z.enum(options.ranks),
  bio: z.string().trim().max(400),
});
const filters = profile
  .pick({ region: true, rank: true })
  .partial()
  .extend({
    role: z.enum(["player", "clan"]),
    q: z.string().max(32).default(""),
    page: z.coerce.number().int().min(0).max(100000).default(0),
  });
export function createApp(db, token) {
  const app = express();
  app.disable("x-powered-by");
  app.get("/health", async (req, res) => {
    await db.query("SELECT 1");
    res.send("ok");
  });
  app.use(
    "/api",
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      req.user = verify(
        req.get("Authorization")?.match(/^tma (.+)$/)?.[1],
        token,
      );
      if (!req.user) return res.sendStatus(401);
      next();
    },
    rateLimit({
      windowMs: 60000,
      limit: 90,
      keyGenerator: (req) => req.user.id,
    }),
    express.json({ limit: "8kb" }),
  );
  app.get("/api/me", async ({ user }, res) => {
    const { rows } = await db.query("SELECT * FROM profiles WHERE id=$1", [
      user.id,
    ]);
    const blocks = await db.query(
      "SELECT id,name FROM profiles JOIN blocks ON target=id WHERE actor=$1",
      [user.id],
    );
    res.json({ ...user, profile: rows[0], blocks: blocks.rows });
  });
  app.put("/api/me", async ({ user, body }, res) => {
    const p = profile.parse(body);
    await db.query(
      `INSERT INTO profiles(id,username,name,role,region,rank,bio) VALUES($1,$2,$3,$4,$5,$6,$7)
 ON CONFLICT(id) DO UPDATE SET username=$2,name=$3,role=$4,region=$5,rank=$6,bio=$7,updated_at=now()`,
      [user.id, user.username, p.name, p.role, p.region, p.rank, p.bio],
    );
    res.json(true);
  });
  app.get("/api/search", async ({ query, user }, res) => {
    const f = filters.parse(query);
    const { rows } = await db.query(
      `SELECT id,username,name,role,region,rank,bio FROM profiles
 WHERE id<>$1 AND role=$2 AND ($3::text IS NULL OR region=$3) AND ($4::text IS NULL OR rank=$4)
 AND strpos(lower(name),lower($5))>0 AND NOT EXISTS(SELECT FROM blocks WHERE (actor=$1 AND target=id) OR (actor=id AND target=$1))
 ORDER BY updated_at DESC,id LIMIT 21 OFFSET $6`,
      [
        user.id,
        f.role,
        f.region ?? null,
        f.rank ?? null,
        f.q.trim(),
        20 * f.page,
      ],
    );
    res.json(rows);
  });
  app.post(
    "/api/:action/:id",
    async ({ params: { action, id }, user, body }, res) => {
      if (!/^[1-9]\d{0,15}$/.test(id) || id === user.id)
        return res.sendStatus(400);
      const args = [user.id, id];
      if (action === "report")
        await db.query(
          "INSERT INTO reports(actor,target,reason) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          [...args, z.string().trim().min(3).max(400).parse(body?.reason)],
        );
      else if (action === "block")
        await db.query(
          "INSERT INTO blocks VALUES($1,$2) ON CONFLICT DO NOTHING",
          args,
        );
      else if (action === "unblock")
        await db.query("DELETE FROM blocks WHERE actor=$1 AND target=$2", args);
      else return res.sendStatus(404);
      res.json(true);
    },
  );
  app.use(express.static("dist"));
  app.use((err, req, res, next) =>
    res.sendStatus(
      err instanceof z.ZodError || err.status === 400
        ? 400
        : err.code === "23503"
          ? 404
          : 500,
    ),
  );
  return app;
}
