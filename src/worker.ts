import { api } from "./api.ts";
type Env = {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  SUPABASE_SECRET_KEY: string;
  QR_SIGNING_SECRET: string;
  APP_ORIGIN: string;
};
export default {
  async fetch(req: Request, e: Env) {
    const url = new URL(req.url);
    if (url.origin !== e.APP_ORIGIN)
      return new Response("Invalid origin", { status: 403 });
    if (url.pathname === "/api/config")
      return Response.json({
        url: e.SUPABASE_URL,
        key: e.SUPABASE_PUBLISHABLE_KEY,
      });
    const auth = req.headers.get("authorization");
    let teacher = null;
    if (auth) {
      const r = await fetch(e.SUPABASE_URL + "/auth/v1/user", {
        headers: { Authorization: auth, apikey: e.SUPABASE_PUBLISHABLE_KEY },
      });
      if (r.ok) {
        const user = (await r.json()) as any;
        // app_metadata 只有管理者能設定，自行註冊的帳號不會有此角色
        if (user.app_metadata?.role === "attendance_teacher") teacher = user.id;
      }
    }
    return api(
      req,
      e.QR_SIGNING_SECRET,
      teacher,
      async (p) => {
        const r = await fetch(e.SUPABASE_URL + "/rest/v1/rpc/roll", {
          method: "POST",
          headers: {
            apikey: e.SUPABASE_SECRET_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ p }),
        });
        const x: any = await r.json();
        if (!r.ok) throw Error(x.message);
        return x;
      },
      e.APP_ORIGIN,
    );
  },
};
