import sys,re
cur=None
def flush():
    if cur: print(cur[0][:75],'||',' ; '.join(cur[1]))
for line in sys.stdin:
    line=line.rstrip('\n')
    if line.startswith('    !!'): continue
    if line.startswith('    '):
        m=re.match(r'\s+\w+ (\w+): (.*)',line)
        if m and cur is not None: cur[1].append(f'{m.group(1)[:4]}:{m.group(2)[:46]}')
    elif line.startswith('##'):
        flush(); cur=None; print(line)
    else:
        flush(); cur=[re.sub(r'^(\w+) [A-ZА-ЯЃЌЉЊЏЅЈ]+ ',r'\1 ',line),[]]
flush()
