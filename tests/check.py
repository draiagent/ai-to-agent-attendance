from pathlib import Path
import csv,hashlib,json,sys,re
root=Path(__file__).resolve().parents[1]
def require(ok,msg):
    if not ok: raise SystemExit(msg)
p=Path(sys.argv[1]) if len(sys.argv)>1 else root/'templates/demo.csv'
with p.open(encoding='utf-8-sig',newline='') as f:
    rows=csv.reader(f)
    require(next(rows,None)==['student_no','name'],'欄位錯誤')
    seen=set()
    for i,row in enumerate(rows,2):
        require(len(row)==2 and all(v.strip() for v in row),f'第{i}行缺值')
        key=row[0].strip()
        require(key not in seen,f'第{i}行重複學號')
        seen.add(key)
require(seen and (len(sys.argv)>1 or len(seen)==5),'名冊筆數錯誤')
cards=json.loads((root/'tests/cards.json').read_text())
require(len(cards)==4,'圖卡數量錯誤')
for k,v in cards.items():
    require(hashlib.sha256((root/k).read_bytes()).hexdigest()==v,k)
skills=list(root.glob('skills/*/SKILL.md'))
require(len(skills)==6 and all(str(s.relative_to(root)) in (root/'AGENTS.md').read_text() for s in skills),'技能索引不完整')
for doc in root.rglob('*.md'):
    if set(doc.relative_to(root).parts) & {"node_modules","private",".git",".wrangler","dist"}: continue
    for link in re.findall(r'\]\(([^)]+)\)',doc.read_text()):
        require((doc.parent/link).exists(),link)
print(f'{len(seen)} 筆名冊、4 張原圖、6 個技能，檢查通過')
