# 動作確認用の大きめ架空データ（乱数固定・実在の患者とは無関係）
import random, calendar
random.seed(20261201)
patients = [f"A{n:04d}" for n in range(1, 41)]
visitors = ["山田 花子","佐藤 太郎","鈴木 一郎","高橋 美咲","田中 健","伊藤 彩"]
rows = []
for ym in [(2026,10),(2026,11),(2026,12)]:
    y, m = ym
    for d in range(1, calendar.monthrange(y, m)[1]+1):
        if random.random() < 0.12: continue          # 記録のない日
        for _ in range(random.randint(1, 9)):
            p = random.choice(patients)
            t = f"{random.randint(0,23):02d}:{random.choice([0,15,30,45]):02d}"
            ds = random.choice([f"{y}/{m:02d}/{d:02d}", f"{y}-{m:02d}-{d:02d}", f"{y}{m:02d}{d:02d}"])
            rows.append((p, ds, t, random.choice(visitors)))
rows.append(("A0001","2026/12/05","09:00",""))      # 訪問者空欄
rows.append(("A0002","日付不明","09:00","山田 花子")) # 読めない日付（除外される）
def w(name, enc, head):
    s = "\r\n".join([",".join(head)] + [",".join(r) for r in rows]) + "\r\n"
    open(name, "w", encoding=enc, newline="").write(s)
w("samples/dummy_large_utf8.csv", "utf-8-sig", ["患者ID","訪問日","開始時間","訪問者1"])
w("samples/dummy_large_sjis.csv", "cp932", ["患者ID","実施日","開始時刻","訪問者1"])
print(len(rows), "rows")
