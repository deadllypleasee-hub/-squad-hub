import pg from "pg";
import { createApp } from "./app.js";
const { DATABASE_URL, BOT_TOKEN, PORT = 3000 } = process.env;
if (!DATABASE_URL || !BOT_TOKEN)
  throw Error("DATABASE_URL and BOT_TOKEN required");
const db = new pg.Pool({ connectionString: DATABASE_URL });
await db.query("SELECT id FROM profiles LIMIT 0");
createApp(db, BOT_TOKEN).listen(Number(PORT));
