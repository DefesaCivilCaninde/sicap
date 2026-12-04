const $ = selector => document.querySelector(selector);
const digits = value => value.replace(/\D/g, "");
const plate = value => value.toUpperCase().replace(/[\s-]/g, "");
const normalize = value => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const demoPassword = "Demonstracao123";
const demoCpfPrefix = "012345";
const firstName = name => name.trim().split(/\s+/, 1)[0];
const namePassword = value => value.trim().normalize("NFC").toLocaleLowerCase("pt-BR");
const storageKey = "defesa-civil-demo-v1";
const rememberedKey = "sicap-remembered-role";
const demo = location.protocol === "file:";
const dateFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" });
const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });
const dateLabel = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
const populationLabel = new Intl.NumberFormat("pt-BR");
const login = $("#login-form");
const assignment = $("#assignment-form");
const schedule = $("#delivery-form");
const communityForm = $("#community-form");
const communityLocationForm = $("#community-location-form");
const driverForm = $("#driver-form");
const search = $("#busca");
const dateFilter = $("#data");
const assignmentSearch = $("#assignment-search");
const routeSearch = $("#route-search");
const adminTabs = Array.from($("#admin-tabs").querySelectorAll('[role="tab"]'));
let session;
let db;

function demoData() {
  const tomorrow = new Date(dateFormatter.format(new Date()) + "T12:00:00Z");
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  return {
    communities: [{ id: 1, name: "Lagoa Nova", contact_name: "Ana Pereira", gcda_number: "00042", card: "001234", cpfPrefix: demoCpfPrefix, latitude: -4.36, longitude: -39.31 }],
    drivers: [{ id: 1, name: "João da Silva", phone: "85000000101", plate: "XXX0X01", color: "Branco", communities: [1] }],
    deliveries: [{ community: 1, driver: 1, date: tomorrow.toISOString().slice(0, 10), hour: "08:00" }]
  };
}

if (demo) {
  try {
    db = JSON.parse(localStorage.getItem(storageKey)) || demoData();
  } catch {
    db = demoData();
  }
  const originalDemo = db.communities.find(item =>
    item.id === 1 && item.card === "001234" && item.name === "Lagoa Nova" && item.password === demoPassword
  );
  if (originalDemo && !originalDemo.cpfPrefix) originalDemo.cpfPrefix = demoCpfPrefix;
  for (const account of [...db.communities, ...db.drivers]) delete account.password;
}

const fields = {
  pointer: [["card", "Últimos 6 dígitos do cartão G-Pipa", "text", "numeric", 6]],
  driver: [["phone", "Telefone com DDD", "tel", "tel", 20], ["plate", "Placa do caminhão-pipa", "text", "text", 8]],
  admin: [["username", demo ? "Usuário" : "E-mail", demo ? "text" : "email", demo ? "text" : "email", 254]]
};
function renderCredentials() {
  const selectedFields = fields[login.elements.role.value];
  const controls = selectedFields.map(([name, title, type, inputMode, maxLength]) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    Object.assign(input, { name, type, inputMode, maxLength, required: true, autocomplete: name === "phone" ? "tel" : "username" });
    label.append(title, input);
    return label;
  });
  $("#credentials").replaceChildren(...controls);
  $("#login-error").textContent = "";
}

function selectProfile(role) {
  const administrative = role === "admin";
  login.elements.role.value = role;
  const password = login.elements.password;
  password.value = "";
  login.elements.remember.checked = false;
  $("#remember-option").hidden = demo || role === "pointer";
  password.inputMode = role === "pointer" ? "numeric" : "text";
  if (role === "pointer") {
    password.setAttribute("pattern", "[0-9]{6}");
    password.setAttribute("maxlength", "6");
  } else {
    password.removeAttribute("pattern");
    password.removeAttribute("maxlength");
  }
  $("#login").classList.toggle("admin-login", administrative);
  $("#login").setAttribute("aria-labelledby", administrative ? "admin-title" : "login-title");
  $("#consult-intro").hidden = administrative;
  $("#admin-intro").hidden = !administrative;
  $("#login-submit").textContent = administrative ? "Entrar no SICAP" : "Consultar";
  login.hidden = false;
  $("#switch-admin").textContent = administrative ? "Voltar à consulta" : "Acesso administrativo";
  $("#consult-heading").textContent = role === "driver" ? "Consulta do pipeiro" : "Consulta do apontador";
  $("#consult-copy").textContent = role === "driver"
    ? "Acesse suas carradas com o telefone e a placa cadastrados."
    : "Acesse a programação da sua comunidade com o Cartão G-Pipa.";
  for (const button of document.querySelectorAll("[data-profile]")) {
    button.setAttribute("aria-pressed", String(button.dataset.profile === role));
  }
  renderCredentials();
}

