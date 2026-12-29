// Controle de dinheiro em espécie — Stock Pneus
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

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const numBR = (n) => Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dataBR = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const dataHoraBR = (ts) => (ts ? new Date(ts).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "");
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const inicioMes = () => hoje().slice(0, 8) + "01";
/** "1.234,56" / "1234.56" / "1234,5" -> número (ou NaN) */
function lerValor(txt) {
  let t = String(txt ?? "").trim().replace(/[R$\s]/g, "");
  if (!t) return NaN;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

let eu = null;            // { user_id, nome, papel, loja_id }
let lojas = [];           // lojas visíveis para o usuário
let nomesUsuarios = {};   // user_id -> nome (só admin enxerga todos)
let lancAtuais = [];      // lançamentos da lista filtrada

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
function aviso(titulo, html) {
  $("#aviso-titulo").textContent = titulo; $("#aviso-texto").innerHTML = html; $("#dlg-aviso").showModal();
}
function erroMsg(e) {
  const m = e?.message || String(e);
  if (/row-level security|permission denied/i.test(m)) return "Você não tem permissão para essa operação.";
  if (/Invalid login credentials/i.test(m)) return "E-mail ou senha incorretos.";
  return m;
}

// ---------------- login ----------------
$("#form-login").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const btn = ev.submitter; btn.disabled = true; $("#login-erro").hidden = true;
  const { error } = await sb.auth.signInWithPassword({ email: $("#login-email").value.trim(), password: $("#login-senha").value });
  btn.disabled = false;
  if (error) { $("#login-erro").textContent = erroMsg(error); $("#login-erro").hidden = false; }
});
$("#btn-sair").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });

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
  $("#usuario-nome").textContent = `${eu.nome} · ${PAPEIS[eu.papel]}${eu.loja_id ? " · " + nomeLoja(eu.loja_id) : ""}`;
  $$("[data-so-admin]").forEach((el) => (el.hidden = eu.papel !== "admin"));
  $$("[data-pode-lancar]").forEach((el) => (el.hidden = eu.papel === "leitura"));
  montarSelects();
  $("#painel-data").value = hoje();
  $("#f-de").value = inicioMes(); $("#f-ate").value = hoje();
  $("#c-data").value = hoje();
  await Promise.all([carregarStatus(), carregarPainel()]);
  setInterval(() => { carregarStatus(); if (abaAtual === "painel") carregarPainel(); }, 5 * 60 * 1000);
}

const nomeLoja = (id) => lojas.find((l) => l.id === id)?.nome ?? id;
const podeLancar = (lojaId) => eu.papel === "admin" || (eu.papel === "loja" && eu.loja_id === lojaId);

function opcoesLojas(sel, { todas = false, soLancaveis = false } = {}) {
  const lista = soLancaveis ? lojas.filter((l) => podeLancar(l.id)) : lojas;
  sel.innerHTML = (todas && lista.length > 1 ? `<option value="">Todas</option>` : "") +
    lista.map((l) => `<option value="${esc(l.id)}">${esc(l.nome)}</option>`).join("");
}
function montarSelects() {
  opcoesLojas($("#f-loja"), { todas: true });
  opcoesLojas($("#c-loja"));
  opcoesLojas($("#l-loja"), { soLancaveis: true });
  opcoesLojas($("#u-loja"));
  const cats = [...new Set([...CATEGORIAS.entrada, ...CATEGORIAS.saida])];
  $("#f-categoria").innerHTML = `<option value="">Todas</option>` + cats.map((c) => `<option>${esc(c)}</option>`).join("");
  const ano = Number(hoje().slice(0, 4));
  $("#r-ano").innerHTML = [ano, ano - 1, ano - 2].map((a) => `<option>${a}</option>`).join("");
}

// ---------------- abas ----------------
let abaAtual = "painel";
$("#abas").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-aba]"); if (!b) return;
  abaAtual = b.dataset.aba;
  $$("#abas button").forEach((x) => x.classList.toggle("ativa", x === b));
  $$("section[data-painel]").forEach((s) => (s.hidden = s.dataset.painel !== abaAtual));
  ({ painel: carregarPainel, lancamentos: carregarLancamentos, conferencia: () => { carregarSaldoConf(); carregarConferencias(); },
     relatorios: carregarMensal, config: carregarConfig })[abaAtual]?.();
});

