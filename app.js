/* =========================================================
   Agendamento de Veículos - Governo do Paraná (Protótipo)
   Funcionalidades:
   - Agendamento com validação de conflito (veículo + data + período)
   - Datas disponíveis por veículo (Admin cadastra)
   - Regras: não-servidor => somente com motorista
   - "Meus agendamentos" filtrado por CPF (campo no topo)
   - Admin: login, histórico completo, marcar como realizado
   - Admin: gerenciar frota (adicionar/remover veículos e datas)
========================================================= */

const STORAGE_KEY = "pr_agendamentos_v3";
const FLEET_KEY = "pr_frota_v1";
const ADMIN_PASSWORD = "admin123"; // troque aqui

/* ===== Storage wrapper (localStorage -> sessionStorage -> memory) ===== */
const __memStore = {};
function storageAvailable(store) {
  try {
    const k = "__test__" + Math.random().toString(16).slice(2);
    store.setItem(k, "1");
    store.removeItem(k);
    return true;
  } catch { return false; }
}
const storage = (() => {
  if (typeof localStorage !== "undefined" && storageAvailable(localStorage)) return localStorage;
  if (typeof sessionStorage !== "undefined" && storageAvailable(sessionStorage)) return sessionStorage;
  return {
    getItem: (k) => (__memStore[k] ?? null),
    setItem: (k, v) => { __memStore[k] = String(v); },
    removeItem: (k) => { delete __memStore[k]; }
  };
})();


/* ===== Helpers DOM ===== */
const $ = (sel) => document.querySelector(sel);

const els = {
  // tabs
  tabs: () => Array.from(document.querySelectorAll(".tab")),
  // header
  cpfConsulta: $("#cpfConsulta"),
  btnLimparConsulta: $("#btnLimparConsulta"),

  // form
  form: $("#bookingForm"),
  msg: $("#mensagem"),
  nome: $("#nome"),
  cpf: $("#cpf"),
  telefone: $("#telefone"),
  funcionario: $("#funcionario"),
  modoUso: $("#modoUso"),
  wrapTipoCorrida: $("#wrapTipoCorrida"),
  tipoCorrida: $("#tipoCorrida"),
  veiculo: $("#veiculo"),
  data: $("#data"),
  periodo: $("#periodo"),
  observacao: $("#observacao"),

  // lists
  listaMeus: $("#listaMeus"),
  listaAdmin: $("#listaAdmin"),

  // admin
  btnAdminEntrar: $("#btnAdminEntrar"),
  btnApagarTudo: $("#btnApagarTudo"),
  adminGate: $("#adminGate"),
  adminTabs: $("#adminTabs"),
  adminPaneHist: $("#adminPaneHist"),
  adminPaneFrota: $("#adminPaneFrota"),

  // frota admin
  formAddCar: $("#formAddCar"),
  carNome: $("#carNome"),
  carCodigo: $("#carCodigo"),
  msgCar: $("#msgCar"),
  formAddDate: $("#formAddDate"),
  carSelectAdmin: $("#carSelectAdmin"),
  datesAdmin: $("#datesAdmin"),
  msgDate: $("#msgDate"),
  btnResetFrota: $("#btnResetFrota"),
  listaFrota: $("#listaFrota"),

  // calendar admin
  calGrid: $("#calGrid"),
  calTitle: $("#calTitle"),
  calPrev: $("#calPrev"),
  calNext: $("#calNext"),
  calClear: $("#calClear"),
  calSelectedBadges: $("#calSelectedBadges"),

  year: $("#year"),
};

let adminAutenticado = false;

/* ===== UI helpers ===== */
function setMessage(text, type = "") {
  if (!els.msg) return;
  els.msg.textContent = text || "";
  els.msg.className = "mensagem" + (type ? " " + type : "");
}
function setHint(el, text, ok = true) {
  if (!el) return;
  el.textContent = text || "";
  el.style.color = ok ? "rgba(255,255,255,.82)" : "#ffd7d2";
}

/* ===== Formatadores ===== */
function onlyDigits(s) { return (s || "").replace(/\D/g, ""); }

