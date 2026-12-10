import sys
for line in sys.stdin:
    line=line.rstrip('\n')
    if line.startswith('##'): print(line); continue
    if ' || ' not in line: continue
    head, rows = line.split(' || ',1)
    parts=head.split(' | ')
    name=parts[0].replace('ПОДРАВКА ','')
    img=' '.join(p for p in parts[3:] if 'IMG' in p or p.startswith('img'))
    rs=[]
    for r in rows.split(' ; '):
        c,_,t=r.partition(':'); rs.append(c[:4]+':'+t[:40])
    print(f"{name} [{img}] || "+' ; '.join(rs)[:200])