for (const button of document.querySelectorAll("[data-profile]")) {
  button.addEventListener("click", () => selectProfile(button.dataset.profile));
}

function activateAdminTab(activeTab) {
  for (const tab of adminTabs) {
    const selected = tab === activeTab;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
  }
}

for (const [index, tab] of adminTabs.entries()) {
  tab.addEventListener("click", () => activateAdminTab(tab));
  tab.addEventListener("keydown", event => {
    const destinations = {
      ArrowRight: (index + 1) % adminTabs.length,
      ArrowLeft: (index + adminTabs.length - 1) % adminTabs.length,
      Home: 0,
      End: adminTabs.length - 1
    };
    const destination = destinations[event.key];
    if (destination === undefined) return;
    event.preventDefault();
    activateAdminTab(adminTabs[destination]);
    adminTabs[destination].focus();
  });
}
$("#switch-admin").addEventListener("click", () => {
  selectProfile(login.elements.role.value === "admin" ? "pointer" : "admin");
});
$("#example").addEventListener("click", () => {
  const samples = {
    pointer: { card:"001234", password:demoCpfPrefix },
    driver: { phone:"85000000101", plate:"XXX0X01", password:"João" },
    admin: { username:"admin-demo", password:demoPassword }
  };
  for (const [key, value] of Object.entries(samples[login.elements.role.value])) login.elements[key].value = value;
  $("#login-error").textContent = "";
});

function rememberRole(role) {
  try {
    if (role) localStorage.setItem(rememberedKey, role);
    else localStorage.removeItem(rememberedKey);
  } catch {
    // The cookie still controls access if browser storage is unavailable.
  }
}

async function adminAccess(current) {
  if (!current.remembered || current.expiresAt > Date.now() + 60_000) return current.token;
  current.refreshing ??= supabase.session("admin", "resume").then(auth => {
    current.token = auth.token;
    current.expiresAt = Date.now() + auth.expiresIn * 1000;
    return current.token;
  }).finally(() => { current.refreshing = undefined; });
  return current.refreshing;
}

login.addEventListener("submit", async event => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(login));
  const { role, password } = values;
  const remembered = !demo && role !== "pointer" && values.remember === "on";
  const submit = $("#login-submit");
  if (submit.disabled) return;
  submit.disabled = true;
  let account;
  let token;
  let expiresAt;
  try {
    if (!demo) {
      if (role === "admin") {
        if (remembered) {
          const auth = await supabase.session("admin", "login", { email: values.username.trim(), password });
          token = auth.token;
          expiresAt = Date.now() + auth.expiresIn * 1000;
        } else {
          token = await supabase.login(values.username.trim(), password, role);
        }
        db = await supabase.load(token);
        account = { name: "Administração" };
      } else {
        const identifier = role === "pointer" ? values.card.trim() : digits(values.phone);
        db = await supabase.consult(role, identifier, role === "driver" ? plate(values.plate) : null, password, remembered);
        account = { name: db.name, id: db.id };
      }
      if (login.elements.role.value !== role) {
        db = undefined;
        if (remembered) void supabase.session(role, "logout").catch(() => {});
        else if (token) void supabase.logout(token).catch(() => {});
        return;
      }
    } else account = {
    pointer: () => db.communities.find(item => (!item.status || item.status === "active") && /^[0-9]{6}$/.test(password) && item.card === values.card.trim() && item.cpfPrefix === password),
    driver: () => db.drivers.find(item => item.phone === digits(values.phone) && item.plate === plate(values.plate) && namePassword(firstName(item.name)) === namePassword(password)),
    admin: () => values.username.trim() === "admin-demo" && password === demoPassword && { name: "Administração" }
    }[role]();
  } catch (error) {
    if (token && remembered) void supabase.session(role, "logout").catch(() => {});
    else if (token) void supabase.logout(token).catch(() => {});
    $("#login-error").textContent = error.message;
    return;
  } finally {
    submit.disabled = false;
  }
  if (!account) {
    $("#login-error").textContent = "Confira os dados de acesso e tente novamente.";
    return;
  }
  if (!demo) rememberRole(remembered ? role : undefined);
  showDashboard(role, account, { token, expiresAt, remembered });
});

