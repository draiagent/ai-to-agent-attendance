import pathlib as P,json,gzip,base64
P.Path("private").mkdir(exist_ok=True)
p=P.Path
files={}
for f in [p('dist/index.html'),*p('dist/assets').glob('*')]:
 files['/'+str(f.relative_to('dist'))]=[{'html':'text/html','css':'text/css','js':'text/javascript'}[f.suffix[1:]],base64.b64encode(gzip.compress(f.read_bytes(),mtime=0)).decode()]
p('private/entry.ts').write_text("""import api from '../src/worker.ts';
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
