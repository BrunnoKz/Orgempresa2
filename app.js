const STORAGE_KEY = "chantier_manager_pro_v1";

const statusColors = {
  "Devis enviado": "orange",
  "Aprovado": "blue",
  "Agendado": "blue",
  "Em andamento": "blue",
  "Pausado": "orange",
  "Finalizado": "gray",
  "Faturado": "orange",
  "Pago": "green",
  "Cancelado": "red"
};

const taskStatuses = ["A fazer", "Em andamento", "Bloqueado", "Feito"];

const stateTemplate = {
  clientes: [],
  chantiers: [],
  pagamentos: [],
  gastos: [],
  tarefas: []
};

let state = loadState();
let currentView = "dashboard";
let calendarDate = new Date();
let editing = null;

const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));

document.addEventListener("DOMContentLoaded", () => {
  bindNavigation();
  bindButtons();
  renderAll();
  registerServiceWorker();
});

function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(stateTemplate);
    return { ...structuredClone(stateTemplate), ...JSON.parse(raw) };
  } catch {
    return structuredClone(stateTemplate);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  const now = new Date();
  $("#lastSaved").textContent = `Salvo ${now.toLocaleTimeString("pt-BE", { hour: "2-digit", minute: "2-digit" })}`;
}

function formatCurrency(value) {
  const n = Number(value || 0);
  return n.toLocaleString("fr-BE", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });
}

function parseNumber(value) {
  if (value === null || value === undefined || value === "") return 0;
  return Number(String(value).replace(",", ".")) || 0;
}

function formatDate(dateStr) {
  if (!dateStr) return "—";
  const date = new Date(dateStr + "T00:00:00");
  return date.toLocaleDateString("pt-BE", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[char]));
}

