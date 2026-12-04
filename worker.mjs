const origin = "https://sanlekbeizhmxqoxdrni.supabase.co";
const publishableKey = "sb_publishable_w9LjTlF6aXAPjWm8ApmdGA_IvB3rt5X";
let cachedToken;
let pendingToken;

function reply(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

async function gatewayToken(env) {
  if (cachedToken?.expires > Date.now()) return cachedToken.value;
  pendingToken ??= (async () => {
    const response = await fetch(origin + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email: env.SICAP_GATEWAY_EMAIL, password: env.SICAP_GATEWAY_PASSWORD })
    });
    if (!response.ok) throw new Error("Gateway authentication failed");
    const user = await response.json();
    if (!user.access_token || user.user?.app_metadata?.sicap_role !== "consultation_gateway") {
      throw new Error("Invalid gateway role");
    }
    cachedToken = { value: user.access_token, expires: Date.now() + Math.max(0, user.expires_in - 60) * 1000 };
    return cachedToken.value;
  })().finally(() => { pendingToken = undefined; });
  return pendingToken;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/consulta") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return reply({ error: "Método inválido." }, 405);
    if (request.headers.get("Origin") !== url.origin) return reply({ error: "Origem inválida." }, 403);
    if (Number(request.headers.get("Content-Length")) > 768) return reply({ error: "Dados de acesso inválidos." }, 400);
    if (!env.SICAP_GATEWAY_EMAIL || !env.SICAP_GATEWAY_PASSWORD) {
      return reply({ error: "Consulta temporariamente indisponível." }, 503);
    }
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (!(await env.CONSULTATION_NETWORK.limit({ key: ip })).success) {
      return reply({ error: "Muitas tentativas. Aguarde um minuto e tente novamente." }, 429);
    }
    let input;
    try {
      const text = await request.text();
      if (text.length > 768) return reply({ error: "Dados de acesso inválidos." }, 400);
      input = JSON.parse(text);
    } catch {
      return reply({ error: "Dados de acesso inválidos." }, 400);
    }
    const { profile, identifier, vehicle_plate, passcode } = input || {};
    const valid = typeof identifier === "string" && typeof passcode === "string" && (
      (profile === "pointer" && /^[0-9]{6}$/.test(identifier) && /^[0-9]{6}$/.test(passcode)) ||
      (profile === "driver" && /^[1-9][0-9]{9,10}$/.test(identifier) && typeof vehicle_plate === "string" &&
        /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(vehicle_plate) && passcode.trim().length >= 1 && passcode.length <= 100)
    );
    if (!valid) return reply({ error: "Confira os dados de acesso e tente novamente." }, 401);
    if (!(await env.CONSULTATION_ACCOUNT.limit({ key: profile + ":" + identifier })).success) {
      return reply({ error: "Muitas tentativas. Aguarde um minuto e tente novamente." }, 429);
    }
    try {
      const token = await gatewayToken(env);
      const response = await fetch(origin + "/rest/v1/rpc/read_sicap_by_registration", {
        method: "POST",
        headers: { apikey: publishableKey, Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ profile, identifier, vehicle_plate: profile === "driver" ? vehicle_plate : null, passcode })
      });
      if (response.status === 401) cachedToken = undefined;
      if (!response.ok) return reply({ error: "Consulta temporariamente indisponível." }, 503);
      const data = await response.json();
      return data?.role === profile ? reply(data) : reply({ error: "Confira os dados de acesso e tente novamente." }, 401);
    } catch {
      return reply({ error: "Consulta temporariamente indisponível." }, 503);
    }
  }
};
