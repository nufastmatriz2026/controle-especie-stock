import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json; charset=utf-8" } });
}

export function admin(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Data de hoje (ou deslocada em dias) no fuso de Brasília, formato AAAA-MM-DD. */
export function hojeBR(deslocDias = 0): string {
  const d = new Date(Date.now() + deslocDias * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

export type Quem = { tipo: "cron" } | { tipo: "usuario"; id: string; papel: string; loja_id: string | null };

/** Aceita a chave do agendador (x-cron-secret) ou o login de um usuário ativo. */
export async function identificar(req: Request, sb: SupabaseClient): Promise<Quem | null> {
  const segredo = Deno.env.get("CRON_SECRET");
  const enviado = req.headers.get("x-cron-secret");
  if (segredo && enviado && enviado.length === segredo.length) {
    let dif = 0;
    for (let i = 0; i < segredo.length; i++) dif |= segredo.charCodeAt(i) ^ enviado.charCodeAt(i);
    if (dif === 0) return { tipo: "cron" };
  }
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data, error } = await sb.auth.getUser(jwt);
  if (error || !data.user) return null;
  const { data: p } = await sb.from("perfis").select("papel, loja_id, ativo").eq("user_id", data.user.id).maybeSingle();
  if (!p || !p.ativo) return null;
  return { tipo: "usuario", id: data.user.id, papel: p.papel, loja_id: p.loja_id };
}
