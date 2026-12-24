import { test } from "node:test";
import assert from "node:assert/strict";
import { dbInit } from "../local.js";
import { api } from "../src/api.ts";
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
  const b = {
    op: "join",
    no: "001",
    name: "甲",
    device: "a",
    token,
    lat: 23,
    lng: 120,
  };
  await t.test("T01", async () => {
    assert.equal((await call(b)).state, "出席");
    await db.exec("update sessions set started=now()-interval '11 minutes'");
    assert.equal(
      (await call({ ...b, no: "003", name: "丙", device: "b" })).state,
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
      assert.ok((await call({ ...b, ...change })).error.startsWith(msg)),
    );
  }
  await t.test("T07", async () =>
    assert.match((await call(b, null, 330000)).error, /失效/),
  );
  await t.test("T08", async () => {
    const d = { ...b, device: "f", no: "005", name: "戊" };
    await Promise.all([call(b), call(d), call(d)]);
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
  assert.match((await call(b)).error, /關閉/);
  await db.close();
});