async function saveCommunityCoordinates(current, communityId, latitude, longitude) {
  if (!demo) {
    const token = await adminAccess(current);
    if (session !== current) throw new Error("O acesso foi encerrado.");
    return supabase.saveCoordinates(token, communityId, latitude, longitude);
  }
  const updated = structuredClone(db);
  const community = updated.communities.find(item => item.id === communityId);
  Object.assign(community, { latitude, longitude });
  localStorage.setItem(storageKey, JSON.stringify(updated));
  db = updated;
  return { latitude, longitude };
}

function refreshPointMap() {
  const current = session;
  const { role, id } = current;
  const deliveries = db.deliveries.filter(item =>
    role === "admin" || (role === "pointer" ? item.community === id : item.driver === id));
  const assignmentIds = db.drivers.find(item => item.id === id)?.communities || [];
  const communities = demo ? db.communities.filter(item => role === "admin" ||
    (role === "pointer" ? item.id === id : assignmentIds.includes(item.id))) : db.communities;
  pointMap.show({ communities, deliveries, drivers: db.drivers }, role,
    role === "admin" ? (...args) => saveCommunityCoordinates(current, ...args) : undefined);
}

function showDashboard(role, account, credentials) {
  session = { role, id: account.id, ...credentials };
  login.elements.password.value = "";
  $("#login").hidden = true;
  $("#dashboard").hidden = false;
  $("#admin").hidden = false;
  $("#admin-tabs").hidden = role !== "admin";
  $("#schedule-card").hidden = role !== "admin";
  activateAdminTab(role === "admin" ? adminTabs[0] : adminTabs.at(-1));
  const deliveriesArea = $("#area-deliveries");
  if (role === "admin") {
    deliveriesArea.setAttribute("role", "tabpanel");
    deliveriesArea.setAttribute("aria-labelledby", "tab-deliveries");
  } else {
    deliveriesArea.removeAttribute("role");
    deliveriesArea.removeAttribute("aria-labelledby");
  }
  $("#welcome").textContent = role === "admin" ? account.name : "Minha programação";
  $("#profile-panel").hidden = role === "admin";
  if (role === "admin") refreshAdmin();
  else renderProfile();
  renderDeliveries();
  refreshPointMap();
  $("#welcome").focus();
}

$("#logout").addEventListener("click", async () => {
  const current = session;
  if (!current || $("#logout").disabled) return;
  $("#logout").disabled = true;
  rememberRole();
  let logoutError;
  try {
    if (current.remembered) {
      await current.refreshing?.catch(() => {});
      await supabase.session(current.role, "logout");
    } else if (current.token) {
      await supabase.logout(current.token);
    }
  } catch {
    logoutError = "O painel foi fechado. Não foi possível confirmar o encerramento no servidor.";
  } finally {
    $("#logout").disabled = false;
  }
  if (!demo) db = undefined;
  session = undefined;
  pointMap.reset();
  $("#dashboard").hidden = true;
  $("#admin").hidden = true;
  $("#entregas").replaceChildren();
  search.value = "";
  dateFilter.value = "";
  routeSearch.value = "";
  assignmentSearch.value = "";
  for (const selector of ["#profile-details", "#driver-contacts", "#route-counts", "#route-cards"]) $(selector).replaceChildren();
  $("#profile-name").textContent = "";
  $("#pointer-population-value").textContent = "";
  for (const form of $("#admin").querySelectorAll("form")) {
    form.reset();
    form.querySelector(".form-message").textContent = "";
  }
  resetRecordForm(communityForm);
  resetRecordForm(driverForm);
  updateDeliveryTimeMode();
  $("#login").hidden = false;
  renderCredentials();
  if (logoutError) $("#login-error").textContent = logoutError;
  $("#credentials input").focus();
});

function fillOptions(select, items, placeholder) {
  const previous = select.value;
  select.replaceChildren(new Option(placeholder, ""), ...items.map(item => new Option(item.name, item.id)));
  if (items.some(item => String(item.id) === previous)) select.value = previous;
}