function bindNavigation() {
  $$(".nav-btn").forEach(btn => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  $$("[data-switch]").forEach(btn => {
    btn.addEventListener("click", () => switchView(btn.dataset.switch));
  });

  $("#menuBtn").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
}

function switchView(view) {
  currentView = view;
  $$(".view").forEach(el => el.classList.toggle("active", el.id === view));
  $$(".nav-btn").forEach(btn => btn.classList.toggle("active", btn.dataset.view === view));
  $("#sidebar").classList.remove("open");

  const titles = {
    dashboard: ["Dashboard", "Resumo rápido da sua empresa e dos seus chantiers."],
    calendar: ["Calendário", "Planeje datas de início, finalização, visitas e organização semanal."],
    chantiers: ["Chantiers", "Controle cada obra com valores, status, pagamentos e gastos."],
    clients: ["Clientes", "Histórico dos seus clientes particulares e B2B."],
    finance: ["Financeiro", "Entradas, saídas, parcelas, gastos e lucro."],
    tasks: ["Tarefas", "Acompanhe o que falta fazer em cada chantier."],
    reports: ["Relatórios", "Análise financeira e backup dos seus dados."]
  };

  $("#pageTitle").textContent = titles[view][0];
  $("#pageSubtitle").textContent = titles[view][1];
  renderAll();
}

function bindButtons() {
  $("#quickChantierBtn").addEventListener("click", () => openChantierModal());
  $("#addChantierBtn").addEventListener("click", () => openChantierModal());
  $("#addClientBtn").addEventListener("click", () => openClientModal());
  $("#addPaymentBtn").addEventListener("click", () => openPaymentModal());
  $("#addExpenseBtn").addEventListener("click", () => openExpenseModal());
  $("#addTaskBtn").addEventListener("click", () => openTaskModal());
  $("#closeModal").addEventListener("click", closeModal);
  $("#modalBackdrop").addEventListener("click", event => {
    if (event.target.id === "modalBackdrop") closeModal();
  });

  $("#prevMonth").addEventListener("click", () => {
    calendarDate.setMonth(calendarDate.getMonth() - 1);
    renderCalendar();
  });
  $("#nextMonth").addEventListener("click", () => {
    calendarDate.setMonth(calendarDate.getMonth() + 1);
    renderCalendar();
  });

  $("#chantierSearch").addEventListener("input", renderChantiers);
  $("#statusFilter").addEventListener("change", renderChantiers);

  $("#exportJsonBtn").addEventListener("click", exportJson);
  $("#exportCsvBtn").addEventListener("click", exportCsv);
  $("#importJsonInput").addEventListener("change", importJson);
  $("#clearDataBtn").addEventListener("click", clearData);
  $("#seedBtn").addEventListener("click", seedData);
}

function renderAll() {
  renderDashboard();
  renderCalendar();
  renderChantiers();
  renderClients();
  renderFinance();
  renderTasks();
  renderReports();
}

function getClient(id) {
  return state.clientes.find(c => c.id === id);
}

function getChantier(id) {
  return state.chantiers.find(c => c.id === id);
}

function paymentsForChantier(id) {
  return state.pagamentos.filter(p => p.chantierId === id);
}

function expensesForChantier(id) {
  return state.gastos.filter(g => g.chantierId === id);
}

function chantierTotals(chantier) {
  const recebido = paymentsForChantier(chantier.id).reduce((sum, p) => sum + parseNumber(p.valor), 0);
  const gastos = expensesForChantier(chantier.id).reduce((sum, g) => sum + parseNumber(g.valorComIva || g.valorSemIva), 0);
  const combinado = parseNumber(chantier.valorCombinado);
  return {
    combinado,
    recebido,
    gastos,
    pendente: Math.max(combinado - recebido, 0),
    lucroAtual: recebido - gastos,
    lucroPrevisto: combinado - gastos
  };
}

function renderDashboard() {
  const totals = state.chantiers.reduce((acc, chantier) => {
    const t = chantierTotals(chantier);
    acc.combinado += t.combinado;
    acc.recebido += t.recebido;
    acc.gastos += t.gastos;
    acc.pendente += t.pendente;
    acc.lucroPrevisto += t.lucroPrevisto;
    if (["Agendado", "Em andamento", "Aprovado"].includes(chantier.status)) acc.ativos++;
    return acc;
  }, { combinado: 0, recebido: 0, gastos: 0, pendente: 0, lucroPrevisto: 0, ativos: 0 });

  $("#metricTotalContract").textContent = formatCurrency(totals.combinado);
  $("#metricReceived").textContent = formatCurrency(totals.recebido);
  $("#metricExpenses").textContent = formatCurrency(totals.gastos);
  $("#metricProfit").textContent = formatCurrency(totals.lucroPrevisto);
  $("#metricPending").textContent = formatCurrency(totals.pendente);
  $("#metricActive").textContent = totals.ativos;

  const todayStr = toInputDate(new Date());
  const upcoming = [...state.chantiers]
    .filter(c => c.dataInicio && c.dataInicio >= todayStr && c.status !== "Cancelado")
    .sort((a, b) => a.dataInicio.localeCompare(b.dataInicio))
    .slice(0, 5);

  $("#upcomingList").innerHTML = upcoming.length ? upcoming.map(c => {
    const client = getClient(c.clienteId);
    return `<div class="list-item">
      <strong>${escapeHtml(c.nome)}</strong>
      <span class="list-meta">${formatDate(c.dataInicio)} até ${formatDate(c.dataFim)} · ${escapeHtml(client?.nome || "Sem cliente")}</span>
      <span class="badge ${statusColors[c.status] || "gray"}">${escapeHtml(c.status || "Sem status")}</span>
    </div>`;
  }).join("") : `<div class="empty">Nenhum chantier futuro cadastrado.</div>`;

  const pendings = state.chantiers
    .map(c => ({ c, totals: chantierTotals(c), client: getClient(c.clienteId) }))
    .filter(item => item.totals.pendente > 0 && item.c.status !== "Cancelado")
    .sort((a, b) => b.totals.pendente - a.totals.pendente)
    .slice(0, 5);

  $("#pendingList").innerHTML = pendings.length ? pendings.map(item => `
    <div class="list-item">
      <strong>${escapeHtml(item.c.nome)}</strong>
      <span class="list-meta">${escapeHtml(item.client?.nome || "Sem cliente")} · Falta receber ${formatCurrency(item.totals.pendente)}</span>
      <span class="badge orange">Pendente</span>
    </div>
  `).join("") : `<div class="empty">Nenhum pagamento pendente.</div>`;
}

function renderCalendar() {
  const monthLabel = calendarDate.toLocaleDateString("pt-BE", { month: "long", year: "numeric" });
  $("#monthLabel").textContent = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);

  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const start = new Date(firstDay);
  const dayOfWeek = (firstDay.getDay() + 6) % 7;
  start.setDate(firstDay.getDate() - dayOfWeek);

  const today = toInputDate(new Date());
  const html = [];

  for (let i = 0; i < 42; i++) {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    const dayStr = toInputDate(day);
    const outside = day.getMonth() !== month;
    const events = chantiersOnDate(dayStr);
    html.push(`<div class="day ${outside ? "outside" : ""} ${dayStr === today ? "today" : ""}">
      <div class="day-number">${day.getDate()}</div>
      <div class="day-events">
        ${events.slice(0, 3).map(c => `<div class="day-event" title="${escapeHtml(c.nome)}">${escapeHtml(c.nome)}</div>`).join("")}
        ${events.length > 3 ? `<div class="day-event">+${events.length - 3} mais</div>` : ""}
      </div>
    </div>`);
  }

  $("#calendarGrid").innerHTML = html.join("");
}

