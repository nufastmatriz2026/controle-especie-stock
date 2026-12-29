# Controle de dinheiro em espécie — Stock Pneus

Lojas: Barão de Melo, Barreiro e Pedro II.

- `docs/` — página (GitHub Pages): login, saldos, lançamentos, conferência, resumo mensal, configurações.
- `supabase/migrations/` — banco de dados com Row Level Security (perfis: administrador, loja, consulta).
- `supabase/functions/importar-datacar` — importa do Datacar (somente leitura) as vendas recebidas em dinheiro.
  Roda a cada 30 min (8h–20h30) pelo agendador do Supabase.
- `supabase/functions/admin-usuarios` — cadastro de usuários (somente administrador; cadastro público desativado).
- `scripts/` — rotinas do notebook (envio do resumo no WhatsApp, cadastro de segredos).

Nenhuma chave secreta fica neste repositório: as chaves do Datacar e do agendador são segredos do Supabase.
A chave que aparece em `docs/app.js` é a chave **pública** (publishable) do Supabase.
