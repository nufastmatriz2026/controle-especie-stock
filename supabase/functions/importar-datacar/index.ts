// Importa do Datacar (somente leitura) as vendas recebidas em DINHEIRO das 3 lojas.
// Ações (POST JSON ou GET ?acao=):
//   importar  -> busca de max(data_inicio, hoje-3) até hoje; admin pode passar "desde"
//   resumo    -> importa e devolve o texto do relatório para o WhatsApp (só agendador/admin)
import { admin, cors, hojeBR, identificar, json } from "../_shared/comum.ts";

const BASE = "https://datacarapi.datalog.com.br";
const OPERADOR = Deno.env.get("DATACAR_OPERADOR") ?? "";
const FORMA_DINHEIRO = "dinheiro";

type Venda = {
  venda_Id: number | string; venda_Numero?: number | string; venda_DtEncerramento?: string;
  vendedor_Nome?: string; recebimentos?: Array<{ forma: string; valor: number }>;
};
type Loja = { id: string; nome: string; cod_datacar: string; saldo_inicial: number; data_inicio: string; ordem: number };

/** O Datacar devolve "DD/MM/AAAA" (às vezes com hora); aceita também "AAAA-MM-DD". */
function dataISO(s?: string): string | null {
  const t = (s ?? "").trim();
  let m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

async function buscarVendas(cod: string, dtIni: string, dtFim: string): Promise<Venda[]> {
  const token = Deno.env.get(`DATACAR_TOKEN_${cod}`);
  if (!token) throw new Error(`chave do Datacar da loja ${cod} não cadastrada`);
  const todas: Venda[] = [];
  for (let pag = 1; pag <= 200; pag++) {
    const q = new URLSearchParams({ token, codEmp: cod, idOperador: OPERADOR, tipoPeriodo: "encerramento",
      dtIni, dtFim, recebimentos: "1", produtosServicos: "0", noPagina: String(pag) });
    let r: Response | undefined;
    for (let t = 1; t <= 3; t++) {                       // erro passageiro: tenta de novo
      r = await fetch(`${BASE}/ospedido?${q}`);
      if (r.ok || ![429, 500, 502, 503, 504].includes(r.status)) break;
      await new Promise((ok) => setTimeout(ok, 1500 * t));
    }
    if (r!.status === 400 && pag > 1 && todas.length % 50 === 0) break; // API responde 400 após a última página
    if (!r!.ok) throw new Error(`Datacar respondeu HTTP ${r!.status} (loja ${cod})`);
    const lote = await r!.json() as Venda[];
    todas.push(...lote);
    if (lote.length < 50) break;
  }
  return todas;
}

async function importar(sb: ReturnType<typeof admin>, origem: string, desde?: string) {
  const { data: imp } = await sb.from("importacoes").insert({ origem }).select("id").single();
  const hoje = hojeBR();
  const limite = hojeBR(-3);
  let inseridos = 0;
  const erros: string[] = [];
  const { data: lojas } = await sb.from("lojas").select("*").order("ordem");
  for (const l of (lojas ?? []) as Loja[]) {
    let dtIni = desde ?? (l.data_inicio > limite ? l.data_inicio : limite);
    if (dtIni < l.data_inicio) dtIni = l.data_inicio;
    if (dtIni > hoje) continue;
    try {
      const vendas = await buscarVendas(l.cod_datacar, dtIni, hoje);
      const linhas = [];
      for (const v of vendas) {
        const data = dataISO(v.venda_DtEncerramento);
        if (!data || data < l.data_inicio) continue;
        const din = (v.recebimentos ?? []).filter((r) => r.forma.trim().toLowerCase() === FORMA_DINHEIRO && r.valor > 0);
        din.forEach((r, i) => linhas.push({
          data, loja_id: l.id, tipo: "entrada", categoria: "Venda em dinheiro",
          descricao: `Venda OS/Pedido ${v.venda_Numero ?? v.venda_Id}`,
          valor: Math.round(r.valor * 100) / 100, responsavel: v.vendedor_Nome ?? null,
          origem: "crm", crm_chave: `${l.cod_datacar}:${v.venda_Id}:${i}`,
        }));
      }
      if (linhas.length) {
        const { data: ins, error } = await sb.from("lancamentos")
          .upsert(linhas, { onConflict: "crm_chave", ignoreDuplicates: true }).select("id");
        if (error) throw new Error(error.message);
        inseridos += ins?.length ?? 0;
      }
    } catch (e) {
      erros.push(`${l.nome}: ${(e as Error).message}`);
    }
  }
  const ok = erros.length === 0;
  const mensagem = ok ? `${inseridos} venda(s) em dinheiro nova(s)` : erros.join(" | ");
  await sb.from("importacoes").update({ terminado_em: new Date().toISOString(), ok, inseridos, mensagem }).eq("id", imp!.id);
  return { ok, inseridos, mensagem };
}

type Fat = { fat_dia: number | null; dinheiro_dia: number | null; fat_mes: number | null; dinheiro_mes: number | null };

/** Faturamento (peças + serviços) e dinheiro recebido, pelo resumo da empresa do Datacar. */
async function resumoEmpresa(cod: string, dtIni: string, dtFim: string) {
  const token = Deno.env.get(`DATACAR_TOKEN_${cod}`);
  if (!token) throw new Error(`chave do Datacar da loja ${cod} não cadastrada`);
  const q = new URLSearchParams({ token, codEmp: cod, idOperador: OPERADOR, dtIni, dtFim });
  for (let t = 1; t <= 3; t++) {
    const r = await fetch(`${BASE}/resumoempresa?${q}`);
    if (r.ok) {
      const j = await r.json();
      const d = Array.isArray(j) ? j[0] : j;
      return { fat: Number(d?.pecasVl ?? 0) + Number(d?.servicosVl ?? 0), dinheiro: Number(d?.especieVlRec ?? 0) };
    }
    if (![429, 500, 502, 503, 504].includes(r.status)) throw new Error(`HTTP ${r.status}`);
    await new Promise((ok) => setTimeout(ok, 1500 * t));
  }
  throw new Error("Datacar não respondeu");
}

/** Venda do dia e acumulado do mês de cada loja (2 consultas por loja). Falha vira null. */
async function faturamentos(sb: ReturnType<typeof admin>): Promise<Record<string, Fat>> {
  const hoje = hojeBR();
  const inicioMes = hoje.slice(0, 8) + "01";
  const { data: lojas } = await sb.from("lojas").select("id, cod_datacar");
  const res: Record<string, Fat> = {};
  await Promise.all((lojas ?? []).map(async (l) => {
    const [dia, mes] = await Promise.all([
      resumoEmpresa(l.cod_datacar, hoje, hoje).catch(() => null),
      resumoEmpresa(l.cod_datacar, inicioMes, hoje).catch(() => null),
    ]);
    res[l.id] = { fat_dia: dia?.fat ?? null, dinheiro_dia: dia?.dinheiro ?? null, fat_mes: mes?.fat ?? null, dinheiro_mes: mes?.dinheiro ?? null };
  }));
  return res;
}

const pct = (v: number, t: number | null) => t ? (v / t * 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "%" : "—";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

async function resumo(sb: ReturnType<typeof admin>, imp: { ok: boolean; mensagem: string }, fat: Record<string, Fat>) {
  const { data: saldos, error } = await sb.rpc("saldos_lojas", { p_data: hojeBR() });
  if (error) throw new Error(error.message);
  const agora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date());
  const partes = [`💵 *Dinheiro em espécie — Stock Pneus*`, `🕒 ${agora}`, ""];
  let total = 0;
  for (const l of saldos ?? []) {
    const saldo = Number(l.saldo);
    total += saldo;
    partes.push(`🏪 *${l.nome}*`, `Saldo: *${brl(saldo)}*${saldo < 0 ? " ⚠️ NEGATIVO" : ""}`,
      `Hoje: entradas ${brl(Number(l.entradas_dia))} · saídas ${brl(Number(l.saidas_dia))}`);
    const f = fat[l.loja_id];
    if (f?.fat_dia != null) partes.push(`Venda do dia: ${brl(f.fat_dia)} · em dinheiro ${pct(f.dinheiro_dia ?? 0, f.fat_dia)}`);
    if (f?.fat_mes != null) partes.push(`Dinheiro no mês: ${brl(f.dinheiro_mes ?? 0)} · ${pct(f.dinheiro_mes ?? 0, f.fat_mes)} do faturamento`);
    partes.push("");
  }
  partes.push(`💰 *Total das 3 lojas: ${brl(total)}*`);
  if (!imp.ok) partes.push("", `⚠️ Falha ao importar do Datacar: ${imp.mensagem}`);
  partes.push("", "_Fonte: Datacar via API (faturamento e vendas em dinheiro) · saídas lançadas no sistema_");
  return partes.join("\n");
}

/** Números para o dashboard do WhatsApp: saldos, dia, 7 dias e saídas de hoje por categoria. */
async function dadosPainel(sb: ReturnType<typeof admin>, fat: Record<string, Fat>) {
  const hoje = hojeBR();
  const dias = Array.from({ length: 7 }, (_, i) => hojeBR(i - 6));
  const series = await Promise.all(dias.map((d) => sb.rpc("saldos_lojas", { p_data: d }).then((r) => r.data ?? [])));
  const { data: movs } = await sb.from("lancamentos").select("loja_id, tipo, categoria, valor, origem").eq("data", hoje);
  const { data: lojas } = await sb.from("lojas").select("id, data_inicio");
  const inicio = Object.fromEntries((lojas ?? []).map((l) => [l.id, l.data_inicio]));
  const atual = series[6];
  const porCategoria: Record<string, number> = {};
  for (const m of movs ?? []) if (m.tipo === "saida") porCategoria[m.categoria] = (porCategoria[m.categoria] ?? 0) + Number(m.valor);
  const { data: ult } = await sb.from("importacoes").select("terminado_em, ok").not("terminado_em", "is", null).order("id", { ascending: false }).limit(1);
  return {
    hoje,
    gerado_em: new Date().toISOString(),
    ultima_importacao: ult?.[0] ?? null,
    lojas: atual.map((l: Record<string, unknown>) => ({
      ...(fat[l.loja_id as string] ?? {}),
      id: l.loja_id, nome: l.nome, saldo: Number(l.saldo), entradas: Number(l.entradas_dia), saidas: Number(l.saidas_dia),
      vendas_dinheiro: (movs ?? []).filter((m) => m.loja_id === l.loja_id && m.origem === "crm").reduce((s, m) => s + Number(m.valor), 0),
      serie: dias.map((d, i) => d < String(inicio[l.loja_id as string]) ? null : Number(series[i].find((x: Record<string, unknown>) => x.loja_id === l.loja_id)?.saldo ?? 0)),
    })),
    dias,
    saidas_por_categoria: porCategoria,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const sb = admin();
  const quem = await identificar(req, sb);
  if (!quem) return json({ erro: "não autorizado" }, 401);
  const url = new URL(req.url);
  const corpo = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const acao = corpo.acao ?? url.searchParams.get("acao") ?? "importar";
  const ehAdmin = quem.tipo === "cron" || quem.papel === "admin";
  const desde = ehAdmin && /^\d{4}-\d{2}-\d{2}$/.test(corpo.desde ?? "") ? corpo.desde : undefined;

  if (acao === "importar") {
    return json(await importar(sb, quem.tipo === "cron" ? "automatica" : "manual", desde));
  }
  if (acao === "resumo") {
    if (!ehAdmin) return json({ erro: "não autorizado" }, 403);
    const imp = await importar(sb, quem.tipo === "cron" ? "relatorio" : "manual");
    const fat = await faturamentos(sb);
    return json({ ...imp, texto: await resumo(sb, imp, fat), dados: await dadosPainel(sb, fat) });
  }
  return json({ erro: "ação desconhecida" }, 400);
});
