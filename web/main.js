import "./style.css";
import Papa from "papaparse";
import { createClient } from "@supabase/supabase-js";
import demo from "../templates/demo.csv?raw";
import { version } from "../package.json";
const $ = (s) => document.getElementById(s),
  html = (s) => ($("page").innerHTML = s);
const esc = (v) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const warn = (e) => ($("error").textContent = e?.message || String(e || ""));
window.onunhandledrejection = (e) => warn(e.reason);
window.onhashchange = () => location.reload();
const scan = location.hash.slice(6),
  cfg = await (await fetch("/api/config")).json();
if(cfg.error){html('<article class="narrow"><small>STAGING / 僅供測試</small><h1>智慧點名</h1><p>測試站設定中，尚未開放簽到。請勿輸入真實學生資料。</p></article>');await new Promise(()=>{});}
const sb = cfg.demo || scan ? null : createClient(cfg.url, cfg.key);
$("mode").textContent =
  (cfg.demo ? "本機模擬" : "測試環境") + " v" + version + "　·　僅用虛構名冊";
let key = sessionStorage.teacher,
  course,
  board,
  session,
  selected,
  slot,
  active,
  deadline = 0,
  saving = false,
  running = null,
  unsaved = null,
  verified = false,
  epoch = 0,
  exporting = false,
  relock = () => {};
const LOST =
  "無法向伺服器核對最新資料，已暫停修改、匯出與結束。連線恢復後會自動重新核對。";