function formatCpf(value) {
  const d = onlyDigits(value).slice(0, 11);
  const p1 = d.slice(0, 3), p2 = d.slice(3, 6), p3 = d.slice(6, 9), p4 = d.slice(9, 11);
  let out = p1;
  if (p2) out += "." + p2;
  if (p3) out += "." + p3;
  if (p4) out += "-" + p4;
  return out;
}
function formatTel(value) {
  const d = onlyDigits(value).slice(0, 11);
  if (d.length <= 10) {
    const a = d.slice(0, 2), b = d.slice(2, 6), c = d.slice(6, 10);
    return `${a ? `(${a})` : ``}${b ? ` ${b}` : ``}${c ? `-${c}` : ``}`.trim();
  }
  const a = d.slice(0, 2), b = d.slice(2, 7), c = d.slice(7, 11);
  return `${a ? `(${a})` : ``}${b ? ` ${b}` : ``}${c ? `-${c}` : ``}`.trim();
}

/* ===== Storage ===== */
function loadJSON(key, fallback) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    const data = JSON.parse(raw);
    return data ?? fallback;
  } catch { return fallback; }
}
function saveJSON(key, value) {
  try { storage.setItem(key, JSON.stringify(value)); } catch (e) { alert('Não foi possível salvar no navegador (armazenamento bloqueado).'); throw e; }
}

function loadBookings() {
  const arr = loadJSON(STORAGE_KEY, []);
  return Array.isArray(arr) ? arr : [];
}
function saveBookings(arr) {
  saveJSON(STORAGE_KEY, arr);
}

/* ===== Frota (persistida) ===== */
function addDays(date, days) { const d = new Date(date); d.setDate(d.getDate() + days); return d; }
function toIsoDate(d) { return d.toISOString().slice(0, 10); }
function isWeekend(d) { const day = d.getDay(); return day === 0 || day === 6; }
function generateNextBusinessDates(qty = 18, startOffset = 1) {
  const out = []; let cur = addDays(new Date(), startOffset);
  while (out.length < qty) {
    if (!isWeekend(cur)) out.push(toIsoDate(cur));
    cur = addDays(cur, 1);
  }
  return out;
}

function seedFrotaIfEmpty() {
  const existing = loadJSON(FLEET_KEY, null);
  if (Array.isArray(existing) && existing.length) return;

  const base = [
    { id: "pr-001", nome: "Toyota Corolla - PR001", datas: generateNextBusinessDates(18, 1) },
    { id: "pr-014", nome: "Chevrolet Spin - PR014", datas: generateNextBusinessDates(18, 2) },
    { id: "pr-020", nome: "Fiat Strada - PR020", datas: generateNextBusinessDates(18, 3) },
  ];
  saveJSON(FLEET_KEY, base);
}
function loadFrota() {
  const arr = loadJSON(FLEET_KEY, []);
  return Array.isArray(arr) ? arr : [];
}
function saveFrota(arr) {
  saveJSON(FLEET_KEY, arr);
}
function getCarById(id) {
  return loadFrota().find(v => v.id === id) || null;
}

/* ===== Regras do formulário ===== */
function enforceRules() {
  if (!els.funcionario || !els.modoUso) return;

  const servidor = els.funcionario.value; // sim/nao
  if (servidor === "nao") {
    els.modoUso.value = "com_motorista";
    els.modoUso.disabled = true; // trava
  } else if (servidor === "sim") {
    els.modoUso.disabled = false;
  } else {
    els.modoUso.disabled = false;
  }

  const modo = els.modoUso.value;
  if (modo === "com_motorista") {
    els.wrapTipoCorrida.hidden = false;
    els.tipoCorrida.required = true;
  } else {
    els.wrapTipoCorrida.hidden = true;
    els.tipoCorrida.required = false;
    els.tipoCorrida.value = "";
  }
}

/* ===== Conflitos e disponibilidade ===== */
function getBookedPeriods(bookings, veiculoId, data) {
  const bs = bookings.filter(b => b.veiculoId === veiculoId && b.data === data && (b.status || "pendente") !== "cancelado");
  const periods = new Set(bs.map(b => b.periodo));
  if (periods.has("dia_todo")) return new Set(["manha", "tarde", "dia_todo"]);
  if (periods.has("manha") && periods.has("tarde")) periods.add("dia_todo");
  return periods;
}

function updatePeriodOptionsAvailability() {
  if (!els.veiculo || !els.data || !els.periodo) return;
  const veiculoId = els.veiculo.value;
  const data = els.data.value;
  if (!veiculoId || !data) return;

  const bookings = loadBookings();
  const booked = getBookedPeriods(bookings, veiculoId, data);

  Array.from(els.periodo.options).forEach(opt => {
    if (!opt.value) return;
    let disable = false;
    if (opt.value === "manha") disable = booked.has("manha") || booked.has("dia_todo");
    if (opt.value === "tarde") disable = booked.has("tarde") || booked.has("dia_todo");
    if (opt.value === "dia_todo") disable = booked.has("dia_todo") || booked.has("manha") || booked.has("tarde");
    opt.disabled = disable;
  });

  if (els.periodo.value && Array.from(els.periodo.options).find(o => o.value === els.periodo.value)?.disabled) {
    els.periodo.value = "";
  }
}