// ---------------- status da importação ----------------
async function carregarStatus() {
  const { data } = await sb.from("importacoes").select("*").order("id", { ascending: false }).limit(1);
  const u = data?.[0];
  if (!u) { $("#status-texto").textContent = "Nenhuma importação do Datacar ainda."; $("#aviso-falha").hidden = true; return; }
  const quando = dataHoraBR(u.terminado_em || u.iniciado_em);
  $("#status-texto").textContent = `Última atualização do Datacar: ${quando}` + (u.ok ? ` · ${u.mensagem ?? ""}` : "");
  const falhou = u.ok === false;
  $("#aviso-falha").hidden = !falhou;
  if (falhou) $("#aviso-falha").textContent = `⚠️ A última importação do Datacar falhou (${quando}): ${u.mensagem}. As vendas em dinheiro podem estar desatualizadas.`;
}
$("#btn-atualizar").addEventListener("click", async (ev) => {
  const b = ev.currentTarget; b.disabled = true; b.textContent = "Atualizando…";
  const { data, error } = await sb.functions.invoke("importar-datacar", { body: { acao: "importar" } });
  b.disabled = false; b.textContent = "↻ Atualizar agora";
  if (error) toast("Falha ao atualizar: " + erroMsg(error));
  else toast(data.ok ? `Atualizado: ${data.mensagem}` : `Falha: ${data.mensagem}`);
  await carregarStatus();
  ({ painel: carregarPainel, lancamentos: carregarLancamentos })[abaAtual]?.();
});

// ---------------- painel ----------------
$("#painel-data").addEventListener("change", carregarPainel);
async function carregarPainel() {
  const dia = $("#painel-data").value || hoje();
  const { data, error } = await sb.rpc("saldos_lojas", { p_data: dia });
  if (error) { $("#cards").innerHTML = `<p class="erro">${esc(erroMsg(error))}</p>`; return; }
  const dif = (n) => (Number(n) < 0 ? "neg" : "");
  let tot = 0, te = 0, ts = 0;
  const cards = (data || []).map((l) => {
    tot += Number(l.saldo); te += Number(l.entradas_dia); ts += Number(l.saidas_dia);
    return `<div class="card"><h3>${esc(l.nome)}</h3>
      <div class="saldo ${dif(l.saldo)}">${brl(l.saldo)}</div>
      <div class="linha"><span>Entradas no dia</span><span class="pos">${brl(l.entradas_dia)}</span></div>
      <div class="linha"><span>Saídas no dia</span><span class="neg">${brl(l.saidas_dia)}</span></div></div>`;
  });
  if ((data || []).length > 1) cards.push(`<div class="card total"><h3>Total das ${data.length} lojas</h3>
      <div class="saldo ${dif(tot)}">${brl(tot)}</div>
      <div class="linha"><span>Entradas no dia</span><span>${brl(te)}</span></div>
      <div class="linha"><span>Saídas no dia</span><span>${brl(ts)}</span></div></div>`);
  $("#cards").innerHTML = cards.join("") || `<p class="dica">Nenhuma loja liberada para você.</p>`;
}