async function call(op, fields = {}) {
  const headers = { "Content-Type": "application/json" };
  if (!scan) {
    const token = sb
      ? (await sb.auth.getSession()).data.session?.access_token
      : key;
    if (token) headers.Authorization = "Bearer " + token;
  }
  const r = await fetch("/api", {
    method: "POST",
    headers,
    body: JSON.stringify({ op, course, ...fields }),
    signal: AbortSignal.timeout(15000),
  }).catch(() => {
    throw Error("連線中斷或逾時");
  });
  const x = await r.json().catch(() => null);
  if (r.status === 401 && cfg.demo && !scan) {
    sessionStorage.clear();
    location.reload();
  }
  if (!r.ok || !x) throw Error(x?.error || "伺服器回應異常");
  return x;
}
function click(id, f) {
  $(id).onclick = async (e) => {
    e.preventDefault();
    warn("");
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await f();
    } catch (err) {
      warn(err);
    } finally {
      btn.disabled = false;
      relock();
    }
  };
}
function position() {
  if (cfg.demo && $("mock")?.checked)
    return Promise.resolve({ lat: 23.47, lng: 120.44 });
  return new Promise((ok, fail) =>
    navigator.geolocation.getCurrentPosition(
      (x) => ok({ lat: x.coords.latitude, lng: x.coords.longitude }),
      () => fail(Error("無法定位，請洽老師補登")),
      { timeout: 10000, enableHighAccuracy: true },
    ),
  );
}
if (scan) {
  let device, ticket;
  try {
    device = localStorage.device ||= crypto.randomUUID();
    ticket = await call("scan", { device, token: scan });
  } catch (e) {
    html(
      '<article class="narrow"><small>STUDENT / 學生端</small><h1>請重新掃碼</h1><p id="why"></p></article>',
    );
    $("why").textContent = device
      ? e.message
      : "請允許瀏覽器儲存資料後重新掃碼";
    await new Promise(() => {});
  }
  const until = Date.now() + ticket.remaining;
  html(
    `<article class="narrow"><small>STUDENT / 學生端</small><h1>課堂簽到</h1><p id="left" role="status"></p><p>請本人在教室內簽到，不得代簽或轉傳動態碼。遲到以按下簽到的時間計算。系統會記錄學號、姓名、簽到時間、裝置記號與定位判斷結果，不保存您的原始座標。無法掃碼或不同意定位者，請洽老師人工點名。老師會隨機抽點確認。</p>${cfg.demo ? '<label><input style="display:inline;width:auto" type="checkbox" id="mock" checked> 使用示範教室座標</label><br>' : ""}學號<input id="no" autocomplete="off">姓名<input id="name" autocomplete="off"><button class="primary" id="join">允許定位並簽到</button></article>`,
  );
  const tick = () => {
    if (!$("left")) return clearInterval(timer);
    const n = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    $("left").textContent = n
      ? `掃碼成功，請在 ${Math.floor(n / 60)} 分 ${n % 60} 秒內完成簽到`
      : "填寫時間已過，請重新掃碼";
  };
  const timer = setInterval(tick, 500);
  tick();
  click("join", async () => {
    const x = await call("join", {
      no: $("no").value,
      name: $("name").value,
      device,
      ticket: ticket.ticket,
      ...(await position()),
    });
    html(
      '<article class="narrow"><small>簽到結果</small><h1>' +
        esc(x.state) +
        "</h1>可以關閉此頁。</article>",
    );
  });
} else if (sb ? !(await sb.auth.getSession()).data.session : !key) {
  html(
    `<article class="narrow"><small>TEACHER / 教師端</small><h1>智慧點名</h1>${sb ? '電子郵件<input id="email">' : "<p>請輸入啟動終端機顯示的本機模擬密碼。</p>"}密碼<input type="password" id="pass"><button id="login" class="primary">登入教師後台</button></article>`,
  );
  click("login", async () => {
    if (sb) {
      const { error } = await sb.auth.signInWithPassword({
        email: $("email").value,
        password: $("pass").value,
      });
      if (error) throw error;
    } else {
      const r = await fetch("/api/login", {
        headers: { Authorization: "Bearer " + $("pass").value },
      });
      if (!r.ok) throw Error("密碼不符");
      sessionStorage.teacher = await r.text();
    }
    location.reload();
  });
} else {
  const list = await call("list");
  const bindLogout = () =>
    click("out", async () => {
      if (sb) await sb.auth.signOut();
        sessionStorage.clear();
        location.href = "/";
      });
  if (!list.length || location.search === "?new") {
    html(
      `<article class="narrow"><div class="row"><small>COURSE / 課程設定</small><div class="row">${list.length ? '<a href="/">返回課程</a>' : ""}<button id="out">登出</button></div></div><h1>建立課程</h1>課程名稱<input id="title" value="智慧點名示範課"><div class="row"><label>遲到門檻（分鐘）<input id="mins" type="number" value="10"></label><label>定位半徑（公尺）<input id="radius" type="number" value="200"></label></div>模擬名冊 CSV<input type="file" id="file" accept=".csv"><textarea id="rows"></textarea><button id="create" class="primary">建立並匯入名冊</button></article>`,
    );
    bindLogout();
    $("rows").value = demo;
    $("file").onchange = async (e) =>
      ($("rows").value = await e.target.files[0].text());
    click("create", async () => {
      const parsed = Papa.parse($("rows").value, { skipEmptyLines: true });
      if (
        parsed.errors.length ||
        parsed.data.shift().join(",") !== "student_no,name"
      )
        throw Error("欄位須為 student_no,name");
      const c = await call("create", {
        rows: parsed.data,
        title: $("title").value,
        minutes: +$("mins").value,
        radius: +$("radius").value,
      });
      location.href = "/?" + c.id;
    });
  } else {
    const c = list.find((x) => x.id === location.search.slice(1)) || list[0];
    course = c.id;
    html(
      `<div class="row"><div><small>CLASSROOM / 教師後台</small><h1>${esc(c.title)}</h1></div><div class="row"><select id="courses">${list.map((x) => '<option value="' + x.id + '">' + esc(x.title) + "</option>").join("")}</select><a href="/?new">＋ 新課程</a><button id="out">登出</button></div></div><div class="columns"><article id="project"><div class="row"><b id="modeLabel">點名設定</b><span id="clock"></span></div><div id="qr"></div><p>遲到門檻 ${c.minutes} 分鐘　 ·　半徑 ${c.radius} 公尺</p><div id="setup" hidden><p>以目前位置作為教室中心。測試時可手動指定座標。</p>${cfg.demo ? '<label><input style="display:inline;width:auto" type="checkbox" id="mock" checked> 使用示範教室座標</label>' : ""}<div class="row"><label>緯度<input id="lat"></label><label>經度<input id="lng"></label></div><button class="primary" id="start">開啟點名</button></div><div id="live" hidden><div class="row"><button id="full">放大投影</button>${cfg.demo ? '<a id="link" target="_blank" rel="noopener">簽到頁（本機測試）</a>' : ""}<button id="end">結束點名</button></div><p>無法掃碼或定位的學生，請老師確認本人在場後，於出席名單改為「出席」。</p></div></article><article><div class="row"><b>出席名單</b><select id="meet"></select></div><p id="limits">本系統可降低代簽，但無法完全防止。有效期內轉傳截圖、更換瀏覽器或偽造定位，仍可能代簽成功。建議每堂隨機抽點 3～5 人，出缺席由老師最後確認。</p><div id="stats" class="stats"></div><div id="roster"></div><div class="row"><button id="csv">場次 CSV</button><button id="term">學期 CSV</button><button id="remove">刪除課程</button></div><p id="stale" role="alert"></p><p id="sync"></p></article></div><article id="termPanel"><b>學期統計</b><p id="termNote"></p><div id="termTable"></div></article>`,
    );
    $("courses").value = course;
    $("courses").onchange = (e) => (location.href = "/?" + e.target.value);
    bindLogout();
    click("start", async () => {
      await mutate(
        "start",
        $("lat").value && $("lng").value
          ? { lat: +$("lat").value, lng: +$("lng").value }
          : await position(),
      );
      selected = null;
      await refresh(true);
    });
    click("end", async () => {
      if (confirm("結束點名並將未到者列為缺席？")) {
        await mutate("close", { meeting: active });
      }
    });
    click("remove", async () => {
      const typed = prompt(
        "將永久刪除此課程的名冊、場次、出席與修改紀錄，無法復原。\n請先匯出 CSV，再輸入完整課程名稱確認：\n" +
          c.title,
      );
      if (typed === null) return;
      try {
        await call("delete", { title: typed.trim() });
      } catch (err) {
        verified = false;
        await refresh(true);
        throw err;
      }
      location.href = "/";
    });
    click("full", () =>
      document.fullscreenElement
        ? document.exitFullscreen()
        : $("project").requestFullscreen(),
    );
    // 按 Esc 離開全螢幕也會同步按鈕文字
    document.onfullscreenchange = () =>
      ($("full").textContent = document.fullscreenElement
        ? "縮小投影"
        : "放大投影");
    $("meet").onchange = (e) => {
      selected = e.target.value;
      render();
    };
    const time = (x) =>
      x
        ? new Date(x).toLocaleString("zh-TW", {
            timeZone: "Asia/Taipei",
            hour12: false,
          })
        : "—";
    const state = (u, s) =>
      board.records.find((r) => r.student === u.id && r.meeting === s?.id) || {
        state: "未到",
      };
    const log = (r) =>
      (r.history || [])
        .map((h) => `${time(h.at)} ${h.from}→${h.to}`)
        .join("；");
    const statuses = ["出席", "遲到", "請假", "缺席"];
    // 只計已結束場次；遲到算出席，請假不計入分母
    function termRows() {
      const closed = board.sessions.filter((s) => s.ended);
      return board.students.map((u) => {
        const n = statuses.map(
          (v) => closed.filter((s) => state(u, s).state === v).length,
        );
        const den = closed.length - n[2];
        return [
          u.no,
          u.name,
          ...n,
          den ? (((n[0] + n[1]) * 100) / den).toFixed(2) + "%" : "無可計算場次",
        ];
      });
    }
    function renderTerm() {
      const closed = board.sessions.filter((s) => s.ended).length;
      $("termNote").textContent = closed
        ? `已結束 ${closed} 場。遲到算出席，請假不計入分母，進行中的場次不列入。`
        : "尚無已結束的場次。按「結束點名」後，才會列入學期統計。";
      const row = (r, tag) =>
        "<tr>" + r.map((x) => `<${tag}>${esc(x)}</${tag}>`).join("") + "</tr>";
      $("termTable").innerHTML = closed
        ? "<table><thead>" +
          row(["學號", "姓名", ...statuses, "出席率"], "th") +
          "</thead><tbody>" +
          termRows()
            .map((r) => row(r, "td"))
            .join("") +
          "</tbody></table>"
        : "";
    }
    // 修改結果未知時，不顯示任何可能錯誤的狀態與統計
    const doubtful = () => unsaved?.unknown && !verified;
    function render() {
      renderTerm();
      if (doubtful()) {
        $("termNote").textContent = "尚未核對最新資料，暫不顯示統計。";
        $("termTable").innerHTML = "";
      }
      session =
        board.sessions.find((s) => s.id === selected) || board.sessions[0];
      const counts = board.students.map((u) => state(u, session).state);
      const count = (v) => counts.filter((y) => y === v).length;
      $("stats").innerHTML = Object.entries({
        應到: counts.length,
        已到: count("出席") + count("遲到"),
        遲到: count("遲到"),
        請假: count("請假"),
        [session?.ended ? "缺席" : "未到"]: count("未到") + count("缺席"),
      })
        .map(
          ([k, v]) => "<div>" + k + "<b>" + (doubtful() ? "—" : v) + "</b></div>",
        )
        .join("");
      $("roster").innerHTML = board.students
        .map((u) => {
          const mark =
            unsaved?.student === u.id && unsaved.meeting === session?.id;
          const r =
            mark && doubtful() ? { state: "待核對" } : state(u, session);
          return `<div class="student row"><span>${esc(u.no)}　${esc(u.name)}<small>${r.manual ? "人工調整 " : ""}${time(r.stamp)}${r.history?.length ? "<br>修改：" + esc(log(r)) : ""}</small>${mark ? '<small class="unsaved">上次修改未完成，請核對</small>' : ""}</span>${session ? '<select data-id="' + u.id + '">' + [...new Set([r.state, ...statuses])].map((x) => "<option" + (statuses.includes(x) ? "" : " disabled selected") + ">" + x + "</option>").join("") + "</select>" : "待開場"}</div>`;
        })
        .join("");
      lock();
    }
    // 所有寫入都先作廢目前資料，不論成敗都重新核對後才解除鎖定
    async function mutate(op, fields) {
      epoch++;
      verified = false;
      saving = true;
      lock();
      $("sync").textContent = "儲存中…";
      try {
        return await call(op, fields);
      } finally {
        epoch++;
        saving = false;
        await refresh(true);
      }
    }
    $("roster").onchange = async (e) => {
      if (saving || exporting || !verified) return render();
      const edit = { student: e.target.dataset.id, meeting: session.id };
      unsaved = null;
      warn("");
      try {
        await mutate("edit", { ...edit, state: e.target.value });
        if (!verified) unsaved = { ...edit, unknown: true };
      } catch (err) {
        unsaved = { ...edit, unknown: !verified };
        if (verified)
          warn("修改未完成，請依名單目前狀態核對後再試：" + err.message);
      }
      render();
    };
    // 只有已向伺服器核對的資料，才能修改、匯出、結束或刪除
    function lock() {
      const off = saving || exporting || !verified;
      for (const el of $("roster").querySelectorAll("select"))
        el.disabled = off;
      for (const id of ["meet", "start", "end", "remove"])
        $(id).disabled = off;
      $("csv").disabled = off || !session;
      $("term").disabled = off || !board?.sessions.some((s) => s.ended);
    }
    relock = lock;
    async function refresh(force) {
      while (running) {
        if (!force) return verified;
        await running;
      }
      if (saving) return false;
      running = sync(force);
      try {
        return await running;
      } finally {
        running = null;
      }
    }
    async function sync(force) {
      const at = epoch;
      try {
        const b = await call("board", { slot, active });
        // 查詢期間若有寫入，這份回應可能是舊資料，不採用
        if (at !== epoch) return false;
        const changed =
          !verified ||
          JSON.stringify(b.records) !== JSON.stringify(board?.records) ||
          JSON.stringify(b.sessions) !== JSON.stringify(board?.sessions);
        board = b;
        verified = true;
        active = b.url ? b.sessions[0].id : null;
        slot = b.slot;
        deadline = Date.now() + (b.remaining || 0);
        $("live").hidden = !active;
        $("setup").hidden = !!active;
        $("modeLabel").textContent = active ? "掃碼簽到" : "點名設定";
        if (b.qr || !active) $("qr").innerHTML = b.qr || "";
        if (active && $("link")) $("link").href = b.url;
        if (changed || force) {
          $("meet").innerHTML = b.sessions
            .map(
              (s) =>
                '<option value="' +
                s.id +
                '">' +
                (s.ended ? "已結束 " : "進行中 ") +
                time(s.started) +
                "</option>",
            )
            .join("");
          if (selected) $("meet").value = selected;
          render();
        }
        checkStale();
        if ($("error").textContent.startsWith(LOST))
          warn(
            unsaved?.unknown
              ? "已重新核對，請確認標示學生的狀態是否正確。"
              : "",
          );
        if (unsaved) unsaved.unknown = false;
        $("sync").textContent = "最後同步 " + time(Date.now());
        return true;
      } catch (e) {
        if (at !== epoch) return false;
        verified = false;
        if (board) render();
        else lock();
        warn(LOST + "（" + e.message + "）");
        $("sync").textContent = "尚未核對最新資料，畫面內容可能過期";
        return false;
      }
    }
    // 匯出期間鎖定所有寫入與匯出；讀取失敗不產生檔案
    async function exportCsv(kind, label, header, rowsOf) {
      if (exporting || saving || !verified) throw Error(LOST);
      exporting = true;
      lock();
      $("sync").textContent = "匯出前核對中…";
      try {
        if (!(await refresh(true))) throw Error(LOST);
        const rows = rowsOf();
        if (!rows) throw Error("找不到此場次，請重新選擇");
        const asOf = time(board.asOf);
        save(label + "_" + asOf.replace(/[/:]/g, "").replace(/\s+/g, "_"), [
          [...header, "資料截至"],
          ...rows.map((r) => [...r, asOf]),
        ]);
        exported[kind] = { label, asOf, mark: digest(rows) };
        remember();
        checkStale();
      } finally {
        exporting = false;
        lock();
      }
    }
    // 只記內容摘要，不把名冊存進瀏覽器
    function digest(rows) {
      let h = 0x811c9dc5;
      for (const ch of JSON.stringify(rows))
        h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
      return h;
    }
    const exportKey = "exported:" + course;
    const exported = JSON.parse(sessionStorage[exportKey] || "{}");
    const remember = () =>
      (sessionStorage[exportKey] = JSON.stringify(exported));
    function checkStale() {
      const old = Object.entries(exported).filter(([kind, x]) => {
        const rows = kind === "term" ? termRows() : csvRows(kind);
        return !rows || digest(rows) !== x.mark;
      });
      $("stale").textContent = old.length
        ? "資料已變動，您下載的報表已過期，請重新匯出：" +
          old.map(([, x]) => `${x.label}（資料截至 ${x.asOf}）`).join("、")
        : "";
    }
    function csvRows(id) {
      const meeting = board.sessions.find((s) => s.id === id);
      return (
        meeting &&
        board.students.map((u) => {
          const r = state(u, meeting);
          return [
            u.no,
            u.name,
            r.state,
            time(r.stamp),
            r.manual ? "是" : "否",
            log(r),
          ];
        })
      );
    }
    setInterval(() => {
      $("clock").textContent = active
        ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) + " 秒"
        : "";
    }, 300);
    await refresh();
    if (sb)
      sb.channel("teacher")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "attendance",
            filter: "course=eq." + course,
          },
          () => refresh(),
        )
        .subscribe();
    setInterval(refresh, 2000);
    function save(name, data) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob(["\uFEFF", Papa.unparse(data, { escapeFormulae: true })], {
          type: "text/csv;charset=utf-8",
        }),
      );
      a.download = name + ".csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    click("csv", () => {
      const id = session.id;
      return exportCsv(
        id,
        "單次點名",
        ["學號", "姓名", "狀態", "首次簽到時間", "人工調整", "修改紀錄"],
        () => csvRows(id),
      );
    });
    click("term", async () => {
      if (confirm("僅計已結束場次，遲到算出席，請假不計入分母。確認匯出？"))
        await exportCsv(
          "term",
          "學期統計",
          ["學號", "姓名", ...statuses, "出席率"],
          termRows,
        );
    });
  }
}