function chantiersOnDate(dayStr) {
  return state.chantiers.filter(c => {
    if (!c.dataInicio) return false;
    const start = c.dataInicio;
    const end = c.dataFim || c.dataInicio;
    return dayStr >= start && dayStr <= end && c.status !== "Cancelado";
  });
}

function renderChantiers() {
  const search = ($("#chantierSearch")?.value || "").toLowerCase();
  const status = $("#statusFilter")?.value || "";

  const rows = state.chantiers
    .filter(c => {
      const client = getClient(c.clienteId);
      const haystack = `${c.nome} ${client?.nome || ""} ${c.endereco || ""} ${c.tipoServico || ""}`.toLowerCase();
      return (!search || haystack.includes(search)) && (!status || c.status === status);
    })
    .sort((a, b) => (b.dataInicio || "").localeCompare(a.dataInicio || ""))
    .map(c => {
      const client = getClient(c.clienteId);
      const t = chantierTotals(c);
      return `<tr>
        <td><strong>${escapeHtml(c.nome)}</strong><br><span class="muted">${escapeHtml(c.tipoServico || "")}</span></td>
        <td>${escapeHtml(client?.nome || "Sem cliente")}</td>
        <td>${formatDate(c.dataInicio)}<br><span class="muted">até ${formatDate(c.dataFim)}</span></td>
        <td><span class="badge ${statusColors[c.status] || "gray"}">${escapeHtml(c.status || "Sem status")}</span></td>
        <td>${formatCurrency(t.combinado)}</td>
        <td>${formatCurrency(t.recebido)}</td>
        <td>${formatCurrency(t.gastos)}</td>
        <td><strong>${formatCurrency(t.lucroPrevisto)}</strong></td>
        <td>
          <div class="action-row">
            <button class="link-btn" onclick="openChantierModal('${c.id}')">Editar</button>
            <button class="link-btn danger" onclick="deleteItem('chantiers','${c.id}')">Apagar</button>
          </div>
        </td>
      </tr>`;
    });

  $("#chantiersTable").innerHTML = rows.length ? rows.join("") : `<tr><td colspan="9"><div class="empty">Nenhum chantier cadastrado.</div></td></tr>`;
}

