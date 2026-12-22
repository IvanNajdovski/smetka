-- Products sold by weight (loose fruit, counter cheese and meat): the price is
-- per kg, and a shopping list line's qty is kilograms (0.3 = 300 g), not
-- pieces. Filled daily by services/ingest/sold_by_weight.py.
ALTER TABLE "gold_products" ADD COLUMN IF NOT EXISTS "sold_by_weight" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- 0102's function, with two changes: a quantity may be a fraction (it was
-- cast to int, which refused 0.3), and every line says whether its product is
-- sold by weight now (`byWeight`; always from gold_products, never from the
-- client). Runs on every list write (normalize_list_write) and read.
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
    select *, sum((line->>'qty')::numeric) over w as quantity,
      bool_and((line->>'checked')::boolean) over w as done,
      min(pos) over w as first_pos, min((line->>'addedAt')::bigint) over w as added
    from mapped window w as (partition by target)
  )
  select coalesce(jsonb_agg((case when quantity > 99 then line else
    item || jsonb_build_object('qty', trim_scale(quantity), 'checked', done, 'addedAt', added)
    end - 'byWeight') || case when w.sold_by_weight then '{"byWeight": true}'::jsonb else '{}'::jsonb end
    order by pos), '[]'::jsonb)
  from grouped
  left join gold_products w on w.id = (case when quantity > 99 then line->>'id' else target end)::uuid
  where pos = first_pos or quantity > 99
$$;
