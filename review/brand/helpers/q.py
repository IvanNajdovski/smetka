import sys, db
with db.connect() as c:
    cur=c.cursor(); cur.execute(sys.argv[1])
    for r in cur.fetchall(): print(" | ".join(str(x) for x in r))