// ---------------- lançamentos ----------------
$("#filtros").addEventListener("change", carregarLancamentos);
async function carregarLancamentos() {
  let q = sb.from("lancamentos").select("*").order("data", { ascending: false }).order("criado_em", { ascending: false }).limit(5000);
  const f = { loja: $("#f-loja").value, de: $("#f-de").value, ate: $("#f-ate").value, tipo: $("#f-tipo").value, cat: $("#f-categoria").value, origem: $("#f-origem").value };
  if (f.loja) q = q.eq("loja_id", f.loja);
  if (f.de) q = q.gte("data", f.de);
  if (f.ate) q = q.lte("data", f.ate);
  if (f.tipo) q = q.eq("tipo", f.tipo);
  if (f.cat) q = q.eq("categoria", f.cat);
  if (f.origem) q = q.eq("origem", f.origem);
  const { data, error } = await q;
  const tb = $("#tabela-lanc tbody");
  if (error) { tb.innerHTML = `<tr><td colspan="9" class="vazio erro">${esc(erroMsg(error))}</td></tr>`; return; }
  lancAtuais = data || [];
  const ent = lancAtuais.filter((x) => x.tipo === "entrada").reduce((s, x) => s + Number(x.valor), 0);
  const sai = lancAtuais.filter((x) => x.tipo === "saida").reduce((s, x) => s + Number(x.valor), 0);
  $("#totais-lanc").innerHTML = `<span>${lancAtuais.length} lançamento(s)</span><span>Entradas: <b class="pos">${brl(ent)}</b></span>
    <span>Saídas: <b class="neg">${brl(sai)}</b></span><span>Entradas − saídas: <b class="${ent - sai < 0 ? "neg" : ""}">${brl(ent - sai)}</b></span>`;
  $("#titulo-impressao-lanc").textContent = `Lançamentos em dinheiro — ${f.loja ? nomeLoja(f.loja) : "todas as lojas"} — ${dataBR(f.de)} a ${dataBR(f.ate)}`;
  tb.innerHTML = lancAtuais.length ? lancAtuais.map((x) => {
    const editavel = podeLancar(x.loja_id) && (x.origem === "manual" || eu.papel === "admin");
    const autoria = `Criado ${x.origem === "crm" ? "pela importação do Datacar" : "por " + (nomesUsuarios[x.criado_por] ?? "usuário")} em ${dataHoraBR(x.criado_em)}` +
      (x.alterado_em ? ` · alterado por ${nomesUsuarios[x.alterado_por] ?? "usuário"} em ${dataHoraBR(x.alterado_em)}` : "");
    return `<tr title="${esc(autoria)}"><td>${dataBR(x.data)}</td><td>${esc(nomeLoja(x.loja_id))}</td>
      <td><span class="selo ${x.tipo}">${x.tipo === "entrada" ? "Entrada" : "Saída"}</span></td>
      <td>${esc(x.categoria)}</td><td>${esc(x.descricao)}</td><td>${esc(x.responsavel)}</td>
      <td><span class="selo ${x.origem}">${x.origem === "crm" ? "Datacar" : "Digitado"}</span></td>
      <td class="num ${x.tipo === "saida" ? "neg" : "pos"}">${x.tipo === "saida" ? "−" : ""}${brl(x.valor)}</td>
      <td class="acoes nao-imprimir">${editavel ? `<button data-editar="${x.id}">Editar</button><button class="excluir" data-excluir="${x.id}">Excluir</button>` : ""}</td></tr>`;
  }).join("") : `<tr><td colspan="9" class="vazio">Nenhum lançamento no período.</td></tr>`;
}

$("#tabela-lanc").addEventListener("click", async (ev) => {
  const ed = ev.target.closest("[data-editar]"), ex = ev.target.closest("[data-excluir]");
  if (ed) abrirLancamento(lancAtuais.find((x) => x.id === ed.dataset.editar));
  if (ex) {
    const x = lancAtuais.find((y) => y.id === ex.dataset.excluir);
    const ok = await confirmar("Excluir lançamento?", `${dataBR(x.data)} · ${nomeLoja(x.loja_id)} · ${x.categoria} · ${brl(x.valor)}. Essa ação não pode ser desfeita.`);
    if (!ok) return;
    const { error } = await sb.from("lancamentos").delete().eq("id", x.id);
    if (error) toast(erroMsg(error)); else { toast("Lançamento excluído."); carregarLancamentos(); }
  }
});

let editandoId = null;
function preencherCategorias(tipo, atual) {
  $("#l-categoria").innerHTML = CATEGORIAS[tipo].map((c) => `<option ${c === atual ? "selected" : ""}>${esc(c)}</option>`).join("");
}
$$('input[name="l-tipo"]').forEach((r) => r.addEventListener("change", () => preencherCategorias(r.value)));
$("#btn-novo").addEventListener("click", () => abrirLancamento(null));

function abrirLancamento(x) {
  editandoId = x?.id ?? null;
  $("#dlg-lanc-titulo").textContent = x ? "Editar lançamento" : "Novo lançamento";
  $("#l-data").value = x?.data ?? hoje();
  $("#l-loja").value = x?.loja_id ?? eu.loja_id ?? lojas.find((l) => podeLancar(l.id))?.id ?? "";
  const tipo = x?.tipo ?? "saida";
  $(`input[name="l-tipo"][value="${tipo}"]`).checked = true;
  preencherCategorias(tipo, x?.categoria);
  $("#l-descricao").value = x?.descricao ?? "";
  $("#l-valor").value = x ? numBR(x.valor) : "";
  $("#l-responsavel").value = x?.responsavel ?? eu.nome;
  $("#l-autoria").textContent = x ? (x.origem === "crm" ? "Lançamento importado do Datacar." : "") : "";
  $("#l-erro").hidden = true;
  $("#dlg-lanc").showModal();
}