function renderClients() {
  $("#clientsGrid").innerHTML = state.clientes.length ? state.clientes.map(client => {
    const chantiers = state.chantiers.filter(c => c.clienteId === client.id);
    const totals = chantiers.reduce((acc, c) => {
      const t = chantierTotals(c);
      acc.combinado += t.combinado;
      acc.recebido += t.recebido;
      acc.pendente += t.pendente;
      return acc;
    }, { combinado: 0, recebido: 0, pendente: 0 });

    return `<article class="client-card">
      <h3>${escapeHtml(client.nome)}</h3>
      <p><strong>${escapeHtml(client.tipo || "Particular")}</strong>${client.tva ? ` · TVA ${escapeHtml(client.tva)}` : ""}</p>
      <p>${escapeHtml(client.telefone || "Sem telefone")}</p>
      <p>${escapeHtml(client.email || "Sem e-mail")}</p>
      <p>${escapeHtml(client.endereco || "Sem endereço")}</p>
      <div class="action-row">
        <span class="badge blue">${chantiers.length} chantier(s)</span>
        <span class="badge green">${formatCurrency(totals.recebido)} recebido</span>
        <span class="badge orange">${formatCurrency(totals.pendente)} pendente</span>
      </div>
      <div class="action-row">
        <button class="link-btn" onclick="openClientModal('${client.id}')">Editar</button>
        <button class="link-btn danger" onclick="deleteItem('clientes','${client.id}')">Apagar</button>
      </div>
    </article>`;
  }).join("") : `<div class="empty">Nenhum cliente cadastrado.</div>`;
}

function renderFinance() {
  const payments = [...state.pagamentos].sort((a, b) => (b.data || "").localeCompare(a.data || ""));
  $("#paymentsList").innerHTML = payments.length ? payments.map(p => {
    const chantier = getChantier(p.chantierId);
    const client = getClient(chantier?.clienteId);
    return `<div class="list-item">
      <strong>${formatCurrency(p.valor)} · ${escapeHtml(p.parcela || "Pagamento")}</strong>
      <span class="list-meta">${formatDate(p.data)} · ${escapeHtml(chantier?.nome || "Chantier apagado")} · ${escapeHtml(client?.nome || "")}</span>
      <span class="list-meta">${escapeHtml(p.metodo || "Método não informado")} ${p.referencia ? "· Ref: " + escapeHtml(p.referencia) : ""}</span>
      <div class="action-row">
        <button class="link-btn" onclick="openPaymentModal('${p.id}')">Editar</button>
        <button class="link-btn danger" onclick="deleteItem('pagamentos','${p.id}')">Apagar</button>
      </div>
    </div>`;
  }).join("") : `<div class="empty">Nenhum pagamento registrado.</div>`;

  const expenses = [...state.gastos].sort((a, b) => (b.data || "").localeCompare(a.data || ""));
  $("#expensesList").innerHTML = expenses.length ? expenses.map(g => {
    const chantier = getChantier(g.chantierId);
    const value = parseNumber(g.valorComIva || g.valorSemIva);
    return `<div class="list-item">
      <strong>${formatCurrency(value)} · ${escapeHtml(g.categoria || "Gasto")}</strong>
      <span class="list-meta">${formatDate(g.data)} · ${escapeHtml(chantier?.nome || "Chantier apagado")}</span>
      <span class="list-meta">${escapeHtml(g.descricao || "")} ${g.fornecedor ? "· " + escapeHtml(g.fornecedor) : ""}</span>
      <div class="action-row">
        <button class="link-btn" onclick="openExpenseModal('${g.id}')">Editar</button>
        <button class="link-btn danger" onclick="deleteItem('gastos','${g.id}')">Apagar</button>
      </div>
    </div>`;
  }).join("") : `<div class="empty">Nenhum gasto registrado.</div>`;
}

function renderTasks() {
  const columns = taskStatuses.map(status => {
    const tasks = state.tarefas.filter(t => t.status === status);
    return `<div class="kanban-col">
      <h3>${status}</h3>
      ${tasks.length ? tasks.map(task => {
        const chantier = getChantier(task.chantierId);
        return `<div class="task-card">
          <strong>${escapeHtml(task.titulo)}</strong>
          <p class="list-meta">${escapeHtml(chantier?.nome || "Sem chantier")} · ${formatDate(task.dataPrevista)}</p>
          <p class="list-meta">${escapeHtml(task.prioridade || "Prioridade normal")}</p>
          <div class="action-row">
            <button class="link-btn" onclick="openTaskModal('${task.id}')">Editar</button>
            <button class="link-btn danger" onclick="deleteItem('tarefas','${task.id}')">Apagar</button>
          </div>
        </div>`;
      }).join("") : `<div class="empty">Sem tarefas.</div>`}
    </div>`;
  }).join("");

  $("#tasksBoard").innerHTML = columns;
}

