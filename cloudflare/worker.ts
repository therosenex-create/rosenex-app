// Produced by `opennextjs-cloudflare build` (gitignored). Wrangler bundles it.
import { default as handler } from "../.open-next/worker.js";

/** Same path Vercel Cron requests. The route ships with the operations branches. */
const REMINDER_PATH = "/api/cron/reminders";
/** Must match `triggers.crons` in wrangler.jsonc and vercel.json. */
const REMINDER_CRON = "0 15 * * *";

type Env = CloudflareEnv & {
  /**
   * Optional. Set with `npx wrangler secret put CRON_SECRET`.
   * When unset, /api/cron/reminders stays open, which is how the route behaves on Vercel.
   */
  CRON_SECRET?: string;
};

async function tokenMatches(provided: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  return crypto.subtle.timingSafeEqual(providedHash, expectedHash);
}

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET` when that variable is set. */
async function cronAuthorized(request: Request, env: Env): Promise<boolean> {
  const secret = env.CRON_SECRET;
  if (!secret) return true;
  const header = request.headers.get("Authorization") ?? "";
  const prefix = "Bearer ";
  if (!header.startsWith(prefix)) return false;
  return tokenMatches(header.slice(prefix.length), secret);
}

function reminderRequest(env: Env): Request {
  const headers = new Headers();
  if (env.CRON_SECRET) headers.set("Authorization", `Bearer ${env.CRON_SECRET}`);
  return new Request(`https://app.rosenex.co${REMINDER_PATH}`, { headers });
}

/**
 * The crew web preview is a static Expo export in public/mobile.
 * Real files are served by the assets layer. Client routes such as /mobile/schedule
 * are not files, so they reach the Worker. Next's rewrite to /mobile/index.html is
 * not applied by the adapter, so serve the shell from the asset bundle.
 */
async function mobileShell(request: Request, env: Env): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  if (url.pathname !== "/mobile" && !url.pathname.startsWith("/mobile/")) return null;
  const index = new URL(request.url);
  index.pathname = "/mobile/index.html";
  index.search = "";
  const asset = await env.ASSETS.fetch(new Request(index, { method: "GET" }));
  return asset.ok ? asset : null;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === REMINDER_PATH && !(await cronAuthorized(request, env))) {
      return new Response("Unauthorized", { status: 401, headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    const shell = await mobileShell(request, env);
    if (shell) return shell;
    return handler.fetch(request, env, ctx);
  },

  async scheduled(controller, env, ctx) {
    if (controller.cron !== REMINDER_CRON) {
      console.log(JSON.stringify({ event: "cron-skip", cron: controller.cron }));
      return;
    }
    const response = await handler.fetch(reminderRequest(env), env, ctx);
    const body = await response.text();
    console.log(
      JSON.stringify({
        event: "cron",
        path: REMINDER_PATH,
        cron: controller.cron,
        status: response.status,
        ok: response.ok,
      }),
    );
    if (!response.ok) {
      throw new Error(`Reminder cron failed (${response.status}): ${body.slice(0, 300)}`);
    }
  },
} satisfies ExportedHandler<Env>;
