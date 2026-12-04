const pointMap = (() => {
  const section = document.querySelector("#point-map");
  const point = section.querySelector("#map-point");
  const driver = section.querySelector("#map-driver");
  const status = section.querySelector("#map-status");
  const day = section.querySelector("#map-date");
  const canvas = section.querySelector("#map-canvas");
  const info = section.querySelector("#map-point-info");
  const notice = section.querySelector("#map-status-text");
  const form = section.querySelector("#map-edit");
  const pick = section.querySelector("#map-pick");
  const message = section.querySelector("#map-edit-message");
  let state, map, layer;
  const markers = new Map();

  function options(control, label, records) {
    const selected = control.value;
    control.replaceChildren(new Option(label, ""), ...records.map(item => new Option(item.name, item.id)));
    control.value = Array.from(control.options).some(option => option.value === selected) ? selected : "";
  }

  function coordinates(community) {
    if (community?.latitude == null || community.longitude == null) return null;
    const pair = [Number(community.latitude), Number(community.longitude)];
    return pair.every(Number.isFinite) && Math.abs(pair[0]) <= 90 && Math.abs(pair[1]) <= 180 ? pair : null;
  }

  function choose(recenter = true) {
    const record = state?.communities.find(item => String(item.id) === point.value);
    const pair = coordinates(record);
    const editing = state?.role === "admin" && !!record;
    info.replaceChildren();
    form.hidden = !editing;
    message.textContent = "";
    pick.setAttribute("aria-pressed", "false");
    form.elements.latitude.value = pair?.[0] ?? "";
    form.elements.longitude.value = pair?.[1] ?? "";
    if (!record) return;
    const title = document.createElement("strong");
    title.textContent = record.name + (record.gcda_number ? " · GCDA " + record.gcda_number : "");
    info.append(title);
    if (pair) {
      const link = document.createElement("a");
      link.textContent = "Abrir rota no Google Maps";
      link.href = "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(pair.join(","));
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      info.append(link);
      if (recenter && map?.hasLayer(markers.get(record.id))) {
        map.setView(pair, 14);
        markers.get(record.id).openPopup();
      }
    } else {
      const text = document.createElement("span");
      text.textContent = "Coordenadas ainda não cadastradas.";
      info.append(text);
    }
    const dates = [...new Set(state.deliveries.filter(item => item.community === record.id).map(item => item.date))].sort();
    if (state.role !== "admin" && dates.length) {
      const text = document.createElement("span");
      text.textContent = "Próximas entregas: " + dates.slice(0, 5).map(date => date.split("-").reverse().join("/")).join(", ");
      info.append(text);
    }
  }

  function draw() {
    if (!section.open || !state) return;
    const assigned = state.drivers.find(item => String(item.id) === driver.value)?.communities;
    const matching = state.communities.filter(item =>
      (!driver.value || assigned?.includes(item.id)) &&
      (!status.value || status.value === item.status) &&
      (!day.value || state.deliveries.some(delivery => delivery.community === item.id && delivery.date === day.value))
    );
    options(point, "Selecione a comunidade", matching);
    if (state.role === "pointer" && matching.length === 1) point.value = String(matching[0].id);
    const mapped = matching.filter(item => coordinates(item));
    notice.textContent = mapped.length
      ? mapped.length + " de " + matching.length + " pontos com localização."
      : "Nenhum ponto com localização para esta seleção.";
    if (typeof L === "undefined") {
      canvas.hidden = true;
      pick.disabled = true;
      notice.textContent += " O mapa está indisponível. Você ainda pode consultar as comunidades na lista.";
      choose(false);
      return;
    }
    canvas.hidden = false;
    if (!map) {
      map = L.map(canvas, { scrollWheelZoom: false }).setView([-4.36, -39.31], 10);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      }).addTo(map);
      layer = L.layerGroup().addTo(map);
      map.on("click", event => {
        if (pick.getAttribute("aria-pressed") !== "true" || form.hidden) return;
        form.elements.latitude.value = event.latlng.lat.toFixed(7);
        form.elements.longitude.value = event.latlng.wrap().lng.toFixed(7);
        pick.setAttribute("aria-pressed", "false");
        message.textContent = "Local marcado. Salve para confirmar.";
      });
    }
    pick.disabled = false;
    layer.clearLayers();
    markers.clear();
    for (const item of mapped) {
      const label = document.createElement("strong");
      label.textContent = item.name;
      const marker = L.marker(coordinates(item), { title: item.name, alt: item.name }).addTo(layer).bindPopup(label);
      marker.on("click", () => { point.value = String(item.id); choose(false); });
      markers.set(item.id, marker);
    }
    map.invalidateSize();
    if (mapped.length === 1) map.setView(coordinates(mapped[0]), 14);
    else if (mapped.length > 1) map.fitBounds(mapped.map(coordinates), { padding: [30, 30], maxZoom: 14 });
    else map.setView([-4.36, -39.31], 10);
    choose(false);
  }

  section.addEventListener("toggle", draw);
  for (const control of [driver, status, day]) control.addEventListener("change", draw);
  point.addEventListener("change", () => choose());
  pick.addEventListener("click", () => {
    const active = pick.getAttribute("aria-pressed") !== "true";
    pick.setAttribute("aria-pressed", String(active));
    message.textContent = active ? "Clique no mapa para marcar a localização." : "";
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const current = state;
    const selected = point.value;
    const record = current?.communities.find(item => String(item.id) === selected);
    if (!record || !current.save) return;
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      const saved = await current.save(record.id, form.elements.latitude.valueAsNumber, form.elements.longitude.valueAsNumber);
      Object.assign(record, saved);
      if (state === current && point.value === selected) {
        draw();
        choose();
        message.textContent = "Coordenadas salvas.";
      }
    } catch (error) {
      if (state === current && point.value === selected) message.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  return {
    show(data, role, save) {
      state = { ...data, role, save };
      for (const id of ["map-driver-option", "map-status-option"]) section.querySelector("#" + id).hidden = role !== "admin";
      section.querySelector("#map-date-option").hidden = role !== "driver";
      section.querySelector("#map-point-option").hidden = role === "pointer";
      options(driver, "Todos", role === "admin" ? data.drivers : []);
      draw();
    },
    reset() {
      state = undefined;
      section.open = false;
      map?.remove();
      map = layer = undefined;
      markers.clear();
      info.replaceChildren();
      notice.textContent = "";
      options(point, "Selecione a comunidade", []);
      options(driver, "Todos", []);
      status.value = day.value = "";
      form.reset();
      form.hidden = true;
      message.textContent = "";
    }
  };
})();
