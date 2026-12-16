-- Only explicit full merges qualify. Listing moves (0090) can also be splits.
-- Never guess historical links.
create table if not exists list_product_merges (
  original_id uuid primary key,
  current_id uuid not null references gold_products(id) on delete cascade,
  check (original_id <> current_id)
);
create index if not exists list_product_merges_current on list_product_merges(current_id);

-- Use the keeper's snapshot. Preserve order and only mark a combined
-- line complete if every original was checked. Never truncate overflow.
create or replace function resolve_list_items(lines jsonb)
returns jsonb language sql stable as $$
  with mapped as (
    select pos, line, coalesce(g.id::text, line->>'id') as target,
      case when g.id is null then line else
        (line - 'nameEn' - 'imageUrl' - 'department') ||
        jsonb_strip_nulls(jsonb_build_object('id', g.id, 'name', g.canonical_name,
          'nameEn', g.canonical_name_en, 'imageUrl', case when length(g.image_url) <= 512 then g.image_url end))
      end as item
    from jsonb_array_elements(lines) with ordinality a(line, pos)
    left join list_product_merges m on m.original_id = (line->>'id')::uuid
    left join gold_products g on g.id = m.current_id and g.status = 'released'
  ), grouped as (
    select *, sum((line->>'qty')::int) over w as quantity,
      bool_and((line->>'checked')::boolean) over w as done,
      min(pos) over w as first_pos, min((line->>'addedAt')::bigint) over w as added
    from mapped window w as (partition by target)
  )
  select coalesce(jsonb_agg(case when quantity > 99 then line else
    item || jsonb_build_object('qty', quantity, 'checked', done, 'addedAt', added)
    end order by pos), '[]'::jsonb)
  from grouped where pos = first_pos or quantity > 99
$$;

create or replace function normalize_list_write() returns trigger language plpgsql as $$
begin
  new.items := resolve_list_items(new.items);
  return new;
end;
$$;
create or replace trigger normalize_list_write before insert or update of items on shopping_lists
for each row execute function normalize_list_write();

create index if not exists shopping_lists_products on shopping_lists using gin(items jsonb_path_ops);

create or replace function record_list_product_merge(member_id uuid, keeper_id uuid)
returns void language plpgsql as $$
begin
  -- Lock both before recording the merge, including when concurrent jobs overlap.
  perform id from gold_products where id in (member_id, keeper_id) order by id for update;
  if not exists (select from gold_products where id = member_id) then return; end if;
  update list_product_merges set current_id = keeper_id where current_id = member_id;
  insert into list_product_merges values (member_id, keeper_id);
  -- The write trigger also handles later imports and stale/offline writes.
  update shopping_lists set items = items,
    updated_at = greatest(clock_timestamp(), updated_at + interval '1 millisecond')
  where items @> jsonb_build_array(jsonb_build_object('id', member_id));
end;
$$;