$("#form-lanc").addEventListener("submit", async (ev) => {
  if (ev.submitter?.value !== "salvar") return;
  ev.preventDefault();
  const valor = lerValor($("#l-valor").value);
  const reg = {
    data: $("#l-data").value, loja_id: $("#l-loja").value, tipo: $('input[name="l-tipo"]:checked').value,
    categoria: $("#l-categoria").value, descricao: $("#l-descricao").value.trim() || null,
    valor, responsavel: $("#l-responsavel").value.trim(),
  };
  const err = !reg.data ? "Informe a data." : !reg.loja_id ? "Escolha a loja." : !(valor > 0) ? "Informe um valor maior que zero." : !reg.responsavel ? "Informe o responsável." : "";
  if (err) { $("#l-erro").textContent = err; $("#l-erro").hidden = false; return; }
  const btn = $("#l-salvar"); btn.disabled = true;
  const { error } = editandoId ? await sb.from("lancamentos").update(reg).eq("id", editandoId) : await sb.from("lancamentos").insert(reg);
  btn.disabled = false;
  if (error) { $("#l-erro").textContent = erroMsg(error); $("#l-erro").hidden = false; return; }
  $("#dlg-lanc").close();
  toast(editandoId ? "Lançamento alterado." : "Lançamento salvo.");
  if (abaAtual === "lancamentos") carregarLancamentos(); else carregarPainel();
});