/* ===== População de selects ===== */
function populateVehicles() {
  if (!els.veiculo) return;
  const frota = loadFrota();
  els.veiculo.innerHTML = `<option value="" selected disabled>Selecione</option>`;
  frota.forEach(v => {
    const opt = document.createElement("option");
    opt.value = v.id;
    opt.textContent = v.nome;
    els.veiculo.appendChild(opt);
  });
}

function populateDatesForVehicle(vehicleId) {
  if (!els.data || !els.periodo) return;
  const car = getCarById(vehicleId);
  els.data.innerHTML = "";

  if (!car) {
    els.data.disabled = true;
    els.data.innerHTML = `<option value="" selected disabled>Selecione um veículo primeiro...</option>`;
    els.periodo.disabled = true;
    els.periodo.value = "";
    return;
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const allDates = (car.datas || []).filter(d => d >= todayIso).sort();

  const bookings = loadBookings();
  const dates = allDates.filter(d => {
    const booked = getBookedPeriods(bookings, vehicleId, d);
    const freeMorning = !booked.has("manha") && !booked.has("dia_todo");
    const freeAfternoon = !booked.has("tarde") && !booked.has("dia_todo");
    const freeAllDay = !booked.has("dia_todo") && !booked.has("manha") && !booked.has("tarde");
    return freeMorning || freeAfternoon || freeAllDay;
  });

  if (dates.length === 0) {
    els.data.disabled = true;
    els.data.innerHTML = `<option value="" selected disabled>Sem datas futuras disponíveis</option>`;
    els.periodo.disabled = true;
    els.periodo.value = "";
    return;
  }

  els.data.disabled = false;
  els.data.innerHTML = `<option value="" selected disabled>Selecione uma data...</option>`;
  dates.forEach(d => {
    const opt = document.createElement("option");
    opt.value = d;
    opt.textContent = new Date(d + "T00:00:00").toLocaleDateString("pt-BR");
    els.data.appendChild(opt);
  });

  els.periodo.disabled = true;
  els.periodo.value = "";
}

/* ===== Tabs principais ===== */
function showTab(id) {
  const ag = $("#tab-agendar");
  const me = $("#tab-meus");
  const ad = $("#tab-admin");
  if (ag) ag.hidden = id !== "tab-agendar";
  if (me) me.hidden = id !== "tab-meus";
  if (ad) ad.hidden = id !== "tab-admin";

  els.tabs().forEach(b => b.classList.toggle("is-active", b.dataset.tab === id));

  renderMeus();
  renderAdmin(); // cuida de exibir/ocultar gate
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  const id = btn.dataset.tab;
  if (!id) return;
  showTab(id);
});