function renderReports() {
  const rows = state.chantiers.map(c => {
    const client = getClient(c.clienteId);
    const t = chantierTotals(c);
    const margin = t.combinado ? (t.lucroPrevisto / t.combinado) * 100 : 0;
    return `<tr>
      <td><strong>${escapeHtml(c.nome)}</strong><br><span class="muted">${escapeHtml(client?.nome || "")}</span></td>
      <td>${formatCurrency(t.combinado)}</td>
      <td>${formatCurrency(t.recebido)}</td>
      <td>${formatCurrency(t.pendente)}</td>
      <td>${formatCurrency(t.gastos)}</td>
      <td><strong>${formatCurrency(t.lucroPrevisto)}</strong></td>
      <td>${margin.toFixed(1)}%</td>
    </tr>`;
  }).join("");

  $("#reportTableWrap").innerHTML = `<table class="table">
    <thead>
      <tr>
        <th>Chantier</th>
        <th>Combinado</th>
        <th>Recebido</th>
        <th>Pendente</th>
        <th>Gastos</th>
        <th>Lucro previsto</th>
        <th>Margem</th>
      </tr>
    </thead>
    <tbody>${rows || `<tr><td colspan="7"><div class="empty">Sem dados para relatório.</div></td></tr>`}</tbody>
  </table>`;
}

function openModal(title, fields, onSubmit, initialData = {}) {
  editing = initialData.id || null;
  $("#modalTitle").textContent = title;
  const form = $("#modalForm");

  form.innerHTML = fields.map(fieldHtml).join("") + `
    <div class="form-actions">
      <button type="button" class="btn ghost" id="cancelForm">Cancelar</button>
      <button type="submit" class="btn primary">Salvar</button>
    </div>`;

  fields.forEach(field => {
    const el = form.elements[field.name];
    if (!el) return;
    if (field.type === "checkbox") el.checked = !!initialData[field.name];
    else el.value = initialData[field.name] ?? field.default ?? "";
  });

  $("#cancelForm").addEventListener("click", closeModal);
  form.onsubmit = event => {
    event.preventDefault();
    const data = {};
    fields.forEach(field => {
      const el = form.elements[field.name];
      if (!el) return;
      data[field.name] = field.type === "number" ? parseNumber(el.value) : el.value;
    });
    onSubmit(data, initialData.id);
    saveState();
    closeModal();
    renderAll();
    toast("Salvo com sucesso.");
  };

  $("#modalBackdrop").classList.add("show");
  $("#modalBackdrop").setAttribute("aria-hidden", "false");
  setTimeout(() => form.querySelector("input, select, textarea")?.focus(), 60);
}

function closeModal() {
  $("#modalBackdrop").classList.remove("show");
  $("#modalBackdrop").setAttribute("aria-hidden", "true");
  $("#modalForm").innerHTML = "";
  editing = null;
}

function fieldHtml(field) {
  const full = field.full ? "full" : "";
  const label = escapeHtml(field.label);
  const required = field.required ? "required" : "";

  if (field.type === "select") {
    return `<label class="${full}">${label}
      <select class="input" name="${field.name}" ${required}>
        ${(field.options || []).map(opt => {
          const value = typeof opt === "string" ? opt : opt.value;
          const text = typeof opt === "string" ? opt : opt.text;
          return `<option value="${escapeHtml(value)}">${escapeHtml(text)}</option>`;
        }).join("")}
      </select>
    </label>`;
  }

  if (field.type === "textarea") {
    return `<label class="${full}">${label}<textarea name="${field.name}" ${required}></textarea></label>`;
  }

  return `<label class="${full}">${label}<input class="input" name="${field.name}" type="${field.type || "text"}" ${required}></label>`;
}

function clientOptions() {
  return [{ value: "", text: "Sem cliente" }, ...state.clientes.map(c => ({ value: c.id, text: c.nome }))];
}

function chantierOptions() {
  return [{ value: "", text: "Escolher chantier" }, ...state.chantiers.map(c => ({ value: c.id, text: c.nome }))];
}