// ---------------- CSV e impressão ----------------
function baixarCSV(nome, linhas) {
  const csv = "\uFEFF" + linhas.map((l) => l.map((c) => {
    const s = String(c ?? ""); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$("#btn-csv").addEventListener("click", () => {
  baixarCSV(`lancamentos_${$("#f-de").value}_a_${$("#f-ate").value}.csv`, [
    ["Data", "Loja", "Tipo", "Categoria", "Descrição", "Responsável", "Origem", "Valor (R$)", "Criado em", "Alterado em"],
    ...lancAtuais.map((x) => [dataBR(x.data), nomeLoja(x.loja_id), x.tipo === "entrada" ? "Entrada" : "Saída", x.categoria, x.descricao,
      x.responsavel, x.origem === "crm" ? "Datacar" : "Digitado", (x.tipo === "saida" ? "-" : "") + numBR(x.valor), dataHoraBR(x.criado_em), dataHoraBR(x.alterado_em)]),
  ]);
});
function imprimir(painel) {
  $$("section[data-painel]").forEach((s) => s.classList.toggle("imprimir", s.dataset.painel === painel));
  window.print();
}
$("#btn-imprimir").addEventListener("click", () => imprimir("lancamentos"));
$("#btn-imprimir-mensal").addEventListener("click", () => imprimir("relatorios"));

// ---------------- conferência ----------------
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
  const { error } = await sb.from("conferencias").upsert({
    loja_id: $("#c-loja").value, data: $("#c-data").value, valor_contado: v, saldo_sistema: saldoConf,
    observacao: $("#c-obs").value.trim() || null,
  }, { onConflict: "loja_id,data" });
  if (error) toast(erroMsg(error)); else { toast("Conferência salva."); carregarConferencias(); }
});
async function carregarConferencias() {
  const { data, error } = await sb.from("conferencias").select("*").order("data", { ascending: false }).limit(200);
  const tb = $("#tabela-conf tbody");
  if (error) { tb.innerHTML = `<tr><td colspan="7" class="vazio erro">${esc(erroMsg(error))}</td></tr>`; return; }
  tb.innerHTML = (data || []).map((c) => {
    const d = Number(c.diferenca);
    return `<tr><td>${dataBR(c.data)}</td><td>${esc(nomeLoja(c.loja_id))}</td><td class="num">${brl(c.saldo_sistema)}</td>
      <td class="num">${brl(c.valor_contado)}</td><td class="num ${d === 0 ? "pos" : "neg"}">${d === 0 ? "Confere" : (d > 0 ? "Sobra " : "Falta ") + brl(Math.abs(d))}</td>
      <td>${esc(c.observacao)}</td><td>${dataHoraBR(c.criado_em)}</td></tr>`;
  }).join("") || `<tr><td colspan="7" class="vazio">Nenhuma conferência registrada.</td></tr>`;
}

// ---------------- resumo mensal ----------------
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
let mensalAtual = [];
$("#r-ano").addEventListener("change", carregarMensal);
async function carregarMensal() {
  const ano = Number($("#r-ano").value);
  const { data, error } = await sb.rpc("resumo_mensal", { p_ano: ano });
  if (error) { $("#resumo-mensal").innerHTML = `<p class="erro">${esc(erroMsg(error))}</p>`; return; }
  mensalAtual = [];
  const html = lojas.map((l) => {
    let te = 0, ts = 0;
    const linhas = MESES.map((m, i) => {
      const r = (data || []).find((x) => x.loja_id === l.id && x.mes === i + 1);
      if (!r) return "";
      const e = Number(r.entradas), s = Number(r.saidas); te += e; ts += s;
      mensalAtual.push([l.nome, `${m}/${ano}`, numBR(e), numBR(s), numBR(e - s)]);
      return `<tr><td>${m}/${ano}</td><td class="num pos">${brl(e)}</td><td class="num neg">${brl(s)}</td><td class="num ${e - s < 0 ? "neg" : ""}">${brl(e - s)}</td></tr>`;
    }).join("");
    return `<h2>${esc(l.nome)}</h2><div class="tabela-wrap"><table class="tabela">
      <thead><tr><th>Mês</th><th class="num">Entradas</th><th class="num">Saídas</th><th class="num">Entradas − saídas</th></tr></thead>
      <tbody>${linhas || `<tr><td colspan="4" class="vazio">Sem lançamentos em ${ano}.</td></tr>`}</tbody>
      <tfoot><tr><td>Total ${ano}</td><td class="num">${brl(te)}</td><td class="num">${brl(ts)}</td><td class="num">${brl(te - ts)}</td></tr></tfoot></table></div>`;
  }).join("");
  $("#resumo-mensal").innerHTML = `<div class="titulo-impressao">Resumo mensal de dinheiro em espécie — ${ano}</div>` + html;
}
$("#btn-csv-mensal").addEventListener("click", () =>
  baixarCSV(`resumo_mensal_${$("#r-ano").value}.csv`, [["Loja", "Mês", "Entradas (R$)", "Saídas (R$)", "Entradas - saídas (R$)"], ...mensalAtual]));

// ---------------- configurações (admin) ----------------
async function carregarConfig() {
  $("#tabela-lojas tbody").innerHTML = lojas.map((l) => `<tr data-loja="${esc(l.id)}"><td>${esc(l.nome)}</td>
    <td><input type="date" value="${esc(l.data_inicio)}" data-campo="data_inicio"></td>
    <td><input type="text" inputmode="decimal" value="${numBR(l.saldo_inicial)}" data-campo="saldo_inicial"></td>
    <td><button class="btn pequeno" data-salvar-loja>Salvar</button></td></tr>`).join("");
  carregarUsuarios(); carregarImportacoes();
}
$("#tabela-lojas").addEventListener("click", async (ev) => {
  if (!ev.target.closest("[data-salvar-loja]")) return;
  const tr = ev.target.closest("tr"), id = tr.dataset.loja;
  const saldo = lerValor($('[data-campo="saldo_inicial"]', tr).value), dataIni = $('[data-campo="data_inicio"]', tr).value;
  if (Number.isNaN(saldo) || !dataIni) { toast("Confira a data e o saldo inicial."); return; }
  const ok = await confirmar("Alterar saldo inicial?", `${nomeLoja(id)}: saldo inicial ${brl(saldo)} a partir de ${dataBR(dataIni)}. Todos os saldos dessa loja serão recalculados.`);
  if (!ok) return;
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
  mostrarSenha(corpo.nome, corpo.email, data.senha_provisoria);
  carregarUsuarios();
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
  usuariosAtuais = data.usuarios;
  usuariosAtuais.forEach((u) => (nomesUsuarios[u.user_id] = u.nome));
  tb.innerHTML = usuariosAtuais.map((u) => `<tr><td>${esc(u.nome)}</td><td>${esc(u.email)}</td><td>${PAPEIS[u.papel]}</td>
    <td>${u.loja_id ? esc(nomeLoja(u.loja_id)) : "Todas"}</td><td>${u.ativo ? "Ativo" : "Desativado"}</td>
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
    <td>${i.ok === null ? "Em andamento" : i.ok ? "✓ OK" : "⚠️ Falhou"}</td><td>${esc(i.mensagem)}</td></tr>`).join("")
    || `<tr><td colspan="4" class="vazio">Nenhuma importação.</td></tr>`;
}

// ---------------- trocar senha ----------------
$("#btn-senha").addEventListener("click", () => { $("#form-senha").reset(); $("#s-erro").hidden = true; $("#dlg-senha").showModal(); });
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

// sem sessão salva -> tela de login
sb.auth.getSession().then(({ data }) => { if (!data.session) mostrarLogin(); });