/* ===== Renderizações ===== */
function escapeHtml(str) {
  return (str ?? "").toString()
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function humanPeriodo(p) {
  if (p === "manha") return "Manhã";
  if (p === "tarde") return "Tarde";
  if (p === "dia_todo") return "Dia todo";
  return p;
}
function humanModo(m) {
  if (m === "sem_motorista") return "Sem motorista";
  if (m === "com_motorista") return "Com motorista";
  return m;
}
function humanCorrida(c) {
  if (c === "ida_volta") return "Ida e volta";
  if (c === "ida") return "Somente ida";
  if (c === "volta") return "Somente volta";
  return "";
}

function statusBadgeHtml(status, id = null, adminClickable = false) {
  const s = status || "pendente";
  const common = adminClickable ? ` type="button" class="badge js-toggle-status` : ` class="badge`;
  if (s === "realizado") {
    return adminClickable
      ? `<button${common} badge--done" data-id="${escapeHtml(id)}" data-status="realizado">Realizado</button>`
      : `<span class="badge badge--done">Realizado</span>`;
  }
  if (s === "nao_compareceu") {
    return adminClickable
      ? `<button${common} badge--missed" data-id="${escapeHtml(id)}" data-status="nao_compareceu">Não compareceu</button>`
      : `<span class="badge badge--missed">Não compareceu</span>`;
  }
  return adminClickable
    ? `<button${common} badge--warn" data-id="${escapeHtml(id)}" data-status="pendente">Pendente</button>`
    : `<span class="badge badge--warn">Pendente</span>`;
}

function cardHtml(b, { admin = false }) {
  const car = getCarById(b.veiculoId);
  const veic = car ? car.nome : b.veiculoId;
  const tipo = b.modoUso === "com_motorista" ? ` • ${humanCorrida(b.tipoCorrida)}` : "";
  const badges = `
    <div class="badges">
      ${statusBadgeHtml(b.status, b.id, admin)}
      <span class="badge badge--ok">${humanModo(b.modoUso)}${tipo}</span>
      <span class="badge">${humanPeriodo(b.periodo)}</span>
      <span class="badge">${escapeHtml(b.data)}</span>
    </div>
  `;

  const adminBtns = admin ? `
    <div class="row-actions">
      <button class="smallbtn js-done" data-id="${escapeHtml(b.id)}" ${b.status === "realizado" ? "disabled" : ""} type="button">Marcar como realizado</button>
      <button class="smallbtn js-pending" data-id="${escapeHtml(b.id)}" ${b.status !== "realizado" ? "disabled" : ""} type="button">Voltar para pendente</button>
      <button class="smallbtn js-missed" data-id="${escapeHtml(b.id)}" type="button">Marcar como não compareceu</button>
    </div>
  ` : "";

  return `
    <div class="item">
      <div class="t">${escapeHtml(b.nome)} • ${escapeHtml(veic)}</div>
      <div class="m"><b>CPF:</b> ${escapeHtml(b.cpf)} • <b>Telefone:</b> ${escapeHtml(b.telefone)}</div>
      <div class="m"><b>Data:</b> ${escapeHtml(b.data)} • <b>Período:</b> ${escapeHtml(b.periodo)}</div>
      <div class="m"><b>Protocolo:</b> ${escapeHtml(b.protocolo)}</div>
      ${b.observacao ? `<div class="m"><b>Destino:</b> ${escapeHtml(b.observacao)}</div>` : ""}
      ${badges}
      ${adminBtns}
    </div>
  `;
}

function renderMeus() {
  if (!els.listaMeus) return;
  const cpf = onlyDigits(els.cpfConsulta?.value || "");
  const bookings = loadBookings().slice().sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

  if (!cpf) {
    els.listaMeus.innerHTML = `<div class="item"><div class="m">Informe um CPF no topo para visualizar os agendamentos.</div></div>`;
    return;
  }
  const mine = bookings.filter(b => onlyDigits(b.cpf) === cpf);
  if (mine.length === 0) {
    els.listaMeus.innerHTML = `<div class="item"><div class="m">Nenhum agendamento encontrado para este CPF.</div></div>`;
    return;
  }
  els.listaMeus.innerHTML = mine.map(b => cardHtml(b, { admin: false })).join("");
}

function updateStatus(id, status) {
  const bookings = loadBookings();
  const idx = bookings.findIndex(b => b.id === id);
  if (idx === -1) return;
  bookings[idx].status = status;
  bookings[idx].updatedAt = new Date().toISOString();
  saveBookings(bookings);
  renderMeus();
  renderAdmin();
}

/* ===== Admin ===== */
function showAdminPane(which) {
  if (!adminAutenticado) return;
  if (!els.adminPaneHist || !els.adminPaneFrota) return;

  els.adminPaneHist.hidden = which !== "hist";
  els.adminPaneFrota.hidden = which !== "frota";

  Array.from(document.querySelectorAll(".admin-tab")).forEach(b => {
    b.classList.toggle("is-active", b.dataset.admintab === which);
  });

  if (which === "hist") renderAdmin();
  if (which === "frota") renderFrota();
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest(".admin-tab");
  if (!btn) return;
  showAdminPane(btn.dataset.admintab);
});