function openClientModal(id = null) {
  const client = id ? getClient(id) : {};
  openModal(id ? "Editar cliente" : "Novo cliente", [
    { name: "nome", label: "Nome do cliente", required: true },
    { name: "tipo", label: "Tipo", type: "select", options: ["Particular", "Empresa B2B"], default: "Particular" },
    { name: "telefone", label: "Telefone" },
    { name: "email", label: "E-mail", type: "email" },
    { name: "endereco", label: "Endereço", full: true },
    { name: "tva", label: "Número TVA / BTW" },
    { name: "observacoes", label: "Observações", type: "textarea", full: true }
  ], (data, editId) => {
    if (editId) Object.assign(getClient(editId), data);
    else state.clientes.push({ id: uid("cli"), ...data });
  }, client || {});
}

function openChantierModal(id = null) {
  const chantier = id ? getChantier(id) : {};
  openModal(id ? "Editar chantier" : "Novo chantier", [
    { name: "nome", label: "Nome do chantier", required: true },
    { name: "clienteId", label: "Cliente", type: "select", options: clientOptions() },
    { name: "endereco", label: "Endereço da obra", full: true },
    { name: "tipoServico", label: "Tipo de serviço", type: "select", options: ["Elétrica", "Renovação", "Gyproc", "Pintura", "Plafonnage", "Parquet", "Fachada", "Outro"], default: "Elétrica" },
    { name: "status", label: "Status", type: "select", options: ["Devis enviado", "Aprovado", "Agendado", "Em andamento", "Pausado", "Finalizado", "Faturado", "Pago", "Cancelado"], default: "Agendado" },
    { name: "dataInicio", label: "Data início", type: "date" },
    { name: "dataFim", label: "Data fim prevista", type: "date" },
    { name: "valorCombinado", label: "Valor combinado sem IVA", type: "number" },
    { name: "prioridade", label: "Prioridade", type: "select", options: ["Baixa", "Média", "Alta", "Urgente"], default: "Média" },
    { name: "observacoes", label: "Observações", type: "textarea", full: true }
  ], (data, editId) => {
    if (editId) Object.assign(getChantier(editId), data);
    else state.chantiers.push({ id: uid("cha"), ...data });
  }, chantier || {});
}

function openPaymentModal(id = null) {
  const payment = id ? state.pagamentos.find(p => p.id === id) : {};
  openModal(id ? "Editar pagamento" : "Novo pagamento recebido", [
    { name: "chantierId", label: "Chantier", type: "select", options: chantierOptions(), required: true },
    { name: "data", label: "Data do pagamento", type: "date", default: toInputDate(new Date()) },
    { name: "valor", label: "Valor recebido", type: "number", required: true },
    { name: "parcela", label: "Parcela", type: "select", options: ["Sinal", "1ª parcela 40%", "2ª parcela 40%", "Final 20%", "Pagamento extra", "Pagamento total"], default: "1ª parcela 40%" },
    { name: "metodo", label: "Método", type: "select", options: ["Transferência", "Dinheiro", "Cartão", "Outro"], default: "Transferência" },
    { name: "referencia", label: "Referência bancária" },
    { name: "observacoes", label: "Observações", type: "textarea", full: true }
  ], (data, editId) => {
    if (editId) Object.assign(state.pagamentos.find(p => p.id === editId), data);
    else state.pagamentos.push({ id: uid("pag"), ...data });
  }, payment || {});
}

