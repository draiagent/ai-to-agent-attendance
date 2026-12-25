"""Run against a fresh local demo server with DEMO_PASSWORD set."""
import os,csv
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
 assert t.is_visible('#out')
 t.click('#create');assert t.is_disabled('#term') and '尚無已結束' in t.inner_text('#termNote')
 t.uncheck('#mock');t.click('#start');t.wait_for_selector('svg')
 t.wait_for_function("document.querySelector('#clock').innerText.length>0")
 if int(t.inner_text('#clock').split()[0])<8:t.wait_for_function("parseInt(document.querySelector('#clock').innerText)>20")
 url=subprocess.check_output(["node","tests/decode.js"],input=t.locator("#qr").screenshot()).decode().strip()
 assert url and url==t.get_attribute('#link','href'),url
 print('QR decode OK')
 t.click('#full');t.wait_for_function("document.fullscreenElement && document.querySelector('#full').textContent==='縮小投影'")
 if os.environ.get('SHOTS'):t.screenshot(path=os.environ['SHOTS']+'/f.png')
 t.click('#full');t.wait_for_function("!document.fullscreenElement && document.querySelector('#full').textContent==='放大投影'")
 print('fullscreen OK')
 s=b.new_page(viewport={'width':390,'height':844},**geo)
 s.goto(url);s.wait_for_selector('#join')
 # 等投影換碼後才送出，確認填寫不受 30 秒限制
 t.wait_for_function("u=>document.querySelector('#link').href!==u",arg=url,timeout=40000)
 if os.environ.get('SHOTS'):s.screenshot(path=os.environ['SHOTS']+'/s.png')
 s.uncheck('#mock');s.fill('#no','001');s.fill('#name','模擬學生1');s.click('#join')
 s.get_by_text('出席',exact=True).wait_for(timeout=5000)
 t.wait_for_function("document.querySelectorAll('#stats b')[1].textContent==='1'")
 t.locator('.student select').nth(1).select_option(label='請假')
 t.wait_for_function("document.querySelectorAll('#stats b')[3].textContent==='1'")
 t.on('dialog',lambda d:d.accept('智慧點名示範課') if d.type=='prompt' else d.accept());t.click('#end')
 t.wait_for_function("document.querySelector('#stats').innerText.includes('缺席')")
 cells=t.locator('#termTable tbody tr').all_inner_texts()
 assert len(cells)==5 and cells[0].split()==['001','模擬學生1','1','0','0','0','100.00%'],cells
 print('term panel OK')
 for action in ['csv','term']:
  with t.expect_download() as out:t.click('#'+action)
  rows=list(csv.reader(open(out.value.path(),encoding='utf-8-sig')))
  assert len(rows)==6 and rows[1][0]=='001'
  if action=='csv':assert [r[2] for r in rows[1:]]==['出席','請假','缺席','缺席','缺席'] and rows[2][5].endswith('未到→請假')
  else:assert rows[1][-1]=='100.00%' and rows[2][-1]=='無可計算場次'
  print(action,'OK')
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
