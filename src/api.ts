import { createHmac, timingSafeEqual } from "node:crypto";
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
  const sign = (s: string) =>
    createHmac("sha256", secret).update(s).digest("base64url");
  const slot = Math.floor(clock / 30000);
  try {
    if (
      req.method !== "POST" ||
      req.headers.get("content-type") !== "application/json" ||
      !secret
    )
      return bad("請求格式錯誤");
    const b = (await req.json()) as Data;
    const { op, course, meeting } = b;
    if (op === "join") {
      const [id, n, mac] = String(b.token).split(".");
      const expected = sign(id + "." + slot);
      if (
        n !== String(slot) ||
        !mac ||
        Buffer.byteLength(mac) !== expected.length ||
        !timingSafeEqual(Buffer.from(mac), Buffer.from(expected))
      )
        return bad("動態碼已失效，請重新掃碼");
      if (!position(b)) return bad("無法定位，請洽老師補登");
      if (!b.device || typeof b.device !== "string")
        return bad("請允許瀏覽器儲存裝置記號");
      return reply(
        await rpc({
          op,
          meeting: id,
          no: String(b.no).trim(),
          name: String(b.name).trim(),
          device: sign(id + ":" + b.device),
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
    if (!["start", "close", "edit", "board", "list"].includes(op))
      return bad("未知操作");
    const data = await rpc({
      op,
      teacher,
      course,
      meeting,
      student: b.student,
      state: b.state,
      lat: b.lat,
      lng: b.lng,
    });
    if (op === "board" && data.sessions[0]?.ended === null) {
      const stem = data.sessions[0].id + "." + slot;
      const url = origin + "/#scan=" + stem + "." + sign(stem);
      const qr =
        b.slot === slot && b.active === data.sessions[0].id
          ? null
          : await QR.toString(url, { type: "svg", margin: 4 });
      return reply({
        ...data,
        url,
        qr,
        slot,
        remaining: 30000 - (clock % 30000),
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
    };
    return bad(errors[e.message] || "操作未完成，請重新整理後核對");
  }
}