function renderAdmin() {
  if (!els.listaAdmin) return;

  if (!adminAutenticado) {
    els.listaAdmin.innerHTML = "";
    if (els.adminGate) els.adminGate.hidden = false;
    if (els.btnApagarTudo) els.btnApagarTudo.disabled = true;
    if (els.adminTabs) els.adminTabs.hidden = true;
    if (els.adminPaneHist) els.adminPaneHist.hidden = true;
    if (els.adminPaneFrota) els.adminPaneFrota.hidden = true;
    return;
  }

  if (els.adminGate) els.adminGate.hidden = true;
  if (els.btnApagarTudo) els.btnApagarTudo.disabled = false;
  if (els.adminTabs) els.adminTabs.hidden = false;
  if (els.adminPaneHist) els.adminPaneHist.hidden = false;

  const bookings = loadBookings().slice().sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  if (bookings.length === 0) {
    els.listaAdmin.innerHTML = `<div class="item"><div class="m">Nenhum agendamento no histórico.</div></div>`;
    return;
  }

  els.listaAdmin.innerHTML = bookings.map(b => cardHtml(b, { admin: true })).join("");

  document.querySelectorAll(".js-done").forEach(btn => {
    btn.addEventListener("click", () => updateStatus(btn.dataset.id, "realizado"));
  });
  document.querySelectorAll(".js-pending").forEach(btn => {
    btn.addEventListener("click", () => updateStatus(btn.dataset.id, "pendente"));
  });
  document.querySelectorAll(".js-missed").forEach(btn => {
    btn.addEventListener("click", () => updateStatus(btn.dataset.id, "nao_compareceu"));
  });
  document.querySelectorAll(".js-toggle-status").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const current = btn.dataset.status || "pendente";
      const next = current === "pendente" ? "realizado" : (current === "realizado" ? "nao_compareceu" : "pendente");
      updateStatus(id, next);
    });
  });
}

/* ===== Admin: Frota ===== */
function populateAdminCarSelect() {
  if (!els.carSelectAdmin) return;
  const frota = loadFrota();
  els.carSelectAdmin.innerHTML = `<option value="" selected disabled>Selecione</option>`;
  frota.forEach(v => {
    const opt = document.createElement("option");
    opt.value = v.id;
    opt.textContent = v.nome;
    els.carSelectAdmin.appendChild(opt);
  });
}

function removeCar(id) {
  const frota = loadFrota().filter(c => c.id !== id);
  saveFrota(frota);
  populateVehicles();
  populateAdminCarSelect();
  populateDatesForVehicle(els.veiculo?.value || "");
  renderFrota();
}

function removeDate(carId, dateIso) {
  const frota = loadFrota().map(c => {
    if (c.id !== carId) return c;
    return { ...c, datas: (c.datas || []).filter(d => d !== dateIso) };
  });
  saveFrota(frota);
  populateVehicles();
  populateAdminCarSelect();
  populateDatesForVehicle(els.veiculo?.value || "");
  renderFrota();
}

function renderFrota() {
  if (!adminAutenticado || !els.listaFrota) return;
  const frota = loadFrota().slice().sort((a, b) => (a.nome || "").localeCompare(b.nome || ""));
  populateAdminCarSelect();

  if (frota.length === 0) {
    els.listaFrota.innerHTML = `<div class="item"><div class="m">Nenhum veículo cadastrado.</div></div>`;
    return;
  }

  els.listaFrota.innerHTML = frota.map(c => {
    const dates = (c.datas || []).slice().sort();
    const datesHtml = dates.length ? dates.map(d => {
      const br = new Date(d + "T00:00:00").toLocaleDateString("pt-BR");
      return `<span class="badge">${br}
        <button class="smallbtn danger js-rm-date" data-car="${c.id}" data-date="${d}" type="button" title="Remover data">×</button>
      </span>`;
    }).join(" ") : `<span class="badge">Sem datas</span>`;

    return `
      <div class="item">
        <div class="t">${escapeHtml(c.nome)}</div>
        <div class="m"><b>ID:</b> ${escapeHtml(c.id)}</div>
        <div class="m" style="margin-top:8px;"><b>Datas:</b></div>
        <div class="badges">${datesHtml}</div>
        <div class="row-actions">
          <button class="smallbtn danger js-rm-car" data-id="${c.id}" type="button">Remover veículo</button>
        </div>
      </div>
    `;
  }).join("");

  document.querySelectorAll(".js-rm-car").forEach(b => {
    b.addEventListener("click", () => {
      const id = b.dataset.id;
      if (confirm("Remover este veículo da frota?")) removeCar(id);
    });
  });
  document.querySelectorAll(".js-rm-date").forEach(b => {
    b.addEventListener("click", () => {
      const car = b.dataset.car;
      const date = b.dataset.date;
      if (confirm("Remover esta data do veículo?")) removeDate(car, date);
    });
  });
}


/* ===== Calendário Admin (multi-seleção de datas) ===== */
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth(); // 0-11
let calSelected = new Set();

