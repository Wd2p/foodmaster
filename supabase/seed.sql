-- Dados de demonstração (restaurante fictício). Rode só em ambiente de teste.
insert into public.restaurants (id, slug, name, meta_pixel_id, service_fee_pct)
values ('11111111-1111-1111-1111-111111111111', 'casa-demo', 'Casa Demo', null, 10);

insert into public.staff (id, restaurant_id, name, role) values
 ('22222222-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Ana', 'waiter'),
 ('22222222-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Bruno', 'waiter');

insert into public.dining_tables (id, restaurant_id, label, qr_token, waiter_id) values
 ('33333333-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Mesa 1', 'mesa1demo', '22222222-0000-0000-0000-000000000001'),
 ('33333333-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Mesa 2', 'mesa2demo', '22222222-0000-0000-0000-000000000002');

insert into public.categories (id, restaurant_id, name, position) values
 ('44444444-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Entradas', 1),
 ('44444444-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Pratos', 2),
 ('44444444-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Bebidas', 3);

insert into public.products (id, restaurant_id, category_id, name, description, ingredients, allergens, tags, price_cents, prep_time_min, print_sector, featured) values
 ('55555555-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '44444444-0000-0000-0000-000000000001', 'Bruschetta de tomate', 'Pão italiano tostado com tomate e manjericão', '{pão italiano,tomate,manjericão,azeite,alho}', '{glúten}', '{vegetariano}', 3200, 10, 'cozinha', false),
 ('55555555-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', '44444444-0000-0000-0000-000000000002', 'Risoto de cogumelos', 'Arbóreo, mix de cogumelos e parmesão', '{arroz arbóreo,shiitake,paris,parmesão,manteiga,vinho branco}', '{lactose}', '{vegetariano}', 6800, 25, 'cozinha', true),
 ('55555555-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', '44444444-0000-0000-0000-000000000002', 'Picanha na brasa', '300 g com farofa e vinagrete', '{picanha,farofa de mandioca,vinagrete}', '{}', '{}', 8900, 30, 'cozinha', true),
 ('55555555-0000-0000-0000-000000000004', '11111111-1111-1111-1111-111111111111', '44444444-0000-0000-0000-000000000003', 'Limonada suíça', 'Limão, açúcar e leite condensado', '{limão,leite condensado,gelo}', '{lactose}', '{}', 1400, 5, 'bar', false);
