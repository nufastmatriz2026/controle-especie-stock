// Controle de dinheiro em espécie — Stock Pneus (interface Dashboard Dark Pro)
// Chave PÚBLICA (publishable) do Supabase: feita para ficar na página. Os dados são protegidos
// pelo login e pelas regras de acesso (Row Level Security) no banco.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://fopvsmmhkhxelwywgeav.supabase.co";
const SUPABASE_KEY = "sb_publishable_FWAauAo08LJNTtPGdYbZAw_8ax0yoqW";
const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

const CATEGORIAS = {
  entrada: ["Venda em dinheiro", "Suprimento de caixa", "Outros"],
  saida: ["Depósito no banco", "Sangria", "Despesa", "Vale", "Outros"],
};
const PAPEIS = { admin: "Administrador", loja: "Loja", leitura: "Consulta" };
const CORES = ["#338ced", "#00a8a8", "#9887ef", "#d28e05"];
const TITULOS = { painel: "Painel", lancamentos: "Lançamentos", conferencia: "Conferência do caixa", relatorios: "Resumo mensal", config: "Configurações" };

// ---------------- utilidades ----------------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const numBR = (n) => Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const curto = (n) => { const v = Math.abs(n); const s = n < 0 ? "-" : "";
  return v >= 1e6 ? `${s}${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi` : v >= 1e3 ? `${s}${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : `${s}${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`; };
const dataBR = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const diaMes = (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
const dataHoraBR = (ts) => (ts ? new Date(ts).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "");
const horaBR = (ts) => (ts ? new Date(ts).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }) : "");
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const somaDias = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const inicioMes = () => hoje().slice(0, 8) + "01";
function lerValor(txt) {
  let t = String(txt ?? "").trim().replace(/[R$\s]/g, "");
  if (!t) return NaN;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}
const svgEl = (tag, attrs = {}, pai) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (pai) pai.appendChild(e); return e; };

let eu = null, lojas = [], nomesUsuarios = {}, lancAtuais = [];
const corLoja = (id) => CORES[Math.max(0, lojas.findIndex((l) => l.id === id)) % CORES.length];
const nomeLoja = (id) => lojas.find((l) => l.id === id)?.nome ?? id;
const podeLancar = (lojaId) => eu && (eu.papel === "admin" || (eu.papel === "loja" && eu.loja_id === lojaId));

// ---------------- avisos ----------------
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 3500);
}
function confirmar(titulo, texto) {
  const d = $("#dlg-confirma");
  $("#confirma-titulo").textContent = titulo; $("#confirma-texto").textContent = texto;
  d.returnValue = ""; d.showModal();
  return new Promise((ok) => d.addEventListener("close", () => ok(d.returnValue === "sim"), { once: true }));
}
function aviso(titulo, html) { $("#aviso-titulo").textContent = titulo; $("#aviso-texto").innerHTML = html; $("#dlg-aviso").showModal(); }
function erroMsg(e) {
  const m = e?.message || String(e);
  if (/row-level security|permission denied/i.test(m)) return "Você não tem permissão para essa operação.";
  if (/Invalid login credentials/i.test(m)) return "E-mail ou senha incorretos.";
  return m;
}
const tip = $("#tip");
function mostrarTip(ev, html) {
  tip.innerHTML = html; tip.style.opacity = 1;
  const p = ev.touches?.[0] ?? ev;
  const x = Math.min(p.clientX + 14, innerWidth - tip.offsetWidth - 8);
  const y = Math.max(8, p.clientY - tip.offsetHeight - 12);
  tip.style.left = x + "px"; tip.style.top = y + "px";
}
const esconderTip = () => (tip.style.opacity = 0);

/** anima um número de onde estava até o novo valor */
function contar(el, alvo, fmt = brl) {
  const de = Number(el.dataset.v ?? alvo), t0 = performance.now(), dur = 700;
  el.dataset.v = alvo;
  if (de === alvo) { el.textContent = fmt(alvo); return; }
  const passo = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(de + (alvo - de) * e); if (k < 1) requestAnimationFrame(passo); };
  requestAnimationFrame(passo);
}

// ---------------- login ----------------
$("#form-login").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const btn = ev.submitter; btn.disabled = true; $("#login-erro").hidden = true;
  const { error } = await sb.auth.signInWithPassword({ email: $("#login-email").value.trim(), password: $("#login-senha").value });
  btn.disabled = false;
  if (error) { $("#login-erro").textContent = erroMsg(error); $("#login-erro").hidden = false; }
});
async function sair() { await sb.auth.signOut(); location.reload(); }
$("#btn-sair").addEventListener("click", sair);

sb.auth.onAuthStateChange((evento, sessao) => {
  if (evento === "SIGNED_OUT" || !sessao) { mostrarLogin(); return; }
  if (evento === "SIGNED_IN" || evento === "INITIAL_SESSION") setTimeout(() => iniciar(sessao), 0);
});
function mostrarLogin() { $("#app").hidden = true; $("#tela-login").hidden = false; }

let iniciado = false;
async function iniciar(sessao) {
  if (iniciado) return; iniciado = true;
  const { data: p, error } = await sb.from("perfis").select("user_id, nome, papel, loja_id, ativo").eq("user_id", sessao.user.id).maybeSingle();
  if (error || !p || !p.ativo) {
    await sb.auth.signOut(); iniciado = false;
    $("#login-erro").textContent = "Usuário sem acesso liberado. Fale com o administrador."; $("#login-erro").hidden = false;
    return;
  }
  eu = p;
  const { data: ls } = await sb.from("lojas").select("*").order("ordem");
  lojas = ls || [];
  if (eu.papel === "admin") {
    const { data: us } = await sb.from("perfis").select("user_id, nome");
    (us || []).forEach((u) => (nomesUsuarios[u.user_id] = u.nome));
  } else nomesUsuarios[eu.user_id] = eu.nome;

  $("#tela-login").hidden = true; $("#app").hidden = false;
  const loja = eu.loja_id ? " · " + nomeLoja(eu.loja_id) : "";
  $("#usuario-nome").innerHTML = `${esc(eu.nome)}<small>${PAPEIS[eu.papel]}${esc(loja)}</small>`;
  $("#conta-quem").textContent = `${eu.nome} · ${PAPEIS[eu.papel]}${loja}`;
  $("#subtitulo").textContent = lojas.map((l) => l.nome).join(" · ");
  $$("[data-so-admin]").forEach((el) => (el.hidden = eu.papel !== "admin"));
  $$("[data-pode-lancar]").forEach((el) => (el.hidden = eu.papel === "leitura"));
  montarSelects();
  $("#f-de").value = inicioMes(); $("#f-ate").value = hoje(); $("#c-data").value = hoje();
  await Promise.all([carregarStatus(), carregarPainel()]);
  ligarTempoReal();
  setInterval(() => { carregarStatus(); if (abaAtual === "painel") carregarPainel(); }, 5 * 60 * 1000);
}

function opcoesLojas(sel, { todas = false, soLancaveis = false } = {}) {
  const lista = soLancaveis ? lojas.filter((l) => podeLancar(l.id)) : lojas;
  sel.innerHTML = (todas && lista.length > 1 ? `<option value="">Todas</option>` : "") +
    lista.map((l) => `<option value="${esc(l.id)}">${esc(l.nome)}</option>`).join("");
}
function montarSelects() {
  opcoesLojas($("#f-loja"), { todas: true }); opcoesLojas($("#c-loja"));
  opcoesLojas($("#l-loja"), { soLancaveis: true }); opcoesLojas($("#u-loja"));
  const cats = [...new Set([...CATEGORIAS.entrada, ...CATEGORIAS.saida])];
  $("#f-categoria").innerHTML = `<option value="">Todas</option>` + cats.map((c) => `<option>${esc(c)}</option>`).join("");
  const ano = Number(hoje().slice(0, 4));
  $("#r-ano").innerHTML = [ano, ano - 1, ano - 2].map((a) => `<option>${a}</option>`).join("");
}

// ---------------- navegação ----------------
let abaAtual = "painel";
function irPara(aba) {
  abaAtual = aba;
  $$("#menu button, #nav-inferior button[data-aba]").forEach((x) => x.classList.toggle("ativa", x.dataset.aba === aba));
  $$("section[data-painel]").forEach((s) => (s.hidden = s.dataset.painel !== aba));
  $("#titulo-aba").textContent = TITULOS[aba];
  window.scrollTo({ top: 0, behavior: "smooth" });
  ({ painel: carregarPainel, lancamentos: carregarLancamentos, conferencia: () => { carregarSaldoConf(); carregarConferencias(); },
     relatorios: carregarMensal, config: carregarConfig })[aba]?.();
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-aba], [data-ir]"); if (!b) return;
  irPara(b.dataset.aba || b.dataset.ir);
});
$("#btn-menu-usuario").addEventListener("click", () => { const d = $("#dlg-conta"); d.returnValue = ""; d.showModal(); });
$("#dlg-conta").addEventListener("close", () => { const v = $("#dlg-conta").returnValue; if (v === "sair") sair(); if (v === "senha") abrirSenha(); });
$("#btn-mais-celular").addEventListener("click", () => abrirLancamento(null));

// ---------------- tempo real ----------------
let atrasoRecarga;
function ligarTempoReal() {
  const recarregar = (tabela, novo) => {
    clearTimeout(atrasoRecarga);
    atrasoRecarga = setTimeout(async () => {
      if (tabela === "importacoes") await carregarStatus();
      if (abaAtual === "painel") await carregarPainel(novo?.id, novo?.loja_id);
      if (abaAtual === "lancamentos" && tabela === "lancamentos") await carregarLancamentos();
      if (abaAtual === "conferencia") { carregarSaldoConf(); carregarConferencias(); }
      if (gavetaLoja) carregarExtrato();
    }, 400);
  };
  sb.channel("mudancas")
    .on("postgres_changes", { event: "*", schema: "public", table: "lancamentos" }, (p) => recarregar("lancamentos", p.new))
    .on("postgres_changes", { event: "*", schema: "public", table: "importacoes" }, () => recarregar("importacoes"))
    .on("postgres_changes", { event: "*", schema: "public", table: "conferencias" }, () => recarregar("conferencias"))
    .subscribe((st) => $("#ao-vivo").classList.toggle("on", st === "SUBSCRIBED"));
}

// ---------------- status da importação ----------------
async function carregarStatus() {
  const { data } = await sb.from("importacoes").select("*").not("terminado_em", "is", null).order("id", { ascending: false }).limit(1);
  const u = data?.[0], st = $("#status-texto");
  if (!u) { st.textContent = "Datacar: nenhuma importação ainda"; st.className = "pilula"; $("#aviso-falha").hidden = true; return; }
  st.textContent = `Datacar: atualizado às ${horaBR(u.terminado_em)} de ${dataBR(new Date(u.terminado_em).toISOString())}`;
  st.title = u.mensagem ?? "";
  st.className = "pilula " + (u.ok ? "ok" : "falha");
  $("#aviso-falha").hidden = u.ok !== false;
  if (u.ok === false) $("#aviso-falha").textContent = `⚠️ A última importação do Datacar falhou (${dataHoraBR(u.terminado_em)}): ${u.mensagem}. As vendas em dinheiro podem estar desatualizadas.`;
  ultimaImportacao = u;
}
let ultimaImportacao = null;
$("#btn-atualizar").addEventListener("click", async (ev) => {
  const b = ev.currentTarget; b.disabled = true; b.textContent = "Atualizando…";
  const { data, error } = await sb.functions.invoke("importar-datacar", { body: { acao: "importar" } });
  b.disabled = false; b.textContent = "↻ Atualizar agora";
  if (error) toast("Falha ao atualizar: " + erroMsg(error));
  else toast(data.ok ? `Datacar atualizado: ${data.mensagem}` : `Falha: ${data.mensagem}`);
  await carregarStatus();
  if (abaAtual === "painel") carregarPainel(); if (abaAtual === "lancamentos") carregarLancamentos();
});

// ================= PAINEL =================
let saldosHoje = [];
async function carregarPainel(idNovo, lojaNova) {
  const dia = hoje();
  const [{ data: saldos, error }, { data: feed }] = await Promise.all([
    sb.rpc("saldos_lojas", { p_data: dia }),
    sb.from("lancamentos").select("*").order("criado_em", { ascending: false }).limit(8),
  ]);
  if (error) { $("#kpis").innerHTML = `<p class="erro">${esc(erroMsg(error))}</p>`; return; }
  saldosHoje = saldos || [];
  desenharKpis(saldosHoje, lojaNova);
  desenharFeed(feed || [], idNovo);
  desenharAlertas();
  desenharGraficoSaldo();
  desenharGraficoES();
}

function anel(p, cor) {
  const r = 20, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, p));
  return `<svg class="anel" width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
    <circle cx="26" cy="26" r="${r}" fill="none" stroke="#243049" stroke-width="6"/>
    ${v > 0 ? `<circle cx="26" cy="26" r="${r}" fill="none" stroke="${cor}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${(c * v).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 26 26)"/>` : ""}
    <text x="26" y="30" text-anchor="middle">${Math.round(v * 100)}%</text></svg>`;
}
function desenharKpis(saldos, lojaNova) {
  const box = $("#kpis");
  const total = saldos.reduce((s, l) => s + Number(l.saldo), 0);
  const positivo = saldos.reduce((s, l) => s + Math.max(0, Number(l.saldo)), 0);
  if (!box.dataset.montado || box.children.length !== saldos.length + (saldos.length > 1 ? 1 : 0)) {
    box.innerHTML = saldos.map((l) => `<button class="card kpi" data-loja="${esc(l.loja_id)}" style="--c:${corLoja(l.loja_id)}" title="Clique para ver o extrato">
        <div class="kpi-topo"><div class="kpi-rotulo"><i></i>${esc(l.nome)}</div><span data-anel></span></div>
        <div class="kpi-valor" data-saldo></div>
        <div class="kpi-linhas"><div>Entradas hoje<b class="pos" data-ent></b></div><div>Saídas hoje<b class="neg" data-sai></b></div></div>
        <span class="kpi-dica">ver extrato →</span></button>`).join("") +
      (saldos.length > 1 ? `<div class="card kpi total"><div class="kpi-topo"><div class="kpi-rotulo">Total em caixa · ${saldos.length} lojas</div></div>
        <div class="kpi-valor" data-saldo></div>
        <div class="kpi-linhas"><div>Entradas hoje<b class="pos" data-ent></b></div><div>Saídas hoje<b class="neg" data-sai></b></div></div></div>` : "");
    box.dataset.montado = "1";
  }
  const cards = $$(".kpi", box);
  saldos.forEach((l, i) => {
    const c = cards[i], s = Number(l.saldo);
    contar($("[data-saldo]", c), s); $("[data-saldo]", c).classList.toggle("neg", s < 0);
    contar($("[data-ent]", c), Number(l.entradas_dia)); contar($("[data-sai]", c), Number(l.saidas_dia));
    $("[data-anel]", c).innerHTML = anel(positivo > 0 ? Math.max(0, s) / positivo : 0, corLoja(l.loja_id));
    $("[data-anel]", c).title = "Participação no total em caixa";
    if (lojaNova === l.loja_id) { c.classList.remove("piscar"); void c.offsetWidth; c.classList.add("piscar"); }
  });
  if (saldos.length > 1) {
    const t = cards.at(-1);
    contar($("[data-saldo]", t), total); $("[data-saldo]", t).classList.toggle("neg", total < 0);
    contar($("[data-ent]", t), saldos.reduce((s, l) => s + Number(l.entradas_dia), 0));
    contar($("[data-sai]", t), saldos.reduce((s, l) => s + Number(l.saidas_dia), 0));
  }
}
$("#kpis").addEventListener("click", (ev) => { const c = ev.target.closest("[data-loja]"); if (c) abrirExtrato(c.dataset.loja); });

function linhaMov(x, extra = "") {
  const ent = x.tipo === "entrada";
  return `<span class="ico-mov ${x.tipo}">${ent ? "▲" : "▼"}</span>
    <div class="t">${esc(x.categoria)}${x.descricao ? ` · ${esc(x.descricao)}` : ""}
      <small>${esc(nomeLoja(x.loja_id))} · ${dataBR(x.data)} · ${x.origem === "crm" ? "Datacar" : esc(x.responsavel ?? "")}${extra}</small></div>
    <span class="v ${ent ? "pos" : "neg"}">${ent ? "+" : "−"}${brl(x.valor)}</span>`;
}
function desenharFeed(feed, idNovo) {
  $("#feed").innerHTML = feed.length ? feed.map((x) => `<li class="${x.id === idNovo ? "novo" : ""}">${linhaMov(x)}</li>`).join("")
    : `<li class="vazio" style="display:block">Nenhuma movimentação ainda.</li>`;
}
function desenharAlertas() {
  const itens = [];
  saldosHoje.filter((l) => Number(l.saldo) < 0).forEach((l) => itens.push(["critico", "Crítico", `Saldo negativo em ${l.nome}: ${brl(l.saldo)}`]));
  if (ultimaImportacao?.ok === false) itens.push(["critico", "Crítico", "A última importação do Datacar falhou"]);
  else if (ultimaImportacao && Date.now() - new Date(ultimaImportacao.terminado_em) > 2 * 3600e3) {
    const h = new Date().getHours(); if (h >= 9 && h <= 21) itens.push(["atencao", "Atenção", `Datacar sem atualização desde ${horaBR(ultimaImportacao.terminado_em)}`]);
  }
  sb.from("conferencias").select("loja_id, data, diferenca").neq("diferenca", 0).gte("data", somaDias(hoje(), -7)).order("data", { ascending: false }).limit(5)
    .then(({ data }) => {
      (data || []).forEach((c) => itens.push(["atencao", "Atenção", `Conferência ${dataBR(c.data)} em ${nomeLoja(c.loja_id)}: ${Number(c.diferenca) > 0 ? "sobra" : "falta"} de ${brl(Math.abs(c.diferenca))}`]));
      if (!itens.length) itens.push(["bom", "OK", "Tudo certo: nenhum saldo negativo, Datacar em dia e conferências sem diferença."]);
      $("#alertas").innerHTML = itens.map(([c, r, t]) => `<li><span class="st ${c}">● ${r}</span><span>${esc(t)}</span></li>`).join("");
      $("#alertas-sub").textContent = itens[0][0] === "bom" ? "Nenhum alerta aberto" : `${itens.length} alerta(s)`;
    });
}

// ---------- gráfico: evolução do saldo ----------
const ocultas = new Set();
$("#g-dias").addEventListener("change", desenharGraficoSaldo);
async function desenharGraficoSaldo() {
  const box = $("#g-saldo"), nDias = Number($("#g-dias").value);
  const fim = hoje(), ini0 = somaDias(fim, -(nDias - 1));
  const minInicio = lojas.reduce((m, l) => (l.data_inicio < m ? l.data_inicio : m), fim);
  const ini = ini0 < minInicio ? minInicio : ini0;
  const [{ data: base }, { data: movs }] = await Promise.all([
    sb.rpc("saldos_lojas", { p_data: somaDias(ini, -1) }),
    sb.from("lancamentos").select("loja_id, data, tipo, valor").gte("data", ini).lte("data", fim).limit(20000),
  ]);
  const dias = []; for (let d = ini; d <= fim; d = somaDias(d, 1)) dias.push(d);
  const series = (base || []).map((b) => {
    const lj = lojas.find((l) => l.id === b.loja_id);
    let s = Number(b.saldo);
    const pts = dias.map((d) => {
      (movs || []).filter((m) => m.loja_id === b.loja_id && m.data === d).forEach((m) => (s += (m.tipo === "entrada" ? 1 : -1) * Number(m.valor)));
      return d < lj.data_inicio ? null : s;
    });
    return { id: b.loja_id, nome: b.nome, cor: corLoja(b.loja_id), pts };
  });
  $("#g-saldo-leg").innerHTML = series.map((s) => `<button data-serie="${esc(s.id)}" class="${ocultas.has(s.id) ? "off" : ""}" style="--c:${s.cor}">${esc(s.nome)}</button>`).join("");
  box.innerHTML = "";
  const vis = series.filter((s) => !ocultas.has(s.id));
  const vals = vis.flatMap((s) => s.pts.filter((v) => v !== null));
  if (dias.length < 2 || !vals.length) {
    box.innerHTML = `<div class="vazio-g">📈 O controle começou em ${dataBR(minInicio)}.<br>O gráfico ganha forma conforme os dias passam.<br><br>Saldo de hoje: <b>${brl(saldosHoje.reduce((s, l) => s + Number(l.saldo), 0))}</b></div>`;
    return;
  }
  const W = box.clientWidth || 640, H = 230, m = { l: 56, r: 14, t: 14, b: 26 };
  let mn = Math.min(0, ...vals), mx = Math.max(...vals); if (mx === mn) mx = mn + 1;
  const x = (i) => m.l + (i / (dias.length - 1)) * (W - m.l - m.r);
  const y = (v) => m.t + (1 - (v - mn) / (mx - mn)) * (H - m.t - m.b);
  const svg = svgEl("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}` }, box);
  const defs = svgEl("defs", {}, svg);
  for (let k = 0; k <= 4; k++) {
    const v = mn + ((mx - mn) * k) / 4, yy = y(v);
    svgEl("line", { x1: m.l, x2: W - m.r, y1: yy, y2: yy, stroke: k === 0 ? "#3a4766" : "#243049" }, svg);
    svgEl("text", { x: m.l - 8, y: yy + 4, "text-anchor": "end", "font-size": 11, fill: "#8b97b0" }, svg).textContent = curto(v);
  }
  const passo = Math.ceil(dias.length / 8);
  dias.forEach((d, i) => { if (i % passo === 0 || i === dias.length - 1)
    svgEl("text", { x: x(i), y: H - 6, "text-anchor": "middle", "font-size": 11, fill: "#8b97b0" }, svg).textContent = diaMes(d); });
  vis.forEach((s) => {
    const pts = s.pts.map((v, i) => [i, v]).filter(([, v]) => v !== null);
    if (!pts.length) return;
    const d = pts.map(([i, v], k) => `${k ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
    const g = svgEl("linearGradient", { id: "gr" + s.id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    svgEl("stop", { offset: 0, "stop-color": s.cor, "stop-opacity": vis.length === 1 ? .35 : .14 }, g);
    svgEl("stop", { offset: 1, "stop-color": s.cor, "stop-opacity": 0 }, g);
    svgEl("path", { d: `${d}L${x(pts.at(-1)[0])},${y(mn)}L${x(pts[0][0])},${y(mn)}Z`, fill: `url(#gr${s.id})` }, svg);
    const linha = svgEl("path", { d, fill: "none", stroke: s.cor, "stroke-width": 2.2, "stroke-linejoin": "round", style: `filter:drop-shadow(0 2px 6px ${s.cor}66)` }, svg);
    const comp = linha.getTotalLength?.() || 1000;
    linha.style.strokeDasharray = comp; linha.style.strokeDashoffset = comp;
    linha.animate([{ strokeDashoffset: comp }, { strokeDashoffset: 0 }], { duration: 900, easing: "ease-out", fill: "forwards" });
    const [ui, uv] = pts.at(-1); svgEl("circle", { cx: x(ui), cy: y(uv), r: 4, fill: s.cor, stroke: "#141b2d", "stroke-width": 2 }, svg);
  });
  const guia = svgEl("line", { y1: m.t, y2: H - m.b, stroke: "#8b97b0", "stroke-dasharray": "3 3", opacity: 0 }, svg);
  const pontos = vis.map((s) => svgEl("circle", { r: 5, fill: s.cor, stroke: "#0b1120", "stroke-width": 2, opacity: 0 }, svg));
  const area = svgEl("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" }, svg);
  const mover = (ev) => {
    const p = ev.touches?.[0] ?? ev, r = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(dias.length - 1, Math.round(((p.clientX - r.left - m.l) / (W - m.l - m.r)) * (dias.length - 1))));
    guia.setAttribute("x1", x(i)); guia.setAttribute("x2", x(i)); guia.setAttribute("opacity", .6);
    let tot = 0;
    const linhas = vis.map((s, k) => { const v = s.pts[i];
      if (v === null) { pontos[k].setAttribute("opacity", 0); return ""; }
      tot += v; pontos[k].setAttribute("cx", x(i)); pontos[k].setAttribute("cy", y(v)); pontos[k].setAttribute("opacity", 1);
      return `<div class="l"><span><i style="--c:${s.cor}"></i>${esc(s.nome)}</span><span>${brl(v)}</span></div>`; }).join("");
    mostrarTip(ev, `<b>${dataBR(dias[i])}</b>${linhas}${vis.length > 1 ? `<div class="l" style="border-top:1px solid #243049;margin-top:4px;padding-top:4px"><span>Total</span><span>${brl(tot)}</span></div>` : ""}`);
  };
  const sairG = () => { esconderTip(); guia.setAttribute("opacity", 0); pontos.forEach((p) => p.setAttribute("opacity", 0)); };
  area.addEventListener("mousemove", mover); area.addEventListener("touchmove", mover, { passive: true }); area.addEventListener("touchstart", mover, { passive: true });
  area.addEventListener("mouseleave", sairG); area.addEventListener("touchend", () => setTimeout(sairG, 1500));
}
$("#g-saldo-leg").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-serie]"); if (!b) return;
  ocultas.has(b.dataset.serie) ? ocultas.delete(b.dataset.serie) : ocultas.add(b.dataset.serie);
  if (ocultas.size >= lojas.length) ocultas.delete(b.dataset.serie);
  desenharGraficoSaldo();
});