function renderAssignments() {
  const selected = db.drivers.find(item => item.id === Number(assignment.elements.driver.value));
  $("#communities").replaceChildren(...db.communities.map(community => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    Object.assign(input, { type: "checkbox", name: "communities", value: community.id,
      checked: Boolean(selected?.communities.includes(community.id)), disabled: !selected });
    label.append(input, community.name);
    return label;
  }));
  updateAssignmentSelection();
}

function updateAssignmentSelection() {
  const query = normalize(assignmentSearch.value);
  const labels = Array.from($("#communities").querySelectorAll("label"));
  let selected = 0;
  let available = false;
  for (const label of labels) {
    const input = label.querySelector("input");
    label.hidden = !normalize(label.textContent).includes(query);
    if (input.checked) selected++;
    if (!label.hidden && !input.disabled && !input.checked) available = true;
  }
  $("#selection-count").textContent = selected === 1 ? "1 comunidade selecionada" : selected + " comunidades selecionadas";
  $("#select-communities").disabled = !available;
}

assignmentSearch.addEventListener("input", updateAssignmentSelection);
$("#communities").addEventListener("change", updateAssignmentSelection);
$("#select-communities").addEventListener("click", () => {
  for (const label of $("#communities").querySelectorAll("label")) {
    const input = label.querySelector("input");
    if (!label.hidden && !input.disabled) input.checked = true;
  }
  updateAssignmentSelection();
});

function renderSchedulingDrivers() {
  const community = Number(schedule.elements.community.value);
  fillOptions(schedule.elements.driver, db.drivers.filter(driver => driver.communities.includes(community)), "Selecione o pipeiro");
}

function refreshAdmin() {
  const statusLabels = { active: "Ativa", inactive: "Inativa", suspended: "Suspensa" };
  const rows = db.communities.map(community => {
    const row = document.createElement("li");
    const name = document.createElement("strong");
    const status = document.createElement("span");
    const details = document.createElement("span");
    name.textContent = community.name;
    status.className = "community-status";
    status.dataset.status = community.status || "active";
    status.textContent = statusLabels[status.dataset.status];
    details.className = "community-summary";
    const card = community.card_suffix || community.card;
    details.textContent = [community.contact_name, community.gcda_number && "GCDA " + community.gcda_number, card && "Usuário " + card].filter(Boolean).join(" · ");
    row.append(name, status, editButton(communityForm, community), details);
    return row;
  });
  if (!rows.length) {
    const empty = document.createElement("li");
    empty.textContent = "Nenhuma comunidade cadastrada.";
    rows.push(empty);
  }
  $("#community-list").replaceChildren(...rows);
  const driverRows = db.drivers.map(driver => {
    const row = document.createElement("li");
    const name = document.createElement("strong");
    const details = document.createElement("span");
    name.textContent = driver.name;
    details.className = "community-summary";
    details.textContent = [driver.phone, driver.plate, driver.color || "Cor não informada"].join(" · ");
    row.append(name, editButton(driverForm, driver), details);
    return row;
  });
  if (!driverRows.length) {
    const empty = document.createElement("li");
    empty.textContent = "Nenhum pipeiro cadastrado.";
    driverRows.push(empty);
  }
  $("#driver-list").replaceChildren(...driverRows);
  fillOptions(assignment.elements.driver, db.drivers, "Selecione o pipeiro");
  fillOptions(schedule.elements.community, db.communities, "Selecione a comunidade");
  renderAssignments();
  renderSchedulingDrivers();
}

function setRecordMode(form, record) {
  const editing = Boolean(record);
  const community = form === communityForm;
  const kind = community ? "comunidade" : "pipeiro";
  const title = community ? "#community-form-title" : "#driver-form-title";
  form.elements.recordId.value = record?.id ?? "";
  $(title).textContent = (editing ? "Editar " : "Cadastrar ") + kind;
  form.querySelector('button[type="submit"]').textContent = editing ? "Salvar alterações" : "Cadastrar " + kind;
  form.querySelector("[data-cancel-edit]").hidden = !editing;
  if (community) {
    communityLocationForm.hidden = !editing;
    communityLocationForm.elements.latitude.value = record?.latitude ?? "";
    communityLocationForm.elements.longitude.value = record?.longitude ?? "";
    communityLocationForm.querySelector(".form-message").textContent = "";
    form.elements.cpfPrefix.required = !editing || !(record.card_suffix || record.cpfPrefix);
    $("#community-password-help").textContent = form.elements.cpfPrefix.required
      ? "Primeiros 6 dígitos do CPF, sem pontos."
      : "Preencha somente para alterar a senha.";
  }
}

