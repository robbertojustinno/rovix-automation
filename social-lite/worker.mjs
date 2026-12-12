export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname !== "/api/health") {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== "GET") {
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }

    const checks = await Promise.allSettled([
      env.DB.prepare("SELECT 1 AS ready FROM sqlite_master WHERE name = 'lite_posts' AND type = 'table'").first("ready"),
      env.MEDIA.head(".social-lite-health"),
    ]);
    const [database, storage] = checks;
    const ready = database.status === "fulfilled" && database.value === 1 && storage.status === "fulfilled";

    return Response.json({ status: ready ? "ok" : "unavailable" }, {
      status: ready ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    });
  },
};