function fmtISO(y, m, d) {
  const mm = String(m + 1).padStart(2, "0");
  const dd = String(d).padStart(2, "0");
  return `${y}-${mm}-${dd}`;
}
function monthNamePT(m) {
  return ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"][m];
}
function syncSelectedToTextarea() {
  // Mantém um espelho das datas selecionadas no textarea opcional (#datesAdmin)
  // Assim o submit sempre enxerga as datas, mesmo se houver algum fallback.
  try {
    const ta = document.getElementById("datesAdmin");
    if (!ta) return;
    const list = Array.from(calSelected || []).sort();
    ta.value = list.join("\n");
  } catch { }
}

function renderCalSelectedBadges() {
  if (!els.calSelectedBadges) return;
  const list = Array.from(calSelected).sort();
  if (list.length === 0) {
    els.calSelectedBadges.innerHTML = `<span class="badge">Nenhuma</span>`;
    return;
  }
  els.calSelectedBadges.innerHTML = list.map(d => {
    const br = new Date(d + "T00:00:00").toLocaleDateString("pt-BR");
    return `<span class="badge">${br}</span>`;
  }).join(" ");
}
function renderCalendar() {
  if (!els.calGrid || !els.calTitle) return;
  const todayIso = new Date().toISOString().slice(0, 10);
  const first = new Date(calYear, calMonth, 1);
  const startDow = first.getDay(); // 0=dom
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

  els.calTitle.textContent = `${monthNamePT(calMonth)} ${calYear}`;
  els.calGrid.innerHTML = "";

  // empty slots
  for (let i = 0; i < startDow; i++) {
    const e = document.createElement("div");
    e.className = "cal__day is-off";
    e.style.visibility = "hidden";
    els.calGrid.appendChild(e);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = fmtISO(calYear, calMonth, d);
    const el = document.createElement("div");
    el.className = "cal__day";
    el.textContent = String(d);

    // disable past dates
    if (iso < todayIso) {
      el.classList.add("is-off");
    } else {
      el.addEventListener("click", () => {
        if (!adminAutenticado) return;
        if (!els.carSelectAdmin?.value) {
          alert("Selecione um veículo primeiro.");
          return;
        }
        if (calSelected.has(iso)) calSelected.delete(iso);
        else calSelected.add(iso);
        renderCalendar(); // refresh selection highlight
        renderCalSelectedBadges();
        syncSelectedToTextarea();
      });
    }

    const today = new Date().toISOString().slice(0, 10);
    if (iso === today) el.classList.add("is-today");
    if (calSelected.has(iso)) el.classList.add("is-selected");

    els.calGrid.appendChild(el);
  }
}

function initCalendarAdmin() {
  if (els.calPrev) els.calPrev.addEventListener("click", () => {
    calMonth -= 1;
    if (calMonth < 0) { calMonth = 11; calYear -= 1; }
    renderCalendar();
  });
  if (els.calNext) els.calNext.addEventListener("click", () => {
    calMonth += 1;
    if (calMonth > 11) { calMonth = 0; calYear += 1; }
    renderCalendar();
  });
  if (els.calClear) els.calClear.addEventListener("click", () => {
    calSelected = new Set();
    renderCalendar();
    renderCalSelectedBadges();
    syncSelectedToTextarea();
  });

  // limpar seleção ao trocar veículo no admin
  if (els.carSelectAdmin) {
    els.carSelectAdmin.addEventListener("change", () => {
      calSelected = new Set();
      renderCalSelectedBadges();
      renderCalendar();
      syncSelectedToTextarea();
    });
  }

  renderCalSelectedBadges();
  renderCalendar();
  syncSelectedToTextarea();
}

/* ===== Eventos ===== */
if (els.cpf) els.cpf.addEventListener("input", (e) => e.target.value = formatCpf(e.target.value));
if (els.telefone) els.telefone.addEventListener("input", (e) => e.target.value = formatTel(e.target.value));

if (els.cpfConsulta) {
  els.cpfConsulta.addEventListener("input", (e) => {
    e.target.value = formatCpf(e.target.value);
    renderMeus();
  });
}
if (els.btnLimparConsulta) {
  els.btnLimparConsulta.addEventListener("click", () => {
    if (els.cpfConsulta) els.cpfConsulta.value = "";
    renderMeus();
  });
}

if (els.funcionario) els.funcionario.addEventListener("change", () => { enforceRules(); setMessage(""); });
if (els.modoUso) els.modoUso.addEventListener("change", () => { enforceRules(); setMessage(""); });

