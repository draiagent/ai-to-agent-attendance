import { PGlite } from "@electric-sql/pglite";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { api } from "./src/api.ts";
export async function dbInit(path) {
  const db = new PGlite(path);
  if (!(await db.query("select to_regclass('courses') as c")).rows[0].c) {
    await db.exec(
      `begin; create role anon;create role authenticated;create role service_role;create schema auth; create function auth.uid() returns uuid language sql stable as $$ select current_setting('app.user_id',true)::uuid $$;` +
        readFileSync(
          "supabase/migrations/202612250001_attendance.sql",
          "utf8",
        ) +
        "commit;",
    );
  }
  // 舊的本機示範資料庫也會補上後續 migration
  if (
    !(
      await db.query(
        "select 1 from information_schema.columns where table_name='attendance' and column_name='history'",
      )
    ).rows.length
  )
    await db.exec(
      "begin;" +
        readFileSync(
          "supabase/migrations/202612250002_delete_and_history.sql",
          "utf8",
        ) +
        "commit;",
    );
  return {
    db,
    rpc: async (p) =>
      (await db.query("select roll($1::jsonb) as r", [JSON.stringify(p)]))
        .rows[0].r,
  };
}
if (import.meta.main) {
  mkdirSync("private", { recursive: true });
  const { rpc } = await dbInit("./private/demo");
  const key = randomUUID(),
    password = randomUUID().slice(0, 8),
    secret = randomUUID(),
    origin = "http://127.0.0.1:4173";
  createServer(async (req, res) => {
    try {
      if (req.headers.host !== "127.0.0.1:4173") throw Error();
      let path = new URL(req.url, origin).pathname;
      if (path === "/api/config") {
        res.end('{"demo":true}');
        return;
      }
      if (path === "/api/login") {
        if (req.headers.authorization === "Bearer " + password) res.end(key);
        else {
          res.statusCode = 401;
          res.end();
        }
        return;
      }
      if (path === "/api") {
        let body = "";
        for await (const c of req) {
          body += c;
          if (body.length > 200000) throw Error();
        }
        const r = await api(
          new Request(origin + path, {
            method: "POST",
            headers: req.headers,
            body,
          }),
          secret,
          req.headers.authorization === "Bearer " + key
            ? "11111111-1111-4111-8111-111111111111"
            : null,
          rpc,
          origin,
        );
        res.writeHead(r.status, Object.fromEntries(r.headers));
        res.end(await r.text());
        return;
      }
      if (path === "/") path = "/index.html";
      if (!/^\/(index.html|assets\/[\w.-]+\.(js|css))$/.test(path))
        throw Error();
      res.setHeader(
        "Content-Type",
        path.endsWith(".js")
          ? "text/javascript"
          : path.endsWith(".css")
            ? "text/css"
            : "text/html;charset=utf-8",
      );
      res.end(readFileSync("dist" + path));
    } catch {
      res.writeHead(400);
      res.end();
    }
  }).listen(4173, "127.0.0.1", () =>
    console.log(origin, "本機模擬密碼", password),
  );
}
