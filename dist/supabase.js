const supabase = (() => {
  const origin = "https://sanlekbeizhmxqoxdrni.supabase.co";
  const publishableKey = "sb_publishable_w9LjTlF6aXAPjWm8ApmdGA_IvB3rt5X";
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });

  async function request(path, { token, method = "GET", body, headers = {} } = {}) {
    let response;
    try {
      response = await fetch(origin + path, {
        method,
        headers: {
          apikey: publishableKey,
          ...(token && { Authorization: "Bearer " + token }),
          ...(body !== undefined && { "Content-Type": "application/json" }),
          ...headers
        },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch {
      throw new Error("Não foi possível conectar ao Supabase. Verifique sua conexão.");
    }
    const payload = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      const message = response.status === 401 ? "A sessão expirou ou o acesso está incorreto. Entre novamente."
        : payload?.code === "23505" ? "Já existe um cadastro ou agendamento com esses dados."
        : payload?.code === "23514" && path.endsWith("/deliveries") ? "Vincule o pipeiro à comunidade antes de agendar."
        : "O Supabase recusou a operação. Confira os dados ou as permissões da conta.";
      throw new Error(message);
    }
    return payload;
  }

  async function readTable(table, token) {
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      const page = await request("/rest/v1/" + table + "&limit=500&offset=" + offset, { token });
      rows.push(...page);
      if (page.length < 500) return rows;
    }
  }

  function formatDelivery(item, driver = item.driver_id, community = item.community_id) {
    const time = new Date(item.scheduled_at);
    return { driver, community, date: dateFormatter.format(time), hour: clock.format(time), windowEnd: item.window_end ? clock.format(new Date(item.window_end)) : null };
  }

  async function sicapRequest(path, body) {
    let response;
    try {
      response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
    } catch {
      throw new Error("Não foi possível conectar ao SICAP. Verifique sua conexão.");
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error(data?.error || "Consulta indisponível."), { status: response.status });
    return data;
  }

  function consultation(data) {
    return { ...data, deliveries: data.deliveries.map(item => formatDelivery(item, item.driver, item.community)) };
  }

  return {
    async consult(profile, identifier, vehiclePlate, passcode, remember) {
      const data = await sicapRequest("/api/consulta", { profile, identifier, vehicle_plate: vehiclePlate, passcode, remember });
      return consultation(data);
    },
    session: (profile, action, credentials) => sicapRequest("/api/sessao", { profile, action, ...credentials }),
    async resumeDriver() {
      return consultation(await sicapRequest("/api/sessao", { profile: "driver", action: "resume" }));
    },
    async login(email, password, role) {
      const auth = await request("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
      if (!auth?.access_token) throw new Error("Confira o e-mail e a senha.");
      if (role === "admin" && auth.user?.app_metadata?.sicap_role !== "admin") {
        void request("/auth/v1/logout?scope=local", { method: "POST", token: auth.access_token }).catch(() => {});
        throw new Error("Esta conta não tem acesso administrativo ao SICAP.");
      }
      return auth.access_token;
    },
    logout: token => request("/auth/v1/logout?scope=local", { method: "POST", token }),
    async load(token) {
      const [communities, drivers, assignments, deliveries] = await Promise.all([
        readTable("communities?select=id,name,contact_name,gcda_number,card_suffix,status,latitude,longitude&order=id", token),
        readTable("drivers?select=id,name,phone,plate,color&order=id", token),
        readTable("driver_communities?select=driver_id,community_id&order=driver_id,community_id", token),
        readTable("deliveries?select=id,driver_id,community_id,scheduled_at,window_end&order=id", token)
      ]);
      const byDriver = new Map(drivers.map(driver => [driver.id, { ...driver, communities: [] }]));
      for (const link of assignments) byDriver.get(link.driver_id)?.communities.push(link.community_id);
      const communityIds = new Set(communities.map(community => community.id));
      return {
        communities,
        drivers: Array.from(byDriver.values()),
        deliveries: deliveries.filter(item => byDriver.has(item.driver_id) && communityIds.has(item.community_id)).map(item => formatDelivery(item))
      };
    },
    write: (table, token, body) => request("/rest/v1/" + table, { method: "POST", token, body }),
    async saveCoordinates(token, id, latitude, longitude) {
      const rows = await request("/rest/v1/communities?id=eq." + encodeURIComponent(id) + "&select=id,latitude,longitude", {
        method: "PATCH", token, body: { latitude, longitude }, headers: { Prefer: "return=representation" }
      });
      if (rows?.length !== 1) throw new Error("Comunidade indisponível. Atualize a lista e tente novamente.");
      return rows[0];
    },
    async updateDriver(token, id, body) {
      const rows = await request("/rest/v1/drivers?id=eq." + encodeURIComponent(id) + "&select=id", {
        method: "PATCH", token, body, headers: { Prefer: "return=representation" }
      });
      if (rows?.length !== 1) throw new Error("Pipeiro indisponível. Atualize a lista e tente novamente.");
    }
  };
})();
