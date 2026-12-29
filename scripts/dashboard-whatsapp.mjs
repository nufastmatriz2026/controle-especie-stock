// Gera o dashboard (imagem PNG) do dinheiro em espécie para mandar no WhatsApp.
// Uso: node dashboard-whatsapp.mjs <resposta.json> <saida.png>
// resposta.json = retorno da função importar-datacar (acao=resumo), com o campo "dados".
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const [, , ENTRADA, SAIDA] = process.argv;
const R = JSON.parse(fs.readFileSync(ENTRADA, "utf8").replace(/^\uFEFF/, ""));
const D = R.dados;
const brl = (v) => "R$ " + Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fuso = { timeZone: "America/Sao_Paulo" };
const gerado = new Date(D.gerado_em);
const diaTxt = gerado.toLocaleDateString("pt-BR", { ...fuso, weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
const horaTxt = gerado.toLocaleTimeString("pt-BR", { ...fuso, hour: "2-digit", minute: "2-digit" });
const ultImp = D.ultima_importacao ? new Date(D.ultima_importacao.terminado_em).toLocaleTimeString("pt-BR", { ...fuso, hour: "2-digit", minute: "2-digit" }) : "—";
const CORES = ["#338ced", "#00a8a8", "#9887ef"];

const total = D.lojas.reduce((s, l) => s + l.saldo, 0);
const totE = D.lojas.reduce((s, l) => s + l.entradas, 0);
const totS = D.lojas.reduce((s, l) => s + l.saidas, 0);

const pctTxt = (v, t) => t ? (v / t * 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "%" : "—";
/** Anel: quanto da venda do dia entrou em dinheiro (arco proporcional real). */
function anel(v, t, cor) {
  const r = 34, c = 2 * Math.PI * r, p = t ? Math.max(0, Math.min(1, v / t)) : 0;
  return `<svg width="88" height="88" viewBox="0 0 88 88"><circle cx="44" cy="44" r="${r}" fill="none" stroke="#243049" stroke-width="8"/>
    ${p > 0 ? "" : "<!--"}<circle cx="44" cy="44" r="${r}" fill="none" stroke="${cor}" stroke-width="8" stroke-linecap="round"
      stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 44 44)"/>${p > 0 ? "" : "-->"}
    <text x="44" y="47" text-anchor="middle" font-size="16" font-weight="800" fill="#e8edf7">${pctTxt(v, t)}</text>
    <text x="44" y="62" text-anchor="middle" font-size="10" fill="#8b97b0">em dinheiro</text></svg>`;
}
function spark(serie, cor) {
  const pts = serie.map((v, i) => [i, v]).filter(([, v]) => v !== null);
  const W = 230, H = 46;
  if (pts.length < 2) return `<div class="spark-vazio">histórico de 7 dias aparece conforme os dias passam</div>`;
  const vs = pts.map(([, v]) => v), mn = Math.min(...vs), mx = Math.max(...vs), am = mx - mn || 1;
  const xy = pts.map(([i, v]) => [(i / 6) * W, H - 4 - ((v - mn) / am) * (H - 8)]);
  const linha = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const area = `${linha}L${xy.at(-1)[0]},${H}L${xy[0][0]},${H}Z`;
  const id = "g" + cor.slice(1);
  return `<svg width="${W}" height="${H}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${cor}" stop-opacity=".35"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></linearGradient></defs>
    <path d="${area}" fill="url(#${id})"/><path d="${linha}" fill="none" stroke="${cor}" stroke-width="2.5"/>
    <circle cx="${xy.at(-1)[0]}" cy="${xy.at(-1)[1]}" r="4" fill="${cor}"/></svg>`;
}
function barras() {
  const W = 920, H = 170, m = { l: 60, r: 10, t: 30, b: 34 };
  const mx = Math.max(1, ...D.lojas.flatMap((l) => [l.entradas, l.saidas]));
  const escala = (v) => (v / mx) * (H - m.t - m.b);
  const banda = (W - m.l - m.r) / D.lojas.length, bw = Math.min(70, banda * 0.28);
  const grade = [0, 0.5, 1].map((f) => {
    const y = H - m.b - f * (H - m.t - m.b);
    return `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" stroke="#243049"/>
      <text x="${m.l - 10}" y="${y + 5}" text-anchor="end" font-size="14" fill="#8b97b0">${(mx * f).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</text>`;
  }).join("");
  const bs = D.lojas.map((l, i) => {
    const cx = m.l + banda * i + banda / 2;
    const b = (v, x, cor) => {
      const h = escala(v), y = H - m.b - h;
      return `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(h, 0)}" rx="5" fill="${cor}"/>
        <text x="${x + bw / 2}" y="${y - 7}" text-anchor="middle" font-size="14" font-weight="600" fill="#e8edf7">${v ? v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }) : "0"}</text>`;
    };
    return b(l.entradas, cx - bw - 3, "#338ced") + b(l.saidas, cx + 3, "#e76624") +
      `<text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="15" fill="#c9d2e3">${esc(l.nome)}</text>`;
  }).join("");
  return `<svg width="${W}" height="${H}">${grade}${bs}</svg>`;
}
const cats = Object.entries(D.saidas_por_categoria || {}).sort((a, b) => b[1] - a[1]);
const catMax = Math.max(1, ...cats.map(([, v]) => v));
const catHtml = cats.length
  ? cats.map(([c, v]) => `<div class="hb"><span>${esc(c)}</span><div class="trilho"><i style="width:${(v / catMax) * 100}%"></i></div><b>${brl(v)}</b></div>`).join("")
  : `<div class="nada">Nenhuma saída de dinheiro lançada hoje.</div>`;
const alertas = [
  ...D.lojas.filter((l) => l.saldo < 0).map((l) => `<span class="st crit">● Saldo negativo em ${esc(l.nome)}</span>`),
  ...(R.ok === false ? [`<span class="st crit">● Falha ao importar do Datacar</span>`] : []),
];

const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;width:1080px;height:1290px;overflow:hidden;background:#0b1120;color:#e8edf7;font-family:"Segoe UI",system-ui,sans-serif}
.wrap{padding:44px 48px 36px;position:relative;overflow:hidden;height:1290px;display:flex;flex-direction:column} footer{margin-top:auto!important}
.brilho{position:absolute;width:700px;height:700px;border-radius:50%;filter:blur(110px);opacity:.28;background:radial-gradient(circle,#e76624,transparent 65%);top:-330px;right:-250px}
header{display:flex;align-items:center;gap:18px;margin-bottom:30px;position:relative}
.logo{width:64px;height:64px;border-radius:16px;background:linear-gradient(135deg,#e76624,#c4501a);display:grid;place-items:center;font-weight:800;font-size:24px}
h1{margin:0;font-size:34px;letter-spacing:-.01em} .sub{color:#8b97b0;font-size:19px;margin-top:4px}
.card{background:#141b2d;border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:24px 26px;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.total{background:linear-gradient(140deg,#3a2012 0%,#141b2d 60%);border-color:rgba(231,102,36,.45);display:flex;justify-content:space-between;align-items:center;margin-bottom:18px}
.rot{font-size:15px;text-transform:uppercase;letter-spacing:.08em;color:#8b97b0;font-weight:700}
.total .v{font-size:56px;font-weight:800;letter-spacing:-.02em;color:#ffd2b8;margin-top:6px;font-variant-numeric:tabular-nums}
.total .lado{display:grid;gap:14px;text-align:right;font-size:17px;color:#8b97b0}
.total .lado b{display:block;font-size:26px;color:#e8edf7;font-variant-numeric:tabular-nums}
.lojas{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-bottom:18px}
.loja .topo{display:flex;justify-content:space-between;align-items:center;gap:6px}
.loja .nome{font-size:19px;font-weight:700;display:flex;align-items:center;gap:9px} .loja .nome i{width:12px;height:12px;border-radius:4px;background:var(--c)}
.loja .nome{margin-bottom:12px} .loja .v{font-size:25px;font-weight:800;margin:2px 0 6px;white-space:nowrap;font-variant-numeric:tabular-nums}
.mini{font-size:14px;color:#8b97b0} .mini b{color:#e8edf7;font-variant-numeric:tabular-nums}
.mes{border-top:1px solid rgba(255,255,255,.08);margin:14px 0 12px;padding-top:12px}
.mesv{display:flex;align-items:center;justify-content:space-between;margin:4px 0 2px} .mesv b{font-size:22px;font-variant-numeric:tabular-nums}
.pill{background:color-mix(in srgb,var(--c) 22%,transparent);color:#e8edf7;border:1px solid var(--c);border-radius:99px;padding:4px 12px;font-size:16px;font-weight:800}
.linhas b.neg{color:#ff7b7c}
.linhas{display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:14px;color:#8b97b0;margin-bottom:12px}
.linhas b{display:block;font-size:17px;color:#e8edf7;font-variant-numeric:tabular-nums}
.linhas b.e{color:#7db8f7} .linhas b.s{color:#f5a272}
.spark-vazio{font-size:13px;color:#5d6880;height:46px;display:flex;align-items:center}
.duas{display:grid;grid-template-columns:1fr;gap:18px}
h3{margin:0 0 4px;font-size:20px} .h3sub{color:#8b97b0;font-size:14px;margin-bottom:14px}
.leg{display:flex;gap:22px;font-size:15px;color:#8b97b0;margin-top:6px} .leg span{display:flex;align-items:center;gap:8px} .leg i{width:13px;height:13px;border-radius:4px;background:var(--c)}
.hb{display:grid;grid-template-columns:210px 1fr 150px;gap:14px;align-items:center;margin:8px 0;font-size:17px}
.trilho{height:14px;background:#243049;border-radius:7px;overflow:hidden} .trilho i{display:block;height:100%;background:#e76624;border-radius:7px}
.hb b{text-align:right;font-variant-numeric:tabular-nums} .nada{color:#8b97b0;font-size:17px;padding:8px 0}
.alertas{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px} .st{padding:8px 14px;border-radius:99px;font-size:15px;font-weight:700}
.st.crit{background:rgba(220,60,61,.18);color:#ff9a9a}
footer{margin-top:26px;padding-top:18px;border-top:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;gap:20px;color:#8b97b0;font-size:15px}
footer b{color:#e8edf7}
</style></head><body><div class="wrap"><div class="brilho"></div>
<header><div class="logo">R$</div><div><h1>Dinheiro em espécie</h1><div class="sub">Stock Pneus · ${esc(diaTxt)} · ${horaTxt}</div></div></header>
<div class="card total"><div><div class="rot">Total em caixa · 3 lojas</div><div class="v">${brl(total)}</div>${alertas.length ? `<div class="alertas">${alertas.join("")}</div>` : ""}</div>
  <div class="lado"><div>Entradas hoje<b style="color:#7db8f7">${brl(totE)}</b></div><div>Saídas hoje<b style="color:#f5a272">${brl(totS)}</b></div></div></div>
<div class="lojas">${D.lojas.map((l, i) => `<div class="card loja" style="--c:${CORES[i]}">
  <div class="nome"><i></i>${esc(l.nome)}</div>
  <div class="topo"><div><div class="mini">Venda do dia</div><div class="v">${l.fat_dia == null ? "—" : brl(l.fat_dia)}</div>
    <div class="mini">Dinheiro hoje <b>${l.dinheiro_dia == null ? "—" : brl(l.dinheiro_dia)}</b></div></div>
  ${anel(l.dinheiro_dia ?? 0, l.fat_dia, CORES[i])}</div>
  <div class="mes"><div class="mini">Dinheiro no mês</div><div class="mesv"><b>${l.dinheiro_mes == null ? "—" : brl(l.dinheiro_mes)}</b>
    <span class="pill">${pctTxt(l.dinheiro_mes ?? 0, l.fat_mes)}</span></div><div class="mini">do faturamento do mês</div></div>
  <div class="linhas"><div>Saldo em caixa<b class="${l.saldo < 0 ? "neg" : ""}">${brl(l.saldo)}</b></div><div>Saídas hoje<b class="s">${brl(l.saidas)}</b></div></div>
  </div>`).join("")}</div>
<div class="duas">
  <div class="card"><h3>Entradas x saídas de hoje</h3><div class="h3sub">Por loja, em R$</div>${barras()}
    <div class="leg"><span style="--c:#338ced"><i></i>Entradas</span><span style="--c:#e76624"><i></i>Saídas</span></div></div>
  <div class="card"><h3>Saídas de hoje por tipo</h3>${catHtml}</div>
</div>

<footer><div><b>Fonte: Datacar via API</b> · faturamento e vendas em dinheiro<br>Saídas: lançadas no sistema de controle de espécie</div>
<div style="text-align:right">Última importação do Datacar: <b>${ultImp}</b><br>% = venda recebida em dinheiro ÷ faturamento (peças + serviços)</div></footer>
</div></body></html>`;

const htmlArq = SAIDA.replace(/\.png$/i, ".html");
fs.writeFileSync(htmlArq, html, "utf8");
const navegadores = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"];
const nav = navegadores.find((p) => fs.existsSync(p));
if (!nav) throw new Error("Chrome/Edge não encontrado para gerar a imagem");
const perfil = fs.mkdtempSync(path.join(process.env.TEMP || ".", "dash-"));
execFileSync(nav, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
  `--user-data-dir=${perfil}`, "--window-size=1080,1290", `--screenshot=${path.resolve(SAIDA)}`,
  "file:///" + path.resolve(htmlArq).replace(/\\/g, "/")], { stdio: "ignore", timeout: 60000 });
fs.rmSync(perfil, { recursive: true, force: true });
console.log(JSON.stringify({ ok: true, png: path.resolve(SAIDA) }));