function decimalCoordinate(value, limit) {
  const text = value.trim();
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(text)) return null;
  const coordinate = Number(text.replace(",", "."));
  return Math.abs(coordinate) <= limit ? coordinate : null;
}

communityLocationForm.addEventListener("submit", async event => {
  event.preventDefault();
  const current = session;
  const id = Number(communityForm.elements.recordId.value);
  const record = db?.communities.find(item => item.id === id);
  if (current?.role !== "admin" || !record) return;
  const submit = communityLocationForm.querySelector('button[type="submit"]');
  if (submit.disabled) return;
  const message = communityLocationForm.querySelector(".form-message");
  const latitude = decimalCoordinate(communityLocationForm.elements.latitude.value, 90);
  const longitude = decimalCoordinate(communityLocationForm.elements.longitude.value, 180);
  if (latitude === null || longitude === null) {
    message.textContent = "Informe uma latitude entre -90 e 90 e uma longitude entre -180 e 180.";
    return;
  }
  submit.disabled = true;
  message.textContent = "Salvando localização…";
  const stillEditing = () => session === current && Number(communityForm.elements.recordId.value) === id;
  try {
    const saved = await saveCommunityCoordinates(current, id, latitude, longitude);
    if (session !== current) return;
    const updated = db.communities.find(item => item.id === id);
    if (updated) Object.assign(updated, saved);
    refreshPointMap();
    if (stillEditing()) {
      communityLocationForm.elements.latitude.value = String(saved.latitude);
      communityLocationForm.elements.longitude.value = String(saved.longitude);
      message.textContent = "Localização salva e disponível no mapa.";
    }
  } catch (error) {
    if (stillEditing()) message.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

function resetRecordForm(form) {
  form.reset();
  setRecordMode(form);
}

function editButton(form, record) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "edit-record";
  button.dataset.recordId = String(record.id);
  button.textContent = "Editar";
  button.setAttribute("aria-label", "Editar " + record.name);
  button.addEventListener("click", () => {
    if (form.querySelector('button[type="submit"]').disabled) return;
    form.reset();
    setRecordMode(form, record);
    const values = form === communityForm ? {
      name: record.name, contactName: record.contact_name, gcda: record.gcda_number,
      card: record.card_suffix || record.card, status: record.status || "active"
    } : { name: record.name, phone: record.phone, plate: record.plate, color: record.color };
    for (const [key, value] of Object.entries(values)) form.elements[key].value = value ?? "";
    form.querySelector(".form-message").textContent = "";
    form.elements.name.focus();
  });
  return button;
}

for (const form of [communityForm, driverForm]) {
  form.querySelector("[data-cancel-edit]").addEventListener("click", () => {
    if (form.querySelector('button[type="submit"]').disabled) return;
    const list = form === communityForm ? $("#community-list") : $("#driver-list");
    const recordId = form.elements.recordId.value;
    resetRecordForm(form);
    form.querySelector(".form-message").textContent = "";
    const button = Array.from(list.querySelectorAll(".edit-record")).find(item => item.dataset.recordId === recordId);
    (button || form.elements.name).focus();
  });
}

assignment.elements.driver.addEventListener("change", renderAssignments);
schedule.elements.community.addEventListener("change", renderSchedulingDrivers);
schedule.elements.timeMode.addEventListener("change", updateDeliveryTimeMode);

function updateDeliveryTimeMode() {
  const exact = schedule.elements.timeMode.value !== "route";
  $("#exact-delivery-hour").hidden = !exact;
  schedule.elements.hour.disabled = !exact;
  schedule.elements.hour.required = exact;
}

function register(form, action, save) {
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (session?.role !== "admin") return;
    const current = session;
    const message = form.querySelector(".form-message");
    const data = new FormData(form);
    const values = Object.fromEntries(data);
    const submit = form.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    let saved = false;
    try {
      let result;
      if (demo) {
        const updated = structuredClone(db);
        result = action(updated, values, data);
        localStorage.setItem(storageKey, JSON.stringify(updated));
        db = updated;
      } else {
        const token = await adminAccess(current);
        if (session !== current) return;
        result = await save(token, values, data);
        saved = true;
        const updated = await supabase.load(token);
        if (session !== current) return;
        db = updated;
      }
      if (form === communityForm || form === driverForm) resetRecordForm(form);
      else if (form !== assignment) {
        form.reset();
        if (form === schedule) updateDeliveryTimeMode();
      }
      refreshAdmin();
      renderDeliveries();
      refreshPointMap();
      message.textContent = result;
    } catch (error) {
      if (session === current) message.textContent = saved
        ? "Registro salvo. Saia e entre novamente para atualizar a lista."
        : error instanceof DOMException ? "Não foi possível salvar neste navegador." : error.message;
    } finally {
      submit.disabled = false;
    }
  });
}

