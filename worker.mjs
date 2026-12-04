const origin = "https://sanlekbeizhmxqoxdrni.supabase.co";
const publishableKey = "sb_publishable_w9LjTlF6aXAPjWm8ApmdGA_IvB3rt5X";
let cachedToken;
let pendingToken;

function reply(body, status = 200, sessionCookie) {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (sessionCookie) headers["Set-Cookie"] = sessionCookie;
  return Response.json(body, { status, headers });
}

const driverCookie = "__Host-sicap-driver";
const adminCookie = "__Host-sicap-admin";
const cookie = (name, value, seconds) =>
  `${name}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Strict`;
const readCookie = (request, name) => (request.headers.get("Cookie") || "").split(";")
  .map(part => part.trim()).find(part => part.startsWith(name + "="))?.slice(name.length + 1);

async function driverSession(env, input) {
  const token = await gatewayToken(env);
  const response = await fetch(origin + "/rest/v1/rpc/sicap_driver_session", {
    method: "POST",
    headers: { apikey: publishableKey, Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  if (response.status === 401) cachedToken = undefined;
  if (!response.ok) throw new Error("Driver session unavailable");
  return response.json();
}

async function adminSession(request, input) {
  const refresh = readCookie(request, adminCookie);
  const clearCookie = cookie(adminCookie, "", 0);
  const isLogin = input.action === "login";
  const isLogout = input.action === "logout";
  const adminError = "Sessão administrativa indisponível. Entre novamente.";
  if (isLogin && (typeof input.email !== "string" || typeof input.password !== "string")) {
    return reply({ error: "Confira o e-mail e a senha." }, 400);
  }
  if (!isLogin && !isLogout && input.action !== "resume") return reply({ error: adminError }, 400);
  if (!isLogin && !refresh) return isLogout ? reply({}, 200, clearCookie) : reply({ error: adminError }, 401);
  const response = await fetch(origin + "/auth/v1/token?grant_type=" + (isLogin ? "password" : "refresh_token"), {
    method: "POST",
    headers: { apikey: publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify(isLogin ? { email: input.email, password: input.password } : { refresh_token: refresh })
  });
  if (response.status === 429 || response.status >= 500) {
    return reply({ error: "Serviço de login temporariamente indisponível." }, 503, isLogout ? clearCookie : undefined);
  }
  if (!response.ok) return isLogout ? reply({}, 200, clearCookie) : reply({
    error: isLogin ? "Confira o e-mail e a senha." : adminError
  }, 401, clearCookie);
  const data = await response.json();
  if (isLogout || data.user?.app_metadata?.sicap_role !== "admin") {
    if (data.access_token) await fetch(origin + "/auth/v1/logout?scope=local", {
      method: "POST", headers: { apikey: publishableKey, Authorization: "Bearer " + data.access_token }
    }).catch(() => {});
    return isLogout ? reply({}, 200, clearCookie) : reply({ error: "Esta conta não tem acesso administrativo ao SICAP." }, 403, clearCookie);
  }
  return reply({ token: data.access_token, expiresIn: data.expires_in }, 200,
    cookie(adminCookie, data.refresh_token, 7 * 86400));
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
    if (url.pathname !== "/api/consulta" && url.pathname !== "/api/sessao") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return reply({ error: "Método inválido." }, 405);
    if (request.headers.get("Origin") !== url.origin) return reply({ error: "Origem inválida." }, 403);
    if (Number(request.headers.get("Content-Length")) > 768) return reply({ error: "Dados de acesso inválidos." }, 400);
    if (url.pathname === "/api/consulta" && (!env.SICAP_GATEWAY_EMAIL || !env.SICAP_GATEWAY_PASSWORD)) {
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
    if (url.pathname === "/api/sessao") {
      try {
        if (input?.profile === "admin") return await adminSession(request, input);
        if (input?.profile !== "driver") return reply({ error: "Perfil inválido." }, 400);
        const existing = readCookie(request, driverCookie);
        const clearing = cookie(driverCookie, "", 0);
        if (input.action === "logout") {
          if (existing) await driverSession(env, { action: "logout", session_token: existing }).catch(() => {});
          return reply({}, 200, clearing);
        }
        if (input.action !== "resume") return reply({ error: "Operação inválida." }, 400);
        const data = existing && await driverSession(env, { action: "resume", session_token: existing });
        return data?.role === "driver" ? reply(data) : reply({ error: "Entre novamente para consultar." }, 401, clearing);
      } catch {
        return reply({ error: "Serviço de login temporariamente indisponível." }, 503,
          input?.action === "logout" && input.profile === "admin" ? cookie(adminCookie, "", 0) : undefined);
      }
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
      if (profile === "driver" && input.remember === true) {
        const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
        const data = await driverSession(env, { action: "login", session_token: secret, identifier, vehicle_plate, passcode });
        return data?.role === "driver" ? reply(data, 200, cookie(driverCookie, secret, 30 * 86400))
          : reply({ error: "Confira os dados de acesso e tente novamente." }, 401);
      }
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
