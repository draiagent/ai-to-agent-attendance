import pathlib as P,json,gzip,base64
P.Path("private").mkdir(exist_ok=True)
p=P.Path
a=p('src/api.ts').read_text().split('\n',1)[1]
a=a[:a.index('  const sign =')]+"""  const bytes=(s:string)=>new TextEncoder().encode(s);
  const key=await crypto.subtle.importKey('raw',bytes(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  const sign=async(s:string)=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',key,bytes(s))))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
"""+a[a.index('  const slot'):]
a=a.replace('const expected = sign(id + "." + slot);','').replace('device: sign','device: await sign').replace('+ sign(stem)','+ await sign(stem)')
a=a[:a.index('        Buffer.byteLength')]+"""        !/^[A-Za-z0-9_-]{43}$/.test(mac) ||
        !(await crypto.subtle.verify('HMAC',key,Uint8Array.from(atob(mac.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0)),bytes(id+'.'+slot)))
"""+a[a.index('      )\n        return bad("動態碼'):]
p('private/api.ts').write_text(a)
w=p('src/worker.ts').read_text().replace('if (r.ok) teacher = ((await r.json()) as any).id;',"""if(r.ok){const user:any=await r.json();if(user.app_metadata?.role==='attendance_teacher')teacher=user.id;}""")
p('private/worker.ts').write_text(w)
files={}
for f in [p('dist/index.html'),*p('dist/assets').glob('*')]:
 files['/'+str(f.relative_to('dist'))]=[{'html':'text/html','css':'text/css','js':'text/javascript'}[f.suffix[1:]],base64.b64encode(gzip.compress(f.read_bytes(),mtime=0)).decode()]
p('private/entry.ts').write_text("""import api from './worker.ts';
const assets="""+json.dumps(files)+""";
export default {async fetch(r,e){
const u=new URL(r.url),path=u.pathname;
if(path==='/api'||path==='/api/config'){
 if(!e.SUPABASE_URL||!e.SUPABASE_PUBLISHABLE_KEY||!e.SUPABASE_SECRET_KEY||!e.QR_SIGNING_SECRET)return Response.json({error:'測試站設定中'},{status:503});
 return api.fetch(r,{...e,APP_ORIGIN:'https://attendance-staging.dr-aiagent.workers.dev'});
}
const f=assets[path==='/'?'/index.html':path];
if(!f)return new Response('Not found',{status:404});
const raw=Uint8Array.from(atob(f[1]),x=>x.charCodeAt(0));
return new Response(new Response(raw).body.pipeThrough(new DecompressionStream('gzip')),{headers:{'Content-Type':f[0]+';charset=UTF-8','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}})
}}
""")