function openExpenseModal(id = null) {
  const expense = id ? state.gastos.find(g => g.id === id) : {};
  openModal(id ? "Editar gasto" : "Novo gasto", [
    { name: "chantierId", label: "Chantier", type: "select", options: chantierOptions(), required: true },
    { name: "data", label: "Data do gasto", type: "date", default: toInputDate(new Date()) },
    { name: "categoria", label: "Categoria", type: "select", options: ["Material elétrico", "Cabos", "Disjuntores", "Tomadas", "Aparelhagem", "Ferramentas", "Combustível", "Estacionamento", "Mão de obra", "Aluguel de máquina", "Transporte", "Outros"], default: "Material elétrico" },
    { name: "descricao", label: "Descrição" },
    { name: "fornecedor", label: "Fornecedor" },
    { name: "valorSemIva", label: "Valor sem IVA", type: "number" },
    { name: "valorComIva", label: "Valor com IVA", type: "number" },
    { name: "formaPagamento", label: "Forma de pagamento", type: "select", options: ["Cartão", "Dinheiro", "Transferência", "Outro"], default: "Cartão" },
    { name: "observacoes", label: "Observações", type: "textarea", full: true }
  ], (data, editId) => {
    if (!data.valorComIva && data.valorSemIva) data.valorComIva = Number((data.valorSemIva * 1.21).toFixed(2));
    if (editId) Object.assign(state.gastos.find(g => g.id === editId), data);
    else state.gastos.push({ id: uid("gas"), ...data });
  }, expense || {});
}

function openTaskModal(id = null) {
  const task = id ? state.tarefas.find(t => t.id === id) : {};
  openModal(id ? "Editar tarefa" : "Nova tarefa", [
    { name: "chantierId", label: "Chantier", type: "select", options: chantierOptions() },
    { name: "titulo", label: "Tarefa", required: true },
    { name: "dataPrevista", label: "Data prevista", type: "date" },
    { name: "status", label: "Status", type: "select", options: taskStatuses, default: "A fazer" },
    { name: "prioridade", label: "Prioridade", type: "select", options: ["Baixa", "Média", "Alta", "Urgente"], default: "Média" },
    { name: "observacoes", label: "Observações", type: "textarea", full: true }
  ], (data, editId) => {
    if (editId) Object.assign(state.tarefas.find(t => t.id === editId), data);
    else state.tarefas.push({ id: uid("tar"), ...data });
  }, task || {});
}

function deleteItem(collection, id) {
  const labels = {
    clientes: "cliente",
    chantiers: "chantier",
    pagamentos: "pagamento",
    gastos: "gasto",
    tarefas: "tarefa"
  };
  if (!confirm(`Apagar este ${labels[collection]}?`)) return;

  state[collection] = state[collection].filter(item => item.id !== id);

  if (collection === "clientes") {
    state.chantiers.forEach(c => { if (c.clienteId === id) c.clienteId = ""; });
  }

  if (collection === "chantiers") {
    state.pagamentos = state.pagamentos.filter(p => p.chantierId !== id);
    state.gastos = state.gastos.filter(g => g.chantierId !== id);
    state.tarefas = state.tarefas.filter(t => t.chantierId !== id);
  }

  saveState();
  renderAll();
  toast("Apagado.");
}

function exportJson() {
  downloadFile("chantier-manager-backup.json", JSON.stringify(state, null, 2), "application/json");
}

function exportCsv() {
  const header = ["Chantier", "Cliente", "Status", "Data inicio", "Data fim", "Valor combinado", "Recebido", "Pendente", "Gastos", "Lucro previsto"];
  const rows = state.chantiers.map(c => {
    const client = getClient(c.clienteId);
    const t = chantierTotals(c);
    return [
      c.nome,
      client?.nome || "",
      c.status || "",
      c.dataInicio || "",
      c.dataFim || "",
      t.combinado,
      t.recebido,
      t.pendente,
      t.gastos,
      t.lucroPrevisto
    ];
  });

  const csv = [header, ...rows].map(row => row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
  downloadFile("relatorio-chantiers.csv", csv, "text/csv;charset=utf-8");
}

function importJson(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      state = { ...structuredClone(stateTemplate), ...data };
      saveState();
      renderAll();
      toast("Backup importado.");
    } catch {
      alert("Arquivo inválido.");
    }
  };
  reader.readAsText(file);
  event.target.value = "";
}

function clearData() {
  if (!confirm("Tem certeza que deseja apagar todos os dados?")) return;
  state = structuredClone(stateTemplate);
  saveState();
  renderAll();
  toast("Todos os dados foram apagados.");
}