const nextId = list => Math.max(0, ...list.map(item => item.id)) + 1;

function communityDetails(values) {
  const name = values.name.trim();
  const contact_name = values.contactName.trim();
  if (!name) throw new Error("Informe o nome da comunidade.");
  if (!contact_name) throw new Error("Informe o nome do apontador.");
  if (!/^[0-9]{1,30}$/.test(values.gcda)) throw new Error("Informe o número do GCDA usando apenas dígitos.");
  if (!/^[0-9]{6}$/.test(values.card)) throw new Error("Informe os seis últimos dígitos do cartão G-Pipa.");
  if ((!values.recordId || values.cpfPrefix) && !/^[0-9]{6}$/.test(values.cpfPrefix)) throw new Error("Informe exatamente os seis primeiros dígitos do CPF.");
  return { name, contact_name, gcda_number: values.gcda, card: values.card, cpfPrefix: values.cpfPrefix, status: values.status };
}

register(communityForm, (updated, values) => {
  const details = communityDetails(values);
  const editing = values.recordId ? updated.communities.find(item => item.id === Number(values.recordId)) : undefined;
  if (values.recordId && !editing) throw new Error("Comunidade indisponível.");
  if (updated.communities.some(item => item !== editing && normalize(item.name) === normalize(details.name))) throw new Error("Já existe uma comunidade com esse nome.");
  if (updated.communities.some(item => item !== editing && item.card === details.card)) throw new Error("Esses seis dígitos já identificam outra conta.");
  if (editing) {
    if (!details.cpfPrefix) details.cpfPrefix = editing.cpfPrefix;
    if (!details.cpfPrefix) throw new Error("Informe a senha para concluir o cadastro do apontador.");
    Object.assign(editing, details);
    return "Comunidade atualizada.";
  }
  updated.communities.push({ id: nextId(updated.communities), ...details });
  return "Comunidade e acesso cadastrados.";
}, async (token, values) => {
  const details = communityDetails(values);
  const payload = {
    community_name: details.name,
    pointer_name: details.contact_name,
    gcda: details.gcda_number,
    card_user: details.card,
    cpf_prefix: details.cpfPrefix || null,
    community_status: details.status
  };
  if (values.recordId) {
    await supabase.write("rpc/update_sicap_community", token, { target_community: Number(values.recordId), ...payload });
    return "Comunidade atualizada.";
  }
  await supabase.write("rpc/create_sicap_community", token, payload);
  return "Comunidade e acesso cadastrados.";
});

function driverDetails(values) {
  const phone = digits(values.phone);
  const vehiclePlate = plate(values.plate);
  const name = values.name.trim();
  const color = values.color.trim() || null;
  if (!name) throw new Error("Preencha o nome do pipeiro.");
  if (!/^[1-9]\d{9,10}$/.test(phone)) throw new Error("Informe um telefone com DDD e 10 ou 11 dígitos.");
  if (!/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(vehiclePlate)) throw new Error("Confira a placa do caminhão-pipa.");
  return { name, phone, plate: vehiclePlate, color };
}

register(driverForm, (updated, values) => {
  const details = driverDetails(values);
  const editing = values.recordId ? updated.drivers.find(item => item.id === Number(values.recordId)) : undefined;
  if (values.recordId && !editing) throw new Error("Pipeiro indisponível.");
  if (updated.drivers.some(item => item !== editing && item.phone === details.phone && item.plate === details.plate)) throw new Error("Já existe um acesso com esse telefone e placa.");
  if (editing) {
    Object.assign(editing, details);
    return "Pipeiro atualizado.";
  }
  updated.drivers.push({ id: nextId(updated.drivers), ...details, communities: [] });
  return "Pipeiro cadastrado.";
}, async (token, values) => {
  const details = driverDetails(values);
  if (values.recordId) {
    await supabase.updateDriver(token, values.recordId, details);
    return "Pipeiro atualizado.";
  }
  await supabase.write("drivers", token, details);
  return "Pipeiro cadastrado.";
});

