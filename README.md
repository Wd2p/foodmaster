# Food Master — cardápio digital inteligente

Produto da agência (EAR Company / Food Scalle) para restaurantes clientes. SaaS multi-restaurante.

## O que tem
| Área | Rota | Status |
|---|---|---|
| Cardápio do cliente (QR da mesa) | `/m/:qr` | pronto |
| Status do pedido em tempo real | `/pedido/:token` | pronto |
| Assistente com IA (Claude) | botão no cardápio → Edge Function `assistente` | pronto, falta testar com chave real |
| Painel (canal/dia, comissão, pratos) | `/admin/painel` | pronto |
| Pedidos da cozinha/bar | `/admin/pedidos` | pronto |
| Cardápio (produtos, fotos, vídeos) | `/admin/cardapio` | pronto |
| iFood/99Food (lançamento manual) | `/admin/delivery` | fase 1 (CSV/API na fase 2) |
| Equipe, mesas e QR Codes | `/admin/equipe` | pronto |
| Impressoras + agente | `/admin/impressoras`, `print-agent/` | pronto |
| Pixel + API de Conversões + UTM | `/admin/configuracoes`, Edge Function `meta-conversao` | pronto, falta testar com Pixel real |

Sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` o app roda em **modo demonstração** (dados no navegador).

## Stack
React + Vite + TypeScript + Tailwind v4 · Supabase (Postgres + RLS, Auth, Storage, Realtime, Edge Functions) · Claude API (`claude-opus-5-5`, configurável por `CLAUDE_MODEL`).
Identidade: fontes Fraunces / Hanken Grotesk / IBM Plex Mono e símbolo "F" do Food Scalle; tema claro (branco, laranja #ff6608, preto).

## Subir num Supabase
1. Aplicar `supabase/migrations/*.sql` em ordem (`supabase db push`).
2. Secrets das Edge Functions: `ANTHROPIC_API_KEY` (obrigatório), `CLAUDE_MODEL` e `META_GRAPH_VERSION` (opcionais).
3. `supabase functions deploy assistente --no-verify-jwt` e `supabase functions deploy meta-conversao --no-verify-jwt` (são chamadas pelo cliente sem login; validam a mesa/pedido por token).
4. Criar o restaurante e vincular o dono (SQL ou pela agência como `platform_admins`).
5. `.env` do front: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.

## Testes
- `npm test` — divisão de conta e lógica do assistente (com cliente falso do Claude).
- `supabase/tests/10_behavior.sql` — regras e segurança do banco (Postgres 16 + `00_supabase_stub.sql`).

## Regras de negócio
- Preço é sempre recalculado no servidor (`place_order`); o cliente não consegue alterar.
- Comissão: % do garçom (padrão do restaurante = 8%) sobre pedidos do **salão** não cancelados atribuídos a ele (garçom da mesa).
- Ranking de pratos soma salão + delivery (quando o lançamento traz itens).
- Pagamento: no caixa ou com o garçom (o app não cobra).