if (els.veiculo) {
  els.veiculo.addEventListener("change", () => {
    populateDatesForVehicle(els.veiculo.value);
    setMessage("");
  });
}
if (els.data) {
  els.data.addEventListener("change", () => {
    if (els.data.value) {
      els.periodo.disabled = false;
      updatePeriodOptionsAvailability();
    } else {
      els.periodo.disabled = true;
      els.periodo.value = "";
    }
    setMessage("");
  });
}
if (els.periodo) {
  els.periodo.addEventListener("change", () => setMessage(""));
}

if (els.btnAdminEntrar) {
  els.btnAdminEntrar.addEventListener("click", () => {
    const entered = prompt("Senha do admin:");
    if (entered === null) return;
    if (entered === ADMIN_PASSWORD) {
      adminAutenticado = true;
      alert("Admin autenticado.");
      showAdminPane("hist");
    } else {
      adminAutenticado = false;
      alert("Senha incorreta.");
    }
    renderAdmin();
  });
}

if (els.btnApagarTudo) {
  els.btnApagarTudo.addEventListener("click", () => {
    if (!adminAutenticado) return;
    if (!confirm("Apagar TODO o histórico de agendamentos?")) return;
    try { storage.removeItem(STORAGE_KEY); } catch { }
    renderMeus();
    renderAdmin();
  });
}

/* Admin: adicionar veículo */
if (els.formAddCar) {
  els.formAddCar.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!adminAutenticado) return;

    const nome = (els.carNome?.value || "").trim();
    const codigoRaw = (els.carCodigo?.value || "").trim().toUpperCase(); // PR001
    if (!nome || !codigoRaw) {
      setHint(els.msgCar, "Preencha nome e código.", false);
      return;
    }

    const digits = onlyDigits(codigoRaw);
    const codigo = digits ? `PR${digits.padStart(3, "0")}` : codigoRaw.replace(/[^A-Z0-9]/g, "");
    const id = digits ? `pr-${digits.padStart(3, "0")}` : `pr-${codigo.toLowerCase()}`;

    const frota = loadFrota();
    if (frota.some(c => c.id === id) || frota.some(c => (c.nome || "").includes(codigo))) {
      setHint(els.msgCar, "Já existe um veículo com esse código.", false);
      return;
    }

    frota.push({ id, nome: `${nome} - ${codigo}`, datas: [] });
    saveFrota(frota);

    setHint(els.msgCar, "Veículo adicionado.", true);
    els.formAddCar.reset();

    populateVehicles();
    populateAdminCarSelect();
    renderFrota();
  });
}

/* Admin: adicionar datas (múltiplas) */
function parseDateList(text) {
  const raw = (text || "").trim();
  if (!raw) return [];
  const parts = raw.split(/[\s,;\n\r\t]+/).map(s => s.trim()).filter(Boolean);
  const isoRe = /^\d{4}-\d{2}-\d{2}$/;
  const out = [];
  for (const p of parts) {
    if (isoRe.test(p)) out.push(p);
  }
  return Array.from(new Set(out));
}

if (els.formAddDate) {
  els.formAddDate.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!adminAutenticado) return;

    const carId = els.carSelectAdmin?.value || "";
    const datesText = els.datesAdmin?.value || "";
    const dates = parseDateList(datesText);

    if (!carId || dates.length === 0) {
      setHint(els.msgDate, "Selecione o veículo e informe pelo menos uma data (YYYY-MM-DD).", false);
      return;
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const validFuture = dates.filter(d => d >= todayIso);
    if (validFuture.length === 0) {
      setHint(els.msgDate, "As datas devem ser hoje ou futuras.", false);
      return;
    }

    const frota = loadFrota().map(c => {
      if (c.id !== carId) return c;
      const set = new Set(c.datas || []);
      validFuture.forEach(d => set.add(d));
      return { ...c, datas: Array.from(set) };
    });
    saveFrota(frota);

    setHint(els.msgDate, `Datas adicionadas: ${validFuture.length}`, true);
    els.formAddDate.reset();
    try { calSelected = new Set(); renderCalendar(); renderCalSelectedBadges(); syncSelectedToTextarea(); } catch { }

    populateVehicles();
    populateDatesForVehicle(els.veiculo?.value || "");
    renderFrota();
  });
}

if (els.btnResetFrota) {
  els.btnResetFrota.addEventListener("click", () => {
    if (!adminAutenticado) return;
    if (!confirm("Restaurar frota padrão (não apaga agendamentos)?")) return;
    try { storage.removeItem(FLEET_KEY); } catch { }
    seedFrotaIfEmpty();
    populateVehicles();
    populateAdminCarSelect();
    populateDatesForVehicle(els.veiculo?.value || "");
    renderFrota();
  });
}

