import { test } from "node:test";
import assert from "node:assert/strict";
import { dbInit } from "../local.js";
import { api } from "../src/api.ts";
import worker from "../src/worker.ts";
test("isolated postgres + worker handler", async (t) => {
  const { db, rpc } = await dbInit();
  const teacher = crypto.randomUUID(),
    other = crypto.randomUUID(),
    origin = "https://demo.invalid";
  const call = async (b, who = null, time = 300001) =>
    (
      await api(
        new Request(origin, {
          method: "POST",
          body: JSON.stringify(b),
          headers: { "Content-Type": "application/json" },
        }),
        "test",
        who,
        rpc,
        origin,
        time,
      )
    ).json();
  const course = (
    await call(
      {
        op: "create",
        title: "試用",
        minutes: 10,
        radius: 200,
        rows: [
          ["001", "甲"],
          ["002", "乙"],
          ["003", "丙"],
          ["004", "丁"],
          ["005", "戊"],
        ],
      },
      teacher,
    )
  ).id;
  const meeting = (
    await call({ op: "start", course, lat: 23, lng: 120 }, teacher)
  ).id;
  const board = () => call({ op: "board", course }, teacher);
  const token = (await board()).url.split("#scan=")[1];
  const sign = async (x, time) => {
    const s = await call({ op: "scan", token: x.token, device: x.device }, null, time);
    return s.error ? s : call({ ...x, op: "join", ticket: s.ticket }, null, time);
  };
  const b = {
    no: "001",
    name: "甲",
    device: "a",
    token,
    lat: 23,
    lng: 120,
  };
  await t.test("T01", async () => {
    assert.equal((await sign(b)).state, "出席");
    await db.exec("update sessions set started=now()-interval '11 minutes'");
    assert.equal(
      (await sign({ ...b, no: "003", name: "丙", device: "b" })).state,
      "遲到",
    );
  });
  const stamp = (await board()).records.find((x) => x.state === "出席").stamp;
  for (const [id, change, msg] of [
    ["T02", { name: "乙" }, "資料不符"],
    ["T03", { lat: 24 }, "超出範圍"],
    ["T04", { lat: null }, "無法定位"],
    ["T05", { no: "002", name: "乙" }, "此裝置"],
  ]) {
    await t.test(id, async () =>
      assert.ok((await sign({ ...b, ...change })).error.startsWith(msg)),
    );
  }
  await t.test("T07", async () =>
    assert.match((await sign(b, 335000)).error, /失效/),
  );
  await t.test("T08", async () => {
    const d = { ...b, device: "f", no: "005", name: "戊" };
    await Promise.all([sign(b), sign(d), sign(d)]);
    const records = (await board()).records;
    assert.equal(records.length, 3);
    assert.equal(
      records.find((r) => r.device === undefined && r.state === "出席").stamp,
      stamp,
    );
  });
  await t.test("T09", async () => {
    assert.ok((await call({ op: "board", course, teacher })).error);
    await db.exec("set role anon");
    await assert.rejects(
      db.query("select * from students"),
      /permission denied/,
    );
    await assert.rejects(db.query("select roll('{}')"), /permission denied/);
    await db.exec("reset role");
  });
  await t.test("T10", async () => {
    assert.ok((await call({ op: "board", course }, other)).error);
    assert.ok((await call({ op: "close", course, meeting }, other)).error);
    await db.exec("set role authenticated;set app.user_id='" + other + "'");
    for (const table of ["courses", "students", "sessions", "attendance"])
      assert.equal((await db.query("select * from " + table)).rows.length, 0);
    await db.exec("set app.user_id='" + teacher + "'");
    assert.equal((await db.query("select * from students")).rows.length, 5);
    await db.exec("reset role");
  });
  await call({ op: "close", course, meeting }, teacher);
  assert.equal(
    (await board()).records.filter((r) => r.state === "缺席").length,
    2,
  );
  assert.match((await sign(b)).error, /關閉/);
  await t.test("掃碼後可跨換碼填寫，憑證限時且綁定裝置", async () => {
    const course = (
      await call(
        { op: "create", title: "跨碼", minutes: 10, radius: 200, rows: [["001", "甲"], ["002", "乙"]] },
        teacher,
      )
    ).id;
    await call({ op: "start", course, lat: 23, lng: 120 }, teacher);
    const token = (await call({ op: "board", course }, teacher, 329000)).url.split("#scan=")[1];
    const scan = (time, x = {}) => call({ op: "scan", token, device: "p", ...x }, null, time);
    const s = await scan(329000);
    const join = (time, x = {}) =>
      call({ op: "join", ticket: s.ticket, device: "p", no: "001", name: "甲", lat: 23, lng: 120, ...x }, null, time);
    assert.ok((await scan(334999)).ticket);
    assert.match((await scan(335000)).error, /失效/);
    assert.match((await scan(329000, { token: token + "x" })).error, /失效/);
    assert.match((await join(331000, { device: "q" })).error, /重新掃碼/);
    assert.match((await join(331000, { ticket: token })).error, /重新掃碼/);
    const p = s.ticket.split(".");
    p[1] = String(+p[1] + 60000);
    assert.match((await join(331000, { ticket: p.join(".") })).error, /重新掃碼/);
    assert.match((await join(329000 + 180000)).error, /重新掃碼/);
    // D02：附加段落、空段、改末碼都不接受
    const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const twin = (v) => v.slice(0, -1) + A[A.indexOf(v.at(-1)) ^ 1];
    for (const f of [(v) => v + ".extra", (v) => v + ".", (v) => "." + v, twin, (v) => [v], () => null]) {
      assert.match((await scan(329000, { token: f(token) })).error, /失效/);
      assert.match((await join(331000, { ticket: f(s.ticket) })).error, /重新掃碼/);
    }
    assert.equal((await join(329000 + 179999)).state, "出席");
  });
  await t.test("報表資料時間取自讀取之前", async () => {
    assert.equal((await call({ op: "board", course }, teacher, 300001)).asOf, 300001);
  });
  await t.test("修改出席保留原狀態、時間與修改人", async () => {
    const u = (await board()).students.find((x) => x.no === "001").id;
    const edit = (state) => call({ op: "edit", course, meeting, student: u, state }, teacher);
    await edit("請假");
    await edit("請假");
    await edit("遲到");
    const r = (await board()).records.find((x) => x.student === u);
    assert.deepEqual(r.history.map((h) => [h.from, h.to, h.by]), [
      ["出席", "請假", teacher],
      ["請假", "遲到", teacher],
    ]);
    assert.ok(r.history.every((h) => !isNaN(Date.parse(h.at))));
    assert.equal(r.stamp, stamp);
  });
  await t.test("刪除課程只限本人、已結束且名稱相符", async () => {
    const m2 = (await call({ op: "start", course, lat: 23, lng: 120 }, teacher)).id;
    const del = (who, title = "試用") => call({ op: "delete", course, title }, who);
    assert.match((await del(teacher)).error, /先結束/);
    await call({ op: "close", course, meeting: m2 }, teacher);
    assert.match((await del(other)).error, /無權/);
    assert.match((await del(teacher, "錯")).error, /名稱不符/);
    assert.ok((await del(null)).error);
    assert.equal((await board()).students.length, 5);
    assert.deepEqual(await del(teacher), {});
    for (const [table, key] of [["courses", "id"], ["students", "course"], ["sessions", "course"], ["attendance", "course"]]) {
      assert.equal((await db.query(`select 1 from ${table} where ${key}=$1`, [course])).rows.length, 0);
      assert.ok((await db.query("select 1 from " + table)).rows.length, "其他課程不受影響");
    }
  });
  await t.test("自行註冊者不具教師角色", async (t) => {
    const env = { APP_ORIGIN: origin, SUPABASE_URL: "https://db.invalid", SUPABASE_PUBLISHABLE_KEY: "p", SUPABASE_SECRET_KEY: "s", QR_SIGNING_SECRET: "q" };
    let user;
    t.mock.method(globalThis, "fetch", async (url, init) =>
      String(url).endsWith("/user")
        ? Response.json(user)
        : Response.json(await rpc(JSON.parse(init.body).p)),
    );
    const go = async () =>
      (
        await worker.fetch(
          new Request(origin + "/api", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer x" },
            body: '{"op":"list"}',
          }),
          env,
        )
      ).status;
    user = { id: teacher, user_metadata: { role: "attendance_teacher" } };
    assert.equal(await go(), 401);
    user = { id: teacher, app_metadata: { role: "attendance_teacher" } };
    assert.equal(await go(), 200);
  });
  await db.close();
});