register(assignment, (updated, values, data) => {
  const driver = updated.drivers.find(item => item.id === Number(values.driver));
  if (!driver) throw new Error("Selecione um pipeiro.");
  driver.communities = data.getAll("communities").map(Number);
  return "Localidades salvas. As carradas já agendadas continuam atribuídas ao pipeiro.";
}, async (token, values, data) => {
  await supabase.write("rpc/replace_driver_communities", token, {
    target_driver: Number(values.driver), target_communities: data.getAll("communities").map(Number)
  });
  return "Localidades salvas.";
});

register(schedule, (updated, values) => {
  const driver = Number(values.driver);
  const community = Number(values.community);
  const route = values.timeMode === "route";
  const hour = route ? "08:00" : values.hour;
  if (!updated.drivers.find(item => item.id === driver)?.communities.includes(community)) throw new Error("Vincule o pipeiro à comunidade antes de agendar.");
  if (updated.deliveries.some(item => item.driver === driver && item.date === values.date && item.hour === hour &&
      (route ? item.windowEnd && item.community === community : !item.windowEnd))) throw new Error("Já existe uma carrada com essa programação.");
  updated.deliveries.push({ driver, community, date: values.date, hour, windowEnd: route ? "19:00" : null });
  return "Carrada agendada.";
}, async (token, values) => {
  const route = values.timeMode === "route";
  await supabase.write("deliveries", token, {
    driver_id: Number(values.driver), community_id: Number(values.community),
    scheduled_at: values.date + "T" + (route ? "08:00" : values.hour) + ":00-03:00",
    window_end: route ? values.date + "T19:00:00-03:00" : null
  });
  return "Carrada agendada.";
});

function profileFact(label, value) {
  const item = document.createElement("div");
  const term = document.createElement("span");
  const detail = document.createElement("strong");
  term.textContent = label;
  detail.textContent = value;
  item.append(term, detail);
  return item;
}

function renderProfile() {
  const pointer = session.role === "pointer";
  const account = (pointer ? db.communities : db.drivers).find(item => item.id === session.id);
  $("#profile-role").textContent = pointer ? "Área do apontador" : "Área do pipeiro";
  $("#profile-name").textContent = pointer ? account.contact_name || account.name : account.name;
  $("#pointer-population").hidden = !pointer;
  $("#pointer-population-value").textContent = !pointer ? "" : Number.isInteger(account.population)
    ? populationLabel.format(account.population) : "Não informada";
  $("#profile-details").replaceChildren(...(pointer ? [
    profileFact("Comunidade", account.name),
    profileFact("GCDA", account.gcda_number || "Não cadastrado")
  ] : [profileFact("Placa", account.plate), profileFact("Cor do caminhão", account.color || "Não informada")]));
  $("#pointer-contacts").hidden = !pointer;
  $("#driver-route").hidden = pointer;
  if (!pointer) {
    renderRoute();
    return;
  }
  const driverIds = new Set(db.deliveries.filter(item => item.community === session.id).map(item => item.driver));
  const drivers = demo ? db.drivers.filter(driver => driverIds.has(driver.id) || driver.communities.includes(session.id)) : db.drivers;
  const contacts = drivers.map(driver => {
    const item = document.createElement("li");
    const phone = digits(driver.phone);
    const display = phone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
    item.append(driver.name + " · ");
    if (demo) item.append(display);
    else {
      const link = document.createElement("a");
      link.href = "tel:+55" + phone;
      link.textContent = display;
      item.append(link);
    }
    return item;
  });
  if (!contacts.length) {
    const empty = document.createElement("li");
    empty.textContent = "Nenhum pipeiro cadastrado para esta comunidade.";
    contacts.push(empty);
  }
  $("#driver-contacts").replaceChildren(...contacts);
}

