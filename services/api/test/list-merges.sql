-- Run with psql -v ON_ERROR_STOP=1 in a disposable empty database.
begin;
create table gold_products(id uuid primary key, canonical_name text, canonical_name_en text, image_url text, status text default 'released');
create table shopping_lists(items jsonb, updated_at timestamptz default now());
\ir ../drizzle/0102_list_product_merges.sql
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  original jsonb := jsonb_build_array(
    jsonb_build_object('id', a, 'name', 'A', 'qty', 2, 'checked', true, 'addedAt', 1, 'imageUrl', 'old'),
    jsonb_build_object('id', other, 'name', 'Other', 'qty', 1, 'checked', true, 'addedAt', 2),
    jsonb_build_object('id', b, 'name', 'B', 'qty', 3, 'checked', false, 'addedAt', 3));
  result jsonb;
begin
  insert into gold_products(id,canonical_name) values (a,'A'), (b,'B'), (c,'C');
  insert into shopping_lists(items) values (original);
  perform record_list_product_merge(a,b);
  delete from gold_products where id = a;
  perform record_list_product_merge(b,c);
  delete from gold_products where id = b;
  select items into strict result from shopping_lists where updated_at > now();
  assert result = jsonb_build_array(jsonb_build_object('id', c, 'name', 'C', 'qty', 5, 'checked', false, 'addedAt', 1), original->1);
  update shopping_lists set items = original;
  assert (select items from shopping_lists) = result;
  assert resolve_list_items('[]') = '[]'::jsonb;
  original := jsonb_set(original, '{0,qty}', '99');
  assert resolve_list_items(original) = original;
  delete from gold_products where id = c;
  assert (select items from shopping_lists) = result;
  assert not exists(select from list_product_merges);
end;
$$;
rollback;
