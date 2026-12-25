"""Run against a fresh local demo server with DEMO_PASSWORD set."""
import os,csv,re,json,urllib.request
from playwright.sync_api import sync_playwright
import subprocess
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 geo=dict(geolocation={'latitude':23.47,'longitude':120.44},permissions=['geolocation'])
 t=b.new_page(**geo)
 t.set_default_timeout(7000)
 t.on('pageerror',lambda e:print(str(e)))
 t.goto('http://127.0.0.1:4173')
 t.fill('#pass',os.environ['DEMO_PASSWORD']);t.click('#login')
 if t.locator('#create, #courses').first.get_attribute('id')=='courses':t.click('a[href="/?new"]')
 t.wait_for_selector('#create');t.wait_for_selector('#out')
 t.click('#create');t.get_by_text('尚無已結束的場次').wait_for();assert t.is_disabled('#term')
 t.uncheck('#mock');t.click('#start');t.wait_for_selector('svg')
 t.wait_for_function("document.querySelector('#clock').innerText.length>0")
 if int(t.inner_text('#clock').split()[0])<8:t.wait_for_function("parseInt(document.querySelector('#clock').innerText)>20",timeout=20000)
 url=subprocess.check_output(["node","tests/decode.js"],input=t.locator("#qr").screenshot()).decode().strip()
 assert url and url==t.get_attribute('#link','href'),url
 print('QR decode OK')
 t.click('#full');t.wait_for_function("document.fullscreenElement && document.querySelector('#full').textContent==='縮小投影'")
 if os.environ.get('SHOTS'):t.screenshot(path=os.environ['SHOTS']+'/f.png')
 t.click('#full');t.wait_for_function("!document.fullscreenElement && document.querySelector('#full').textContent==='放大投影'")
 print('fullscreen OK')
 s=b.new_page(viewport={'width':390,'height':844},**geo)
 s.goto(url);s.wait_for_selector('#join')
 assert '請本人在教室內簽到，不得代簽或轉傳動態碼。遲到以按下簽到的時間計算。系統會記錄學號、姓名、簽到時間、裝置記號與定位判斷結果，不保存您的原始座標。無法掃碼或不同意定位者，請洽老師人工點名。老師會隨機抽點確認。' in s.inner_text('article')
 assert t.inner_text('#limits')=='本系統可降低代簽，但無法完全防止。有效期內轉傳截圖、更換瀏覽器或偽造定位，仍可能代簽成功。建議每堂隨機抽點 3～5 人，出缺席由老師最後確認。'
 print('notice OK')
 # 等投影換碼後才送出，確認填寫不受 30 秒限制
 t.wait_for_function("u=>document.querySelector('#link').href!==u",arg=url,timeout=40000)
 if os.environ.get('SHOTS'):s.screenshot(path=os.environ['SHOTS']+'/s.png')
 s.uncheck('#mock');s.fill('#no','001');s.fill('#name','模擬學生1');s.click('#join')
 s.get_by_text('出席',exact=True).wait_for(timeout=5000)
 t.wait_for_function("document.querySelectorAll('#stats b')[1].textContent==='1'")
 # D01：修改失敗、回應遺失、完全斷線，畫面都不得顯示未確認的狀態
 mode=['reject'];held=[];auth={}
 def api(r):
  op=r.request.post_data_json['op'];auth.update({'Authorization':r.request.headers.get('authorization',''),'Content-Type':'application/json'})
  if op=='board' and mode[0]=='hold':held.append((r,r.fetch()));return
  if op=='edit' and mode[0]=='lost+offline':r.fetch();mode[0]='offline';return r.fulfill(status=503,json={'error':'回應遺失'})
  if op=='close' and mode[0]=='close-lost':r.fetch();mode[0]='offline';return r.fulfill(status=503,json={'error':'回應遺失'})
  if mode[0]=='offline' or (op=='edit' and mode[0]=='reject'):return r.fulfill(status=503,json={'error':'暫時失敗'})
  if op=='edit' and mode[0]=='lost':r.fetch();return r.fulfill(status=503,json={'error':'回應遺失'})
  if op=='edit' and mode[0]=='slow':
   import time;time.sleep(1)
  r.continue_()
 t.route('**/api',api)
 shown=lambda n:t.locator('.student select').nth(n).evaluate('e=>e.selectedOptions[0].text')
 locked=lambda:all(t.is_disabled(x) for x in ['#csv','#term','#start','#end','#remove','#meet']) and not t.locator('.student select:enabled').count()
 pick=lambda n,v:t.locator('.student select').nth(n).select_option(label=v)
 def exported(n):
  with t.expect_download() as out:t.click('#csv')
  return list(csv.reader(open(out.value.path(),encoding='utf-8-sig')))[n+1][2]
 pick(1,'請假');t.locator('.student .unsaved').wait_for()
 assert shown(1)=='未到' and '修改未完成' in t.inner_text('#error')
 if os.environ.get('SHOTS'):t.screenshot(path=os.environ['SHOTS']+'/e.png')
 assert exported(1)=='未到'
 mode[0]='offline';pick(1,'請假');t.get_by_text('無法向伺服器核對').wait_for();t.wait_for_function("document.querySelectorAll('.student select')[1].selectedOptions[0].text==='待核對'");assert locked()
 mode[0]='lost';t.wait_for_selector('#csv:enabled');assert shown(1)=='未到'
 pick(2,'請假');t.wait_for_function("document.querySelectorAll('.student select')[2].selectedOptions[0].text==='請假'&&!document.querySelectorAll('.student select')[2].disabled")
 assert exported(2)=='請假'
 mode[0]='slow';pick(2,'缺席');assert t.is_disabled('#csv') and t.is_disabled('#end');t.wait_for_selector('#csv:enabled');assert exported(2)=='缺席'
 mode[0]='ok';print('edit failure OK')
 t.locator('.student select').nth(1).select_option(label='請假')
 t.wait_for_function("document.querySelectorAll('#stats b')[3].textContent==='1'")
 t.on('dialog',lambda d:d.accept('智慧點名示範課') if d.type=='prompt' else d.accept());t.click('#end')
 t.wait_for_function("document.querySelector('#stats').innerText.includes('缺席')")
 # D01-R2：已寫入、回應遺失、核對也中斷。恢復前全部鎖定且不顯示舊狀態，恢復後與伺服器一致
 def doubt():
  t.get_by_text('無法向伺服器核對').wait_for();t.wait_for_function("document.querySelectorAll('.student select')[4].selectedOptions[0].text==='待核對'")
  for _ in range(3):
   assert locked() and shown(4)=='待核對' and not t.locator('#termTable tr').count() and '—' in t.inner_text('#stats')
   t.wait_for_timeout(1100)
 for want in ['請假','缺席']:
  mode[0]='lost+offline';pick(4,want);doubt()
  mode[0]='ok';t.wait_for_selector('#csv:enabled');assert shown(4)==want and exported(4)==want
 # 沒有修改、只是斷線：按下匯出時才發現也不得下載
 got=[];t.on('download',lambda d:got.append(d))
 mode[0]='offline';t.evaluate("document.querySelector('#csv').click()");t.get_by_text('無法向伺服器核對').wait_for()
 t.wait_for_timeout(2500);assert not got and locked()
 mode[0]='ok';t.wait_for_selector('#csv:enabled');assert t.inner_text('#error')==''
 # 結束點名已寫入但回應遺失
 t.uncheck('#mock');t.click('#start');t.wait_for_selector('#live:not([hidden])');t.wait_for_selector('#end:enabled')
 mode[0]='close-lost';t.click('#end');t.get_by_text('無法向伺服器核對').wait_for();t.wait_for_timeout(2500);assert locked()
 mode[0]='ok';t.get_by_text('已結束 2 場').wait_for();t.wait_for_selector('#csv:enabled');assert exported(0)=='缺席'
 print('lost response OK')
 t.locator('#meet').select_option(index=1);mid=t.input_value('#meet');cid=t.input_value('#courses')
 t.wait_for_function("document.querySelectorAll('#stats b')[1].textContent==='1'")
 cells=t.locator('#termTable tbody tr').all_inner_texts()
 assert len(cells)==5 and cells[0].split()==['001','模擬學生1','1','0','0','1','50.00%'],cells
 print('term panel OK')
 for action in ['csv','term']:
  with t.expect_download() as out:t.click('#'+action)
  rows=list(csv.reader(open(out.value.path(),encoding='utf-8-sig')))
  assert len(rows)==6 and rows[1][0]=='001'
  if action=='csv':assert [r[2] for r in rows[1:]]==['出席','請假','缺席','缺席','缺席'] and rows[2][5].endswith('未到→請假')
  else:assert rows[1][6]=='50.00%' and rows[2][6]=='0.00%'
  # 資料時間寫入檔名與每一列
  stamp=rows[1][-1];assert rows[0][-1]=='資料截至' and all(x[-1]==stamp for x in rows[1:])
  assert re.sub(r'\D','',stamp)==re.sub(r'\D','',out.value.suggested_filename),out.value.suggested_filename
  print(action,'OK')
 # 報表時間標準：讀取後、下載前，另一裝置修改出席
 def other(state):
  me=json.loads(json.dumps(auth));q=lambda b:json.load(urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:4173/api',json.dumps(b).encode(),me)))
  bd=q({'op':'board','course':cid});ended=[x for x in bd['sessions'] if x['id']==mid][0]
  q({'op':'edit','course':cid,'meeting':ended['id'],'student':bd['students'][3]['id'],'state':state})
 for action,want in [('csv','遲到'),('term','出席')]:
  assert t.inner_text('#stale')==''
  with t.expect_response('**/api'):pass
  before=[]
  t.on('download',lambda d,box=before:box.append(d));mode[0]='hold';t.evaluate("i=>document.querySelector(i).click()",'#'+action)
  while not held:t.wait_for_timeout(50)
  assert locked() and not before
  other(want);t.wait_for_timeout(300);assert locked() and not before
  route,resp=held.pop();mode[0]='ok'
  with t.expect_download() as out:route.fulfill(response=resp)
  t.wait_for_function("document.querySelector('#stale').textContent.includes('已過期')",timeout=6000)
  if os.environ.get('SHOTS'):t.screenshot(path=os.environ['SHOTS']+'/x.png',full_page=True)
  t.reload();t.wait_for_selector('#csv:enabled');assert '已過期' in t.inner_text('#stale')
  t.locator('#meet').select_option(value=mid)
  for a in ['csv','term']:
   with t.expect_download() as out:t.click('#'+a)
   rows=list(csv.reader(open(out.value.path(),encoding='utf-8-sig')));t.wait_for_selector('#csv:enabled')
   if a=='csv':assert rows[4][2]==want
  t.wait_for_function("document.querySelector('#stale').textContent===''")
 # 核對失敗不得產生檔案
 got.clear();mode[0]='offline';t.evaluate("document.querySelector('#term').click()");t.wait_for_timeout(1500);assert not got and locked()
 mode[0]='ok';t.wait_for_selector('#csv:enabled');print('export snapshot OK')
 t.wait_for_timeout(6000);s.goto(url);s.reload();s.get_by_text('動態碼已失效').wait_for()
 if os.environ.get('SHOTS'):t.screenshot(path=os.environ['SHOTS']+'/t.png',full_page=True)
 t.click('#remove');t.wait_for_url('http://127.0.0.1:4173/')
 t.wait_for_selector('#create, #courses')
 print('delete OK')
 # 沒有課程或在建立課程頁時也必須能登出
 t.goto('http://127.0.0.1:4173/?new');t.wait_for_selector('#create')
 if os.environ.get('SHOTS'):t.screenshot(path=os.environ['SHOTS']+'/n.png',full_page=True)
 t.click('#out');t.wait_for_selector('#login')
 print('logout OK')
 b.close()