function seedData() {
  if (state.chantiers.length && !confirm("Adicionar dados exemplo junto com seus dados atuais?")) return;

  const cli1 = { id: uid("cli"), nome: "Isabel", tipo: "Particular", telefone: "+32 000 00 00 00", email: "", endereco: "Bruxelles", tva: "", observacoes: "Cliente para instalação elétrica completa." };
  const cli2 = { id: uid("cli"), nome: "Empresa Renov B2B", tipo: "Empresa B2B", telefone: "", email: "info@empresa.be", endereco: "Anderlecht", tva: "BE 0000.000.000", observacoes: "" };
  state.clientes.push(cli1, cli2);

  const today = new Date();
  const start1 = addDays(today, 5);
  const end1 = addDays(today, 15);
  const start2 = addDays(today, 20);
  const end2 = addDays(today, 23);

  const cha1 = { id: uid("cha"), nome: "Apartamento Isabel", clienteId: cli1.id, endereco: "Bruxelles", tipoServico: "Elétrica", status: "Em andamento", dataInicio: toInputDate(start1), dataFim: toInputDate(end1), valorCombinado: 18475, prioridade: "Alta", observacoes: "Instalação completa RGIE, quadro ABB, Niko preta e automação." };
  const cha2 = { id: uid("cha"), nome: "Trabalho de elétrica B2B", clienteId: cli2.id, endereco: "Anderlecht", tipoServico: "Elétrica", status: "Agendado", dataInicio: toInputDate(start2), dataFim: toInputDate(end2), valorCombinado: 10500, prioridade: "Média", observacoes: "Pagamento 40/40/20 sem IVA." };
  state.chantiers.push(cha1, cha2);

  state.pagamentos.push(
    { id: uid("pag"), chantierId: cha1.id, data: toInputDate(today), valor: 7390, parcela: "1ª parcela 40%", metodo: "Transferência", referencia: "Apartamento Isabel - 1 parcela", observacoes: "" },
    { id: uid("pag"), chantierId: cha2.id, data: toInputDate(today), valor: 4200, parcela: "1ª parcela 40%", metodo: "Transferência", referencia: "Trabalho eletrica - 1 parcela", observacoes: "" }
  );

  state.gastos.push(
    { id: uid("gas"), chantierId: cha1.id, data: toInputDate(today), categoria: "Material elétrico", descricao: "Cabos, disjuntores, tomadas Niko", fornecedor: "Rexel", valorSemIva: 3200, valorComIva: 3872, formaPagamento: "Cartão", observacoes: "" },
    { id: uid("gas"), chantierId: cha1.id, data: toInputDate(today), categoria: "Outros", descricao: "Automação Sonoff", fornecedor: "Fornecedor online", valorSemIva: 1500, valorComIva: 1815, formaPagamento: "Cartão", observacoes: "" },
    { id: uid("gas"), chantierId: cha2.id, data: toInputDate(today), categoria: "Combustível", descricao: "Deslocamento", fornecedor: "Total", valorSemIva: 80, valorComIva: 96.8, formaPagamento: "Cartão", observacoes: "" }
  );

  state.tarefas.push(
    { id: uid("tar"), chantierId: cha1.id, titulo: "Comprar material elétrico", dataPrevista: toInputDate(addDays(today, 2)), status: "Feito", prioridade: "Alta", observacoes: "" },
    { id: uid("tar"), chantierId: cha1.id, titulo: "Passar cabos da cozinha", dataPrevista: toInputDate(addDays(today, 6)), status: "Em andamento", prioridade: "Alta", observacoes: "" },
    { id: uid("tar"), chantierId: cha2.id, titulo: "Enviar referência da primeira parcela", dataPrevista: toInputDate(addDays(today, 18)), status: "A fazer", prioridade: "Média", observacoes: "" }
  );

  saveState();
  renderAll();
  toast("Dados exemplo adicionados.");
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function addDays(date, amount) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + amount);
  return copy;
}

function toInputDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 2200);
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("service-worker.js").catch(() => {});
  }
}

// Expose functions for inline action buttons.
window.openChantierModal = openChantierModal;
window.openClientModal = openClientModal;
window.openPaymentModal = openPaymentModal;
window.openExpenseModal = openExpenseModal;
window.openTaskModal = openTaskModal;
window.deleteItem = deleteItem;
