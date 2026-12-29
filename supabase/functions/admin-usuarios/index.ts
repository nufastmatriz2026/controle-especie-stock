// Cadastro de usuários (somente administrador). O cadastro público fica desativado.
// Ações: listar | criar {email,nome,papel,loja_id} | nova_senha {user_id} | ativo {user_id, ativo}
import { admin, cors, identificar, json } from "../_shared/comum.ts";

function senhaAleatoria() {
  const c = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => c[x % c.length]).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const sb = admin();
  const quem = await identificar(req, sb);
  if (!quem || quem.tipo !== "usuario" || quem.papel !== "admin") return json({ erro: "somente o administrador" }, 403);
  const b = await req.json().catch(() => ({}));

  if (b.acao === "listar") {
    const { data, error } = await sb.from("perfis").select("user_id, nome, email, papel, loja_id, ativo").order("nome");
    return error ? json({ erro: error.message }, 400) : json({ usuarios: data });
  }

  if (b.acao === "criar") {
    const email = String(b.email ?? "").trim().toLowerCase();
    const nome = String(b.nome ?? "").trim();
    const papel = String(b.papel ?? "");
    const loja_id = papel === "loja" ? String(b.loja_id ?? "") : null;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !nome || !["admin", "loja", "leitura"].includes(papel) || (papel === "loja" && !loja_id)) {
      return json({ erro: "dados incompletos" }, 400);
    }
    const senha = senhaAleatoria();
    const { data, error } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } });
    if (error) return json({ erro: error.message }, 400);
    const { error: e2 } = await sb.from("perfis").insert({ user_id: data.user.id, nome, email, papel, loja_id });
    if (e2) { await sb.auth.admin.deleteUser(data.user.id); return json({ erro: e2.message }, 400); }
    return json({ ok: true, senha_provisoria: senha });
  }

  if (b.acao === "nova_senha") {
    const senha = senhaAleatoria();
    const { error } = await sb.auth.admin.updateUserById(String(b.user_id), { password: senha });
    return error ? json({ erro: error.message }, 400) : json({ ok: true, senha_provisoria: senha });
  }

  if (b.acao === "ativo") {
    if (b.user_id === quem.id) return json({ erro: "você não pode desativar a si mesmo" }, 400);
    const ativo = !!b.ativo;
    const { error } = await sb.from("perfis").update({ ativo }).eq("user_id", String(b.user_id));
    if (error) return json({ erro: error.message }, 400);
    await sb.auth.admin.updateUserById(String(b.user_id), { ban_duration: ativo ? "none" : "876000h" });
    return json({ ok: true });
  }

  return json({ erro: "ação desconhecida" }, 400);
});