// ---------- gráfico: entradas x saídas ----------
$("#g-es-periodo").addEventListener("change", desenharGraficoES);
async function desenharGraficoES() {
  const per = $("#g-es-periodo").value, fim = hoje();
  const ini = per === "hoje" ? fim : per === "7" ? somaDias(fim, -6) : inicioMes();
  $("#g-es-sub").textContent = per === "hoje" ? "Hoje, por loja" : `${dataBR(ini)} a ${dataBR(fim)}, por loja`;
  const { data: movs } = await sb.from("lancamentos").select("loja_id, tipo, valor").gte("data", ini).lte("data", fim).limit(20000);
  const dados = lojas.map((l) => ({ l, e: (movs || []).filter((m) => m.loja_id === l.id && m.tipo === "entrada").reduce((s, m) => s + Number(m.valor), 0),
    s: (movs || []).filter((m) => m.loja_id === l.id && m.tipo === "saida").reduce((s, m) => s + Number(m.valor), 0) }));
  barrasAgrupadas($("#g-es"), dados.map((d) => ({ rotulo: d.l.nome, a: d.e, b: d.s })), 230);
}
function barrasAgrupadas(box, grupos, H) {
  box.innerHTML = "";
  const W = box.clientWidth || 360, m = { l: 46, r: 6, t: 22, b: 26 };
  const mx = Math.max(1, ...grupos.flatMap((g) => [g.a, g.b]));
  const svg = svgEl("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}` }, box);
  const y = (v) => H - m.b - (v / mx) * (H - m.t - m.b);
  for (let k = 0; k <= 3; k++) { const v = (mx * k) / 3;
    svgEl("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: k ? "#243049" : "#3a4766" }, svg);
    svgEl("text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "#8b97b0" }, svg).textContent = curto(v); }
  const banda = (W - m.l - m.r) / grupos.length, bw = Math.max(6, Math.min(34, banda * 0.3));
  grupos.forEach((g, i) => {
    const cx = m.l + banda * i + banda / 2;
    [["a", "#338ced", cx - bw - 2, "Entradas"], ["b", "#e76624", cx + 2, "Saídas"]].forEach(([k, cor, xx, nome]) => {
      const v = g[k], h = H - m.b - y(v);
      const r = svgEl("rect", { x: xx, y: y(v), width: bw, height: Math.max(0, h), rx: 4, fill: cor, style: "cursor:pointer;transform-box:fill-box;transform-origin:bottom" }, svg);
      r.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], { duration: 700, easing: "ease-out" });
      const t = (ev) => mostrarTip(ev, `<b>${esc(g.rotulo)}</b><div class="l"><span><i style="--c:#338ced"></i>Entradas</span><span>${brl(g.a)}</span></div>
        <div class="l"><span><i style="--c:#e76624"></i>Saídas</span><span>${brl(g.b)}</span></div><div class="l"><span>Diferença</span><span>${brl(g.a - g.b)}</span></div>`);
      r.addEventListener("mousemove", t); r.addEventListener("touchstart", t, { passive: true });
      r.addEventListener("mouseleave", esconderTip); r.addEventListener("touchend", () => setTimeout(esconderTip, 1500));
      if (v > 0 && grupos.length <= 6) svgEl("text", { x: xx + bw / 2, y: y(v) - 5, "text-anchor": "middle", "font-size": 10.5, fill: "#c9d2e3" }, svg).textContent = curto(v);
    });
    svgEl("text", { x: cx, y: H - 7, "text-anchor": "middle", "font-size": 11.5, fill: "#c9d2e3" }, svg).textContent = g.rotulo;
  });
}
let redim; addEventListener("resize", () => { clearTimeout(redim); redim = setTimeout(() => {
  if (abaAtual === "painel") { desenharGraficoSaldo(); desenharGraficoES(); } if (abaAtual === "relatorios") carregarMensal(); }, 250); });

// ---------------- lançamento rápido ----------------
$$("[data-rapida]").forEach((b) => b.addEventListener("click", () => {
  const [tipo, categoria] = b.dataset.rapida.split("|");
  abrirLancamento(null, { tipo, categoria });
}));

// ================= EXTRATO (gaveta) =================
let gavetaLoja = null;
function abrirExtrato(lojaId) {
  gavetaLoja = lojaId;
  $("#ext-titulo").textContent = `Extrato · ${nomeLoja(lojaId)}`;
  $("#ext-data").value = hoje();
  $("#ext-novo").parentElement.hidden = !podeLancar(lojaId);
  $("#gaveta-fundo").hidden = false; $("#gaveta").classList.add("aberta"); $("#gaveta").setAttribute("aria-hidden", "false");
  carregarExtrato();
}
function fecharExtrato() {
  gavetaLoja = null; $("#gaveta").classList.remove("aberta"); $("#gaveta").setAttribute("aria-hidden", "true");
  setTimeout(() => ($("#gaveta-fundo").hidden = true), 200);
}
$("#ext-fechar").addEventListener("click", fecharExtrato);
$("#gaveta-fundo").addEventListener("click", fecharExtrato);
addEventListener("keydown", (e) => { if (e.key === "Escape" && gavetaLoja) fecharExtrato(); });
$("#ext-data").addEventListener("change", carregarExtrato);
$("#ext-ant").addEventListener("click", () => { $("#ext-data").value = somaDias($("#ext-data").value, -1); carregarExtrato(); });
$("#ext-prox").addEventListener("click", () => { $("#ext-data").value = somaDias($("#ext-data").value, 1); carregarExtrato(); });
$("#ext-novo").addEventListener("click", () => abrirLancamento(null, { loja: gavetaLoja, data: $("#ext-data").value }));
let extAtuais = [];
async function carregarExtrato() {
  const loja = gavetaLoja, dia = $("#ext-data").value || hoje();
  if (!loja) return;
  const lj = lojas.find((l) => l.id === loja);
  $("#ext-sub").textContent = new Date(dia + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
  const [{ data: ant }, { data: movs }] = await Promise.all([
    sb.rpc("saldo_ate", { p_loja: loja, p_data: somaDias(dia, -1) }),
    sb.from("lancamentos").select("*").eq("loja_id", loja).eq("data", dia).order("criado_em"),
  ]);
  if (gavetaLoja !== loja) return;
  extAtuais = movs || [];
  const abertura = dia < lj.data_inicio ? 0 : Number(ant ?? 0);
  const e = extAtuais.filter((x) => x.tipo === "entrada").reduce((s, x) => s + Number(x.valor), 0);
  const s = extAtuais.filter((x) => x.tipo === "saida").reduce((s2, x) => s2 + Number(x.valor), 0);
  const fech = abertura + e - s;
  $("#ext-resumo").innerHTML = `<div>Abertura<b>${brl(abertura)}</b></div><div>Entradas<b class="pos">${brl(e)}</b></div>
    <div>Saídas<b class="neg">${brl(s)}</b></div><div>Fechamento<b class="${fech < 0 ? "neg" : ""}">${brl(fech)}</b></div>`;
  let corrente = abertura;
  const itens = extAtuais.map((x) => {
    corrente += (x.tipo === "entrada" ? 1 : -1) * Number(x.valor);
    const pode = podeLancar(x.loja_id) && (x.origem === "manual" || eu.papel === "admin");
    return `<li><span class="ico-mov ${x.tipo}">${x.tipo === "entrada" ? "▲" : "▼"}</span>
      <div class="t">${esc(x.categoria)}${x.descricao ? ` · ${esc(x.descricao)}` : ""}<small>${horaBR(x.criado_em)} · ${x.origem === "crm" ? "Datacar" : esc(x.responsavel ?? "")}</small></div>
      <div class="direita"><b class="${x.tipo === "entrada" ? "pos" : "neg"}">${x.tipo === "entrada" ? "+" : "−"}${brl(x.valor)}</b><small>saldo ${brl(corrente)}</small></div>
      ${pode ? `<span class="acoes"><button data-ext-editar="${x.id}">Editar</button></span>` : ""}</li>`;
  }).join("");
  $("#extrato").innerHTML = `<li class="marco"><span>Saldo de abertura</span><b>${brl(abertura)}</b></li>` +
    (itens || `<li class="marco"><span>Nenhuma movimentação neste dia.</span><span></span></li>`) +
    `<li class="marco"><span>Saldo de fechamento</span><b class="${fech < 0 ? "neg" : ""}">${brl(fech)}</b></li>`;
}
$("#extrato").addEventListener("click", (ev) => { const b = ev.target.closest("[data-ext-editar]"); if (b) abrirLancamento(extAtuais.find((x) => x.id === b.dataset.extEditar)); });

// ================= LANÇAMENTOS =================
let ordem = { campo: "data", dir: "desc" };
$("#filtros").addEventListener("change", carregarLancamentos);
$("#tabela-lanc thead").addEventListener("click", (ev) => {
  const th = ev.target.closest("[data-ord]"); if (!th) return;
  ordem = { campo: th.dataset.ord, dir: ordem.campo === th.dataset.ord && ordem.dir === "desc" ? "asc" : "desc" };
  desenharLancamentos();
});
async function carregarLancamentos() {
  let q = sb.from("lancamentos").select("*").order("data", { ascending: false }).order("criado_em", { ascending: false }).limit(5000);
  const f = { loja: $("#f-loja").value, de: $("#f-de").value, ate: $("#f-ate").value, tipo: $("#f-tipo").value, cat: $("#f-categoria").value, origem: $("#f-origem").value };
  if (f.loja) q = q.eq("loja_id", f.loja); if (f.de) q = q.gte("data", f.de); if (f.ate) q = q.lte("data", f.ate);
  if (f.tipo) q = q.eq("tipo", f.tipo); if (f.cat) q = q.eq("categoria", f.cat); if (f.origem) q = q.eq("origem", f.origem);
  const { data, error } = await q;
  if (error) { $("#tabela-lanc tbody").innerHTML = `<tr><td colspan="9" class="vazio erro">${esc(erroMsg(error))}</td></tr>`; return; }
  lancAtuais = data || [];
  const ent = lancAtuais.filter((x) => x.tipo === "entrada").reduce((s, x) => s + Number(x.valor), 0);
  const sai = lancAtuais.filter((x) => x.tipo === "saida").reduce((s, x) => s + Number(x.valor), 0);
  $("#totais-lanc").innerHTML = `<div>Lançamentos<b>${lancAtuais.length}</b></div><div>Entradas<b class="pos">${brl(ent)}</b></div>
    <div>Saídas<b class="neg">${brl(sai)}</b></div><div>Entradas − saídas<b class="${ent - sai < 0 ? "neg" : ""}">${brl(ent - sai)}</b></div>`;
  $("#titulo-impressao-lanc").textContent = `Lançamentos em dinheiro — ${f.loja ? nomeLoja(f.loja) : "todas as lojas"} — ${dataBR(f.de)} a ${dataBR(f.ate)}`;
  desenharLancamentos();
}
function desenharLancamentos() {
  const { campo, dir } = ordem, k = dir === "asc" ? 1 : -1;
  const lista = [...lancAtuais].sort((a, b) => {
    const va = campo === "valor" ? (a.tipo === "saida" ? -1 : 1) * a.valor : campo === "loja_id" ? nomeLoja(a.loja_id) : a[campo] ?? "";
    const vb = campo === "valor" ? (b.tipo === "saida" ? -1 : 1) * b.valor : campo === "loja_id" ? nomeLoja(b.loja_id) : b[campo] ?? "";
    return (va > vb ? 1 : va < vb ? -1 : (a.criado_em > b.criado_em ? 1 : -1)) * k;
  });
  $$("#tabela-lanc th[data-ord]").forEach((th) => th.className = (th.dataset.ord === campo ? `ord-${dir}` : "") + (th.dataset.ord === "valor" ? " num" : ""));
  $("#tabela-lanc tbody").innerHTML = lista.length ? lista.map((x) => {
    const editavel = podeLancar(x.loja_id) && (x.origem === "manual" || eu.papel === "admin");
    const autoria = `Criado ${x.origem === "crm" ? "pela importação do Datacar" : "por " + (nomesUsuarios[x.criado_por] ?? "usuário")} em ${dataHoraBR(x.criado_em)}` +
      (x.alterado_em ? ` · alterado por ${nomesUsuarios[x.alterado_por] ?? "usuário"} em ${dataHoraBR(x.alterado_em)}` : "");
    return `<tr title="${esc(autoria)}"><td>${dataBR(x.data)}</td><td><span style="color:${corLoja(x.loja_id)}">●</span> ${esc(nomeLoja(x.loja_id))}</td>
      <td><span class="selo ${x.tipo}">${x.tipo === "entrada" ? "▲ Entrada" : "▼ Saída"}</span></td>
      <td>${esc(x.categoria)}</td><td>${esc(x.descricao)}</td><td>${esc(x.responsavel)}</td>
      <td><span class="selo ${x.origem}">${x.origem === "crm" ? "Datacar" : "Digitado"}</span></td>
      <td class="num ${x.tipo === "saida" ? "neg" : "pos"}">${x.tipo === "saida" ? "−" : "+"}${brl(x.valor)}</td>
      <td class="acoes nao-imprimir">${editavel ? `<button data-editar="${x.id}">Editar</button><button class="excluir" data-excluir="${x.id}">Excluir</button>` : ""}</td></tr>`;
  }).join("") : `<tr><td colspan="9" class="vazio">Nenhum lançamento no período.</td></tr>`;
}
$("#tabela-lanc").addEventListener("click", async (ev) => {
  const ed = ev.target.closest("[data-editar]"), ex = ev.target.closest("[data-excluir]");
  if (ed) abrirLancamento(lancAtuais.find((x) => x.id === ed.dataset.editar));
  if (ex) {
    const x = lancAtuais.find((y) => y.id === ex.dataset.excluir);
    if (!(await confirmar("Excluir lançamento?", `${dataBR(x.data)} · ${nomeLoja(x.loja_id)} · ${x.categoria} · ${brl(x.valor)}. Essa ação não pode ser desfeita.`))) return;
    const { error } = await sb.from("lancamentos").delete().eq("id", x.id);
    if (error) toast(erroMsg(error)); else { toast("Lançamento excluído."); carregarLancamentos(); }
  }
});

// ---------- diálogo de lançamento ----------
let editandoId = null;
function preencherCategorias(tipo, atual) {
  $("#l-categoria").innerHTML = CATEGORIAS[tipo].map((c) => `<option ${c === atual ? "selected" : ""}>${esc(c)}</option>`).join("");
}
$$('input[name="l-tipo"]').forEach((r) => r.addEventListener("change", () => preencherCategorias(r.value)));
$("#btn-novo").addEventListener("click", () => abrirLancamento(null));
function abrirLancamento(x, pre = {}) {
  if (!x && !lojas.some((l) => podeLancar(l.id))) { toast("Seu perfil é só de consulta."); return; }
  editandoId = x?.id ?? null;
  $("#dlg-lanc-titulo").textContent = x ? "Editar lançamento" : pre.categoria ? `Novo: ${pre.categoria}` : "Novo lançamento";
  $("#l-data").value = x?.data ?? pre.data ?? hoje();
  $("#l-loja").value = x?.loja_id ?? pre.loja ?? eu.loja_id ?? lojas.find((l) => podeLancar(l.id))?.id ?? "";
  const tipo = x?.tipo ?? pre.tipo ?? "saida";
  $(`input[name="l-tipo"][value="${tipo}"]`).checked = true;
  preencherCategorias(tipo, x?.categoria ?? pre.categoria);
  $("#l-descricao").value = x?.descricao ?? "";
  $("#l-valor").value = x ? numBR(x.valor) : "";
  $("#l-responsavel").value = x?.responsavel ?? eu.nome;
  $("#l-autoria").textContent = x ? (x.origem === "crm" ? "Lançamento importado do Datacar." : `Criado em ${dataHoraBR(x.criado_em)}${x.alterado_em ? ` · alterado em ${dataHoraBR(x.alterado_em)}` : ""}`) : "";
  $("#l-erro").hidden = true;
  $("#dlg-lanc").showModal();
  setTimeout(() => $("#l-valor").focus(), 50);
}
$("#form-lanc").addEventListener("submit", async (ev) => {
  if (ev.submitter?.value !== "salvar") return;
  ev.preventDefault();
  const valor = lerValor($("#l-valor").value);
  const reg = { data: $("#l-data").value, loja_id: $("#l-loja").value, tipo: $('input[name="l-tipo"]:checked').value,
    categoria: $("#l-categoria").value, descricao: $("#l-descricao").value.trim() || null, valor, responsavel: $("#l-responsavel").value.trim() };
  const err = !reg.data ? "Informe a data." : !reg.loja_id ? "Escolha a loja." : !(valor > 0) ? "Informe um valor maior que zero." : !reg.responsavel ? "Informe o responsável." : "";
  if (err) { $("#l-erro").textContent = err; $("#l-erro").hidden = false; return; }
  const btn = $("#l-salvar"); btn.disabled = true;
  const { error } = editandoId ? await sb.from("lancamentos").update(reg).eq("id", editandoId) : await sb.from("lancamentos").insert(reg);
  btn.disabled = false;
  if (error) { $("#l-erro").textContent = erroMsg(error); $("#l-erro").hidden = false; return; }
  $("#dlg-lanc").close();
  toast(editandoId ? "Lançamento alterado." : `${reg.tipo === "saida" ? "Saída" : "Entrada"} de ${brl(valor)} registrada.`);
  if (abaAtual === "lancamentos") carregarLancamentos(); else if (abaAtual === "painel") carregarPainel(null, reg.loja_id);
  if (gavetaLoja) carregarExtrato();
});

// ---------------- CSV e impressão ----------------
function baixarCSV(nome, linhas) {
  const csv = "\uFEFF" + linhas.map((l) => l.map((c) => { const s = String(c ?? ""); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$("#btn-csv").addEventListener("click", () => baixarCSV(`lancamentos_${$("#f-de").value}_a_${$("#f-ate").value}.csv`, [
  ["Data", "Loja", "Tipo", "Categoria", "Descrição", "Responsável", "Origem", "Valor (R$)", "Criado em", "Alterado em"],
  ...lancAtuais.map((x) => [dataBR(x.data), nomeLoja(x.loja_id), x.tipo === "entrada" ? "Entrada" : "Saída", x.categoria, x.descricao,
    x.responsavel, x.origem === "crm" ? "Datacar" : "Digitado", (x.tipo === "saida" ? "-" : "") + numBR(x.valor), dataHoraBR(x.criado_em), dataHoraBR(x.alterado_em)]),
]));
function imprimir(painel) { $$("section[data-painel]").forEach((s) => s.classList.toggle("imprimir", s.dataset.painel === painel)); window.print(); }
$("#btn-imprimir").addEventListener("click", () => imprimir("lancamentos"));
$("#btn-imprimir-mensal").addEventListener("click", () => imprimir("relatorios"));

// ================= CONFERÊNCIA =================
let saldoConf = null;
async function carregarSaldoConf() {
  const loja = $("#c-loja").value, dia = $("#c-data").value;
  saldoConf = null; $("#c-saldo").textContent = "…";
  if (!loja || !dia) return;
  const { data, error } = await sb.rpc("saldo_ate", { p_loja: loja, p_data: dia });
  if (error) { $("#c-saldo").textContent = "erro"; return; }
  saldoConf = Number(data ?? 0);
  $("#c-saldo").textContent = brl(saldoConf); $("#c-saldo").className = saldoConf < 0 ? "neg" : "";
  const { data: ja } = await sb.from("conferencias").select("*").eq("loja_id", loja).eq("data", dia).maybeSingle();
  $("#c-contado").value = ja ? numBR(ja.valor_contado) : ""; $("#c-obs").value = ja?.observacao ?? "";
  mostrarDif();
}
function mostrarDif() {
  const v = lerValor($("#c-contado").value), el = $("#c-dif");
  if (saldoConf === null || Number.isNaN(v)) { el.textContent = "—"; el.className = ""; return; }
  const d = Math.round((v - saldoConf) * 100) / 100;
  el.textContent = d === 0 ? "Confere ✓" : d > 0 ? `Sobra de ${brl(d)}` : `Falta de ${brl(-d)}`;
  el.className = d === 0 ? "pos" : "neg";
}
$("#c-loja").addEventListener("change", carregarSaldoConf);
$("#c-data").addEventListener("change", carregarSaldoConf);
$("#c-contado").addEventListener("input", mostrarDif);
$("#form-conf").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const v = lerValor($("#c-contado").value);
  if (Number.isNaN(v) || v < 0 || saldoConf === null) { toast("Informe o valor contado."); return; }
  const { error } = await sb.from("conferencias").upsert({ loja_id: $("#c-loja").value, data: $("#c-data").value, valor_contado: v,
    saldo_sistema: saldoConf, observacao: $("#c-obs").value.trim() || null }, { onConflict: "loja_id,data" });
  if (error) toast(erroMsg(error)); else { toast("Conferência salva."); carregarConferencias(); }
});
async function carregarConferencias() {
  const { data, error } = await sb.from("conferencias").select("*").order("data", { ascending: false }).limit(200);
  const tb = $("#tabela-conf tbody");
  if (error) { tb.innerHTML = `<tr><td colspan="7" class="vazio erro">${esc(erroMsg(error))}</td></tr>`; return; }
  tb.innerHTML = (data || []).map((c) => { const d = Number(c.diferenca);
    return `<tr><td>${dataBR(c.data)}</td><td>${esc(nomeLoja(c.loja_id))}</td><td class="num">${brl(c.saldo_sistema)}</td>
      <td class="num">${brl(c.valor_contado)}</td><td class="num"><span class="st ${d === 0 ? "bom" : "critico"}">${d === 0 ? "✓ Confere" : (d > 0 ? "Sobra " : "Falta ") + brl(Math.abs(d))}</span></td>
      <td>${esc(c.observacao)}</td><td>${dataHoraBR(c.criado_em)}</td></tr>`; }).join("")
    || `<tr><td colspan="7" class="vazio">Nenhuma conferência registrada.</td></tr>`;
}

// ================= RESUMO MENSAL =================
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
let mensalAtual = [];
$("#r-ano").addEventListener("change", carregarMensal);
async function carregarMensal() {
  const ano = Number($("#r-ano").value);
  const { data, error } = await sb.rpc("resumo_mensal", { p_ano: ano });
  if (error) { $("#resumo-mensal").innerHTML = `<p class="erro">${esc(erroMsg(error))}</p>`; return; }
  mensalAtual = [];
  barrasAgrupadas($("#g-mensal"), MESES.map((m, i) => {
    const r = (data || []).filter((x) => x.mes === i + 1);
    return { rotulo: m, a: r.reduce((s, x) => s + Number(x.entradas), 0), b: r.reduce((s, x) => s + Number(x.saidas), 0) };
  }), 240);
  $("#titulo-impressao-mensal").textContent = `Resumo mensal de dinheiro em espécie — ${ano}`;
  $("#resumo-mensal").innerHTML = lojas.map((l) => {
    let te = 0, ts = 0;
    const linhas = MESES.map((m, i) => {
      const r = (data || []).find((x) => x.loja_id === l.id && x.mes === i + 1);
      if (!r) return "";
      const e = Number(r.entradas), s = Number(r.saidas); te += e; ts += s;
      mensalAtual.push([l.nome, `${m}/${ano}`, numBR(e), numBR(s), numBR(e - s)]);
      return `<tr><td>${m}/${ano}</td><td class="num pos">${brl(e)}</td><td class="num neg">${brl(s)}</td><td class="num ${e - s < 0 ? "neg" : ""}">${brl(e - s)}</td></tr>`;
    }).join("");
    return `<div class="card tabela-card"><div class="card-topo" style="padding:14px 16px 0"><div><h3><span style="color:${corLoja(l.id)}">●</span> ${esc(l.nome)}</h3></div></div>
      <div class="tabela-wrap"><table class="tabela"><thead><tr><th>Mês</th><th class="num">Entradas</th><th class="num">Saídas</th><th class="num">Ent. − saídas</th></tr></thead>
      <tbody>${linhas || `<tr><td colspan="4" class="vazio">Sem lançamentos em ${ano}.</td></tr>`}</tbody>
      <tfoot><tr><td>Total ${ano}</td><td class="num">${brl(te)}</td><td class="num">${brl(ts)}</td><td class="num">${brl(te - ts)}</td></tr></tfoot></table></div></div>`;
  }).join("");
}
$("#btn-csv-mensal").addEventListener("click", () =>
  baixarCSV(`resumo_mensal_${$("#r-ano").value}.csv`, [["Loja", "Mês", "Entradas (R$)", "Saídas (R$)", "Entradas - saídas (R$)"], ...mensalAtual]));

// ================= CONFIGURAÇÕES (admin) =================
async function carregarConfig() {
  $("#tabela-lojas tbody").innerHTML = lojas.map((l) => `<tr data-loja="${esc(l.id)}"><td><span style="color:${corLoja(l.id)}">●</span> ${esc(l.nome)}</td>
    <td><input type="date" value="${esc(l.data_inicio)}" data-campo="data_inicio"></td>
    <td><input type="text" inputmode="decimal" value="${numBR(l.saldo_inicial)}" data-campo="saldo_inicial"></td>
    <td class="acoes"><button data-salvar-loja>Salvar</button></td></tr>`).join("");
  carregarUsuarios(); carregarImportacoes();
}
$("#tabela-lojas").addEventListener("click", async (ev) => {
  if (!ev.target.closest("[data-salvar-loja]")) return;
  const tr = ev.target.closest("tr"), id = tr.dataset.loja;
  const saldo = lerValor($('[data-campo="saldo_inicial"]', tr).value), dataIni = $('[data-campo="data_inicio"]', tr).value;
  if (Number.isNaN(saldo) || !dataIni) { toast("Confira a data e o saldo inicial."); return; }
  if (!(await confirmar("Alterar saldo inicial?", `${nomeLoja(id)}: saldo inicial ${brl(saldo)} a partir de ${dataBR(dataIni)}. Todos os saldos dessa loja serão recalculados.`))) return;
  const { error } = await sb.from("lojas").update({ saldo_inicial: saldo, data_inicio: dataIni }).eq("id", id);
  if (error) { toast(erroMsg(error)); return; }
  const l = lojas.find((x) => x.id === id); l.saldo_inicial = saldo; l.data_inicio = dataIni;
  toast("Loja atualizada. Clique em “Atualizar agora” para importar as vendas desde a nova data.");
});
$("#u-papel").addEventListener("change", () => ($("#u-loja-label").hidden = $("#u-papel").value !== "loja"));
$("#form-usuario").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const b = ev.submitter; b.disabled = true;
  const corpo = { acao: "criar", nome: $("#u-nome").value.trim(), email: $("#u-email").value.trim(), papel: $("#u-papel").value, loja_id: $("#u-loja").value };
  const { data, error } = await sb.functions.invoke("admin-usuarios", { body: corpo });
  b.disabled = false;
  if (error || data?.erro) { toast("Não foi possível cadastrar: " + (data?.erro || erroMsg(error))); return; }
  ev.target.reset(); $("#u-loja-label").hidden = false;
  mostrarSenha(corpo.nome, corpo.email, data.senha_provisoria); carregarUsuarios();
});
function mostrarSenha(nome, email, senha) {
  aviso("Senha provisória", `<p>Passe estes dados para <b>${esc(nome)}</b>. A senha aparece só agora.</p>
    <p>Endereço: <b>${esc(location.href.split("#")[0])}</b><br>E-mail: <b>${esc(email)}</b></p>
    <div class="senha-mostrar">${esc(senha)}</div><p class="dica">No primeiro acesso, peça para clicar em “Trocar senha”.</p>`);
}
let usuariosAtuais = [];
async function carregarUsuarios() {
  const { data, error } = await sb.functions.invoke("admin-usuarios", { body: { acao: "listar" } });
  const tb = $("#tabela-usuarios tbody");
  if (error || data?.erro) { tb.innerHTML = `<tr><td colspan="6" class="vazio erro">${esc(data?.erro || erroMsg(error))}</td></tr>`; return; }
  usuariosAtuais = data.usuarios; usuariosAtuais.forEach((u) => (nomesUsuarios[u.user_id] = u.nome));
  tb.innerHTML = usuariosAtuais.map((u) => `<tr><td>${esc(u.nome)}</td><td>${esc(u.email)}</td><td>${PAPEIS[u.papel]}</td>
    <td>${u.loja_id ? esc(nomeLoja(u.loja_id)) : "Todas"}</td><td><span class="st ${u.ativo ? "bom" : "critico"}">● ${u.ativo ? "Ativo" : "Desativado"}</span></td>
    <td class="acoes">${u.user_id === eu.user_id ? "" : `<button data-senha="${u.user_id}">Nova senha</button>
      <button class="${u.ativo ? "excluir" : ""}" data-ativo="${u.user_id}">${u.ativo ? "Desativar" : "Reativar"}</button>`}</td></tr>`).join("");
}
$("#tabela-usuarios").addEventListener("click", async (ev) => {
  const bs = ev.target.closest("[data-senha]"), ba = ev.target.closest("[data-ativo]");
  const u = usuariosAtuais.find((x) => x.user_id === (bs || ba)?.dataset[bs ? "senha" : "ativo"]);
  if (!u) return;
  if (bs) {
    if (!(await confirmar("Gerar nova senha?", `A senha atual de ${u.nome} deixa de funcionar.`))) return;
    const { data, error } = await sb.functions.invoke("admin-usuarios", { body: { acao: "nova_senha", user_id: u.user_id } });
    if (error || data?.erro) toast(data?.erro || erroMsg(error)); else mostrarSenha(u.nome, u.email, data.senha_provisoria);
  } else {
    if (!(await confirmar(u.ativo ? "Desativar usuário?" : "Reativar usuário?", `${u.nome} (${u.email})`))) return;
    const { data, error } = await sb.functions.invoke("admin-usuarios", { body: { acao: "ativo", user_id: u.user_id, ativo: !u.ativo } });
    if (error || data?.erro) toast(data?.erro || erroMsg(error)); else carregarUsuarios();
  }
});
async function carregarImportacoes() {
  const { data } = await sb.from("importacoes").select("*").order("id", { ascending: false }).limit(15);
  $("#tabela-imp tbody").innerHTML = (data || []).map((i) => `<tr><td>${dataHoraBR(i.iniciado_em)}</td>
    <td>${esc({ automatica: "Automática", manual: "Botão", relatorio: "Relatório WhatsApp" }[i.origem] ?? i.origem)}</td>
    <td>${i.ok === null ? "Em andamento" : `<span class="st ${i.ok ? "bom" : "critico"}">● ${i.ok ? "OK" : "Falhou"}</span>`}</td><td>${esc(i.mensagem)}</td></tr>`).join("")
    || `<tr><td colspan="4" class="vazio">Nenhuma importação.</td></tr>`;
}

// ---------------- trocar senha ----------------
function abrirSenha() { $("#form-senha").reset(); $("#s-erro").hidden = true; $("#dlg-senha").showModal(); }
$("#btn-senha").addEventListener("click", abrirSenha);
$("#form-senha").addEventListener("submit", async (ev) => {
  if (ev.submitter?.value !== "salvar") return;
  ev.preventDefault();
  const a = $("#s-nova").value, b = $("#s-repete").value;
  const err = a.length < 8 ? "A senha precisa de pelo menos 8 caracteres." : a !== b ? "As duas senhas não são iguais." : "";
  if (err) { $("#s-erro").textContent = err; $("#s-erro").hidden = false; return; }
  const { error } = await sb.auth.updateUser({ password: a });
  if (error) { $("#s-erro").textContent = erroMsg(error); $("#s-erro").hidden = false; return; }
  $("#dlg-senha").close(); toast("Senha alterada.");
});

sb.auth.getSession().then(({ data }) => { if (!data.session) mostrarLogin(); });
