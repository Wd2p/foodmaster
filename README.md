# Food Master — cardápio digital inteligente

Produto da agência (EAR Company / Food Scalle) para restaurantes clientes. SaaS multi-restaurante.

## O que tem
| Área | Rota | Status |
|---|---|---|
| Cardápio do cliente (QR da mesa) | `/m/:qr` | pronto |
| Status do pedido em tempo real | `/pedido/:token` | pronto |
| Assistente com IA (Claude) | botão no cardápio → Edge Function `assistente` | pronto, falta testar com chave real |
| Painel (canal/dia, comissão, pratos) | `/admin/painel` | pronto |
| Mesas (abertas/livres, consumo, observações, fechar conta) | `/admin/mesas` | pronto |
| Tela da cozinha (esteira: em aberto → em produção → prontos) | `/cozinha` (acesso "Cozinha" cai direto nela) | pronto |
| App do garçom (mesas, status dos pedidos, cardápio, lançar pedido na mesa, IA) | `/garcom` (acesso "Garçom" cai direto nele) | pronto (demo + testes de banco) |
| Página de vendas com formulário de demonstração (leads com UTM, LGPD) | `/` | pronto (demo + testes de banco) |
| Pedidos do salão | `/admin/pedidos` | pronto |
| Entregas (mapa ao vivo, entregadores, rastreio) | `/admin/entregas`, app `/entregador` (login próprio), cliente `/entrega/:token` | pronto, falta testar com celular real |
| App do entregador v2: login por e-mail (sem link), aceitar/recusar com motivo, código de 4 dígitos para concluir (5 tentativas), aviso sonoro e vibração, resumo do dia | `/entregador`; acesso em Configurações → Entregadores → Dar acesso | pronto (demo + testes de banco) |
| Cardápio (produtos, fotos, vídeos) | `/admin/cardapio` | pronto |
| iFood/99Food (lançamento manual) | `/admin/delivery` | fase 1 (CSV/API na fase 2) |
| Configurações: restaurante, equipe (acessos + garçons + mesas/QR), entregadores, impressoras | `/admin/configuracoes?aba=…`, Edge Function `equipe-convite` | pronto |
| Conectores: Meta (Pixel + API de Conversões + UTM), agente de impressão, IA | `/admin/configuracoes?aba=conectores`, Edge Function `meta-conversao` | pronto, falta testar com Pixel real |

Sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` o app roda em **modo demonstração** (dados no navegador).

## Stack
React + Vite + TypeScript + Tailwind v4 · Supabase (Postgres + RLS, Auth, Storage, Realtime, Edge Functions) · Claude API (`claude-opus-5-5`, configurável por `CLAUDE_MODEL`).
Identidade: fontes Fraunces / Hanken Grotesk / IBM Plex Mono e símbolo "F" do Food Scalle; tema claro (branco, laranja #ff6608, preto).

## Subir num Supabase
1. Aplicar `supabase/migrations/*.sql` em ordem (`supabase db push`).
2. Secrets das Edge Functions: `ANTHROPIC_API_KEY` (obrigatório), `CLAUDE_MODEL` e `META_GRAPH_VERSION` (opcionais).
3. `supabase functions deploy assistente --no-verify-jwt` e `supabase functions deploy meta-conversao --no-verify-jwt` (são chamadas pelo cliente sem login; validam a mesa/pedido por token).
4. `supabase functions deploy equipe-convite` (com verificação de JWT: só gerente/dono logado convida).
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

## Entregas: limites conhecidos
- O entregador NÃO é membro do restaurante: entra com login próprio (vínculo `couriers.user_id`) e só enxerga as próprias entregas; telefone e complemento do cliente aparecem só depois de aceitar.
- O aviso sonoro depende do navegador: toca com a página aberta e depois do primeiro toque na tela. Com a tela bloqueada, só app nativo/push (fase futura).
- A localização vem do navegador do celular do entregador: só é enviada com o turno ativo **e a página aberta**. Rastreio em segundo plano com a tela bloqueada exige app nativo (fase futura).
- Mapa: Leaflet + OpenStreetMap. O provedor de mapa padrão é o CARTO (`VITE_MAP_TILE_URL`/`VITE_MAP_TILE_ATTRIBUTION` trocam). Para uso comercial em escala, contratar um plano de mapas (CARTO, MapTiler, Stadia etc.).
- Tempo de chegada é estimativa (linha reta × 1,35 na velocidade média do veículo), não rota real.
- LGPD: rastro do entregador apagado em 30 dias e telefone/referência do cliente em 90 dias (`purge_delivery_data()`, agendada pelo pg_cron se estiver habilitado).
