import QR from "qrcode";
type Data = Record<string, any>;
export function position(b: Data) {
  return (
    Number.isFinite(b.lat) &&
    Number.isFinite(b.lng) &&
    Math.abs(b.lat) <= 90 &&
    Math.abs(b.lng) <= 180
  );
}
const encode = (s: string) => new TextEncoder().encode(s);
async function signer(secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  return {
    sign: async (s: string) =>
      btoa(
        String.fromCharCode(
          ...new Uint8Array(await crypto.subtle.sign("HMAC", key, encode(s))),
        ),
      )
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", ""),
    verify: async (s: string, mac = "") =>
      // 末碼只收標準編碼，避免不同字串解出同一簽章
      /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(mac) &&
      crypto.subtle.verify(
        "HMAC",
        key,
        Uint8Array.from(
          atob(mac.replaceAll("-", "+").replaceAll("_", "/") + "="),
          (c) => c.charCodeAt(0),
        ),
        encode(s),
      ),
  };
}
// 動態碼與填寫憑證都必須剛好三段，多一段或少一段都視為無效
const parts = (v: unknown) => {
  const p = typeof v === "string" ? v.split(".") : [];
  return p.length === 3 && p.every(Boolean) ? p : ["", "", ""];
};
const SLOT = 30000, // QR 換碼週期
  GRACE = 5000, // 換碼後容許的網頁載入時間
  FILL = 180000; // 掃碼通過後的填寫時間
export async function api(
  req: Request,
  secret: string,
  teacher: string | null,
  rpc: (p: Data) => Promise<any>,
  origin: string,
  clock = Date.now(),
) {
  const reply = (x: unknown, status = 200) =>
    Response.json(x, { status, headers: { "Cache-Control": "no-store" } });
  const bad = (s: string) => reply({ error: s }, 400);
  const slot = Math.floor(clock / SLOT);
  try {
    if (
      req.method !== "POST" ||
      req.headers.get("content-type") !== "application/json" ||
      !secret
    )
      return bad("請求格式錯誤");
    const { sign, verify } = await signer(secret);
    const b = (await req.json()) as Data;
    const { op, course, meeting } = b;
    if (op === "scan" || op === "join") {
      if (!b.device || typeof b.device !== "string" || b.device.length > 80)
        return bad("請允許瀏覽器儲存裝置記號");
    }
    // 掃碼當下驗證動態碼，換成綁定此裝置的限時填寫憑證
    if (op === "scan") {
      const [id, n, mac] = parts(b.token);
      const fresh =
        n === String(slot) ||
        (n === String(slot - 1) && clock % SLOT < GRACE);
      if (!fresh || !(await verify(id + "." + n, mac)))
        return bad("動態碼已失效，請重新掃描投影上的最新動態碼");
      const until = clock + FILL;
      const mark = await sign(`ticket.${id}.${until}.${b.device}`);
      return reply({ ticket: `${id}.${until}.${mark}`, remaining: FILL });
    }
    if (op === "join") {
      const [id, until, mac] = parts(b.ticket);
      if (
        !(Number(until) > clock) ||
        !(await verify(`ticket.${id}.${until}.${b.device}`, mac))
      )
        return bad("填寫時間已過，請重新掃碼");
      if (!position(b)) return bad("無法定位，請洽老師補登");
      return reply(
        await rpc({
          op,
          meeting: id,
          no: String(b.no).trim(),
          name: String(b.name).trim(),
          device: await sign(id + ":" + b.device),
          lat: b.lat,
          lng: b.lng,
        }),
      );
    }
    if (!teacher) return reply({ error: "請先登入教師帳號" }, 401);
    if (op === "create") {
      if (
        !b.title?.trim() ||
        !Array.isArray(b.rows) ||
        !b.rows.length ||
        b.rows.length > 500 ||
        b.rows.some(
          (r: any) =>
            !Array.isArray(r) ||
            r.length !== 2 ||
            r.some(
              (v: any) => typeof v !== "string" || !v.trim() || v.length > 80,
            ),
        )
      )
        return bad("請檢查名冊，每門課限 1–500 人");
      const rows = b.rows.map((r: string[]) => r.map((v) => v.trim()));
      if (new Set(rows.map((r: string[]) => r[0])).size !== rows.length)
        return bad("名冊中有重複學號");
      return reply(
        await rpc({
          op,
          teacher,
          title: b.title.trim(),
          minutes: b.minutes,
          radius: b.radius,
          rows,
        }),
      );
    }
    if (op === "start" && !position(b)) return bad("請設定教室位置");
    if (!["start", "close", "edit", "board", "list", "delete"].includes(op))
      return bad("未知操作");
    const data = await rpc({
      op,
      teacher,
      course,
      meeting,
      student: b.student,
      state: b.state,
      title: b.title,
      lat: b.lat,
      lng: b.lng,
    });
    // clock 取自讀取資料庫之前，此時間前已儲存的修改必定包含在內
    if (op === "board") data.asOf = clock;
    if (op === "board" && data.sessions[0]?.ended === null) {
      const stem = data.sessions[0].id + "." + slot;
      const url = origin + "/#scan=" + stem + "." + (await sign(stem));
      const qr =
        b.slot === slot && b.active === data.sessions[0].id
          ? null
          : await QR.toString(url, { type: "svg", margin: 4 });
      return reply({
        ...data,
        url,
        qr,
        slot,
        remaining: SLOT - (clock % SLOT),
      });
    }
    return reply(data);
  } catch (e: any) {
    const errors: Record<string, string> = {
      identity: "資料不符，請重新核對",
      denied: "無權存取",
      closed: "場次已關閉",
      device: "此裝置已有紀錄，請洽老師",
      outside: "超出範圍，請洽老師",
      open: "請先結束點名，再刪除課程",
      title: "課程名稱不符，未刪除",
    };
    return bad(errors[e.message] || "操作未完成，請重新整理後核對");
  }
}
