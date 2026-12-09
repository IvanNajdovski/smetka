"""usage: descriptions_apply.py BATCH.json  -> writes maker/brand descriptions (+mk/sq), optional maker country, logs old values"""
import sys, json, db
A = '9df8c26c-fcb8-4988-b061-c797610e0a92'
p = sys.argv[1]; data = json.load(open(p))
log = {'makers': [], 'brands': []}
with db.connect() as c:
    c.execute("select set_config('smetka.actor_id',%s,false)", (A,))
    for kind, table, tt, key in (('makers', 'manufacturers', 'manufacturer_translations', 'manufacturer_id'), ('brands', 'brands', 'brand_translations', 'brand_id')):
        for x in data.get(kind, []):
            cols = 'description' + (', country' if table == 'manufacturers' else '')
            old = c.execute(f"select {cols} from {table} where id=%s", (x['id'],)).fetchone()
            if old is None: print('MISSING', kind, x['id']); continue
            tr = dict(c.execute(f"select locale, description from {tt} where {key}=%s and locale in ('mk','sq')", (x['id'],)).fetchall())
            log[kind].append({'id': x['id'], 'en': old[0], 'country': old[1] if len(old) > 1 else None, 'mk': tr.get('mk'), 'sq': tr.get('sq')})
            c.execute(f"update {table} set description=%s where id=%s", (x['en'], x['id']))
            if x.get('country') and table == 'manufacturers':
                c.execute("update manufacturers set country=%s where id=%s", (x['country'], x['id']))
            for loc in ('mk', 'sq'):
                c.execute(f"""insert into {tt} ({key}, locale, description, created_by, updated_by) values (%s,%s,%s,%s,%s)
                    on conflict ({key}, locale) do update set description=excluded.description, updated_by=excluded.updated_by, updated_at=now()""",
                    (x['id'], loc, x[loc], A, A))
    c.commit()
    for kind, table in (('makers', 'manufacturers'), ('brands', 'brands')):
        ids = [x['id'] for x in data.get(kind, [])]
        ok = c.execute(f"select count(*) from {table} where id=any(%s::uuid[]) and description=any(%s)", (ids, [x['en'] for x in data.get(kind, [])])).fetchone()[0]
        print(kind, 'written', ok, 'of', len(ids))
json.dump(log, open(p.replace('.json', '_revert.json'), 'w'), ensure_ascii=False, indent=1)