/* Submit agendamento */
function makeProtocol() {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const r = Math.random().toString(16).slice(2, 8).toUpperCase();
  return `PR-${y}${m}${d}-${r}`;
}

function hasConflict(bookings, veiculoId, data, periodo) {
  // dia_todo conflita com manha/tarde e vice versa
  return bookings.some(b => {
    if (b.veiculoId !== veiculoId || b.data !== data) return false;
    if ((b.status || "pendente") === "cancelado") return false;
    if (b.periodo === "dia_todo" || periodo === "dia_todo") {
      return true;
    }
    return b.periodo === periodo;
  });
}

if (els.form) {
  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    setMessage("");
    enforceRules();

    const payload = {
      id: crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()) + "-" + Math.random().toString(16).slice(2),
      nome: (els.nome?.value || "").trim(),
      cpf: (els.cpf?.value || "").trim(),
      telefone: (els.telefone?.value || "").trim(),
      funcionario: els.funcionario?.value || "",
      modoUso: els.modoUso?.value || "",
      tipoCorrida: (els.modoUso?.value === "com_motorista") ? (els.tipoCorrida?.value || "") : "",
      veiculoId: els.veiculo?.value || "",
      data: els.data?.value || "",
      periodo: els.periodo?.value || "",
      observacao: (els.observacao?.value || "").trim(),
      protocolo: makeProtocol(),
      status: "pendente",
      createdAt: new Date().toISOString()
    };

    const errs = [];
    if (!payload.nome) errs.push("Informe o nome.");
    if (onlyDigits(payload.cpf).length !== 11) errs.push("CPF inválido.");
    if (!payload.telefone) errs.push("Informe o telefone.");
    if (!payload.funcionario) errs.push("Selecione se é servidor.");
    if (!payload.modoUso) errs.push("Selecione a modalidade.");
    if (payload.funcionario === "nao" && payload.modoUso !== "com_motorista") errs.push("Somente servidor pode retirar sem motorista.");
    if (payload.modoUso === "com_motorista" && !payload.tipoCorrida) errs.push("Selecione o tipo de corrida.");
    if (!payload.veiculoId) errs.push("Selecione o veículo.");
    if (!payload.data) errs.push("Selecione a data.");
    if (!payload.periodo) errs.push("Selecione o período.");

    const car = getCarById(payload.veiculoId);
    if (!car) errs.push("Veículo inválido.");
    else if (!(car.datas || []).includes(payload.data)) errs.push("A data selecionada não está disponível para esse veículo.");

    const bookings = loadBookings();
    if (payload.veiculoId && payload.data && payload.periodo) {
      if (hasConflict(bookings, payload.veiculoId, payload.data, payload.periodo)) {
        errs.push("Conflito: já existe agendamento para este veículo na mesma data/período.");
      }
    }

    if (errs.length) {
      setMessage(errs.join(" "), "err");
      return;
    }

    bookings.push(payload);
    saveBookings(bookings);

    // atualiza consulta por CPF
    if (els.cpfConsulta) els.cpfConsulta.value = formatCpf(payload.cpf);

    setMessage(`Agendamento realizado com sucesso! Protocolo: ${payload.protocolo}`, "ok");

    // reset
    els.form.reset();
    if (els.data) {
      els.data.disabled = true;
      els.data.innerHTML = `<option value="" selected disabled>Selecione um veículo primeiro...</option>`;
    }
    if (els.periodo) {
      els.periodo.disabled = true;
      els.periodo.value = "";
      // re-habilita todas opções (para próximo uso)
      Array.from(els.periodo.options).forEach(o => { if (o.value) o.disabled = false; });
    }

    enforceRules();
    renderMeus();
    renderAdmin();

    showTab("tab-meus");
  });
}

/* ===== Init ===== */
seedFrotaIfEmpty();
populateVehicles();
populateDatesForVehicle("");
enforceRules();
renderMeus();
renderAdmin();
initCalendarAdmin();
showTab("tab-agendar");

try { if (els.year) els.year.textContent = new Date().getFullYear(); } catch { }

// Aviso se não estiver usando localStorage
try {
  if (storage !== localStorage) {
    console.warn("Armazenamento persistente indisponível. Usando fallback (sessão/memória).");
  }
} catch { }