function renderRoute() {
  if (session?.role !== "driver") return;
  const driver = db.drivers.find(item => item.id === session.id);
  const deliveries = db.deliveries.filter(item => item.driver === session.id);
  const assigned = demo ? db.communities.filter(item => driver.communities.includes(item.id)) : db.communities.filter(item => item.assigned);
  $("#route-counts").replaceChildren(
    profileFact("Comunidades vinculadas", assigned.length),
    profileFact("Carradas programadas", deliveries.length)
  );
  const query = normalize(routeSearch.value);
  const cards = assigned.filter(item => [item.name, item.contact_name || "", item.gcda_number || ""]
    .some(value => normalize(value).includes(query))).map(item => {
    const card = document.createElement("section");
    const heading = document.createElement("h4");
    card.className = "panel";
    heading.textContent = item.name;
    const count = deliveries.filter(delivery => delivery.community === item.id).length;
    card.append(heading, profileFact("Apontador", item.contact_name || "Não cadastrado"),
      profileFact("GCDA", item.gcda_number || "Não cadastrado"), profileFact("Carradas programadas", count));
    return card;
  });
  if (!cards.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = query ? "Nenhuma comunidade corresponde à busca." : "Nenhuma comunidade vinculada.";
    cards.push(empty);
  }
  $("#route-cards").replaceChildren(...cards);
}

function renderDeliveries() {
  const list = $("#entregas");
  list.replaceChildren();
  if (!session) return;
  const query = normalize(search.value);
  const deliveries = db.deliveries.filter(item =>
    session.role === "admin" || (session.role === "pointer" ? item.community === session.id : item.driver === session.id)
  ).map(item => ({
    ...item, driver: db.drivers.find(driver => driver.id === item.driver),
    community: db.communities.find(community => community.id === item.community)
  })).filter(item =>
    (!dateFilter.value || item.date === dateFilter.value) &&
    [item.community.name, item.driver.name, item.driver.plate].some(value => normalize(value).includes(query))
  ).sort((a, b) => (a.date + a.hour).localeCompare(b.date + b.hour));
  $("#total").textContent = deliveries.length === 1 ? "1 carrada" : deliveries.length + " carradas";
  if (!deliveries.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "Nenhuma carrada encontrada.";
    list.append(empty);
  }
  for (const item of deliveries) {
    const card = $("#cartao").content.cloneNode(true);
    const date = new Date(item.date + "T12:00:00Z");
    const time = card.querySelector("time");
    time.dateTime = item.date + "T" + item.hour;
    time.textContent = dateLabel.format(date).replace(".", "");
    const shortTime = value => value.replace(/^0(?=\d)/, "").replace(/:00$/, "h");
    const content = { ".weekday": weekday.format(date), ".hour": item.windowEnd ? "Das " + shortTime(item.hour) + " às " + shortTime(item.windowEnd) : item.hour, "h3": item.community.name,
      ".driver": item.driver.name, ".phone": item.driver.phone, ".plate": item.driver.plate, ".color": item.driver.color || "Não informada" };
    for (const [selector, value] of Object.entries(content)) card.querySelector(selector).textContent = value;
    list.append(card);
  }
}

search.addEventListener("input", renderDeliveries);
routeSearch.addEventListener("input", renderRoute);
dateFilter.addEventListener("input", renderDeliveries);
$("#limpar").addEventListener("click", () => {
  search.value = "";
  dateFilter.value = "";
  renderDeliveries();
  search.focus();
});
async function restoreDashboard() {
  let role;
  try { role = localStorage.getItem(rememberedKey); } catch { return; }
  if (role !== "admin" && role !== "driver") return;
  selectProfile(role);
  const submit = $("#login-submit");
  submit.disabled = true;
  try {
    if (role === "admin") {
      const auth = await supabase.session("admin", "resume");
      db = await supabase.load(auth.token);
      showDashboard(role, { name: "Administração" }, {
        token: auth.token, expiresAt: Date.now() + auth.expiresIn * 1000, remembered: true
      });
    } else {
      db = await supabase.resumeDriver();
      showDashboard(role, db, { remembered: true });
    }
  } catch (error) {
    if (error.status === 401 || error.status === 403) rememberRole();
    else $("#login-error").textContent = error.message;
  } finally {
    submit.disabled = false;
  }
}

if (demo) renderCredentials();
else {
  $("#example").hidden = true;
  $("#environment").textContent = "Ambiente de testes.";
  $("#dashboard-environment").textContent = "Ambiente de testes conectado ao Supabase. Use dados fictícios.";
  selectProfile("admin");
  void restoreDashboard();
}
