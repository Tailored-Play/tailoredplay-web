// Fake Supabase (auth + minimal PostgREST) that counts requests. Not a security test: it applies no RLS.
const http=require('http');const db={profiles:[],games:[],parties:[],party_members:[],scores:[],party_messages:[],monetization_settings:[],entitlement_logs:[]};
const cols={profiles:['id','is_anonymous','username','avatar_url','role','ad_free_until','active_plan_type','rewarded_ad_free_until','created_at']};
let n={};const id='22222222-2222-4222-8222-222222222222';const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d).on('end',()=>{const u=new URL(q.url,'http://x');const H={'access-control-allow-origin':'*','access-control-allow-headers':q.headers['access-control-request-headers']||'*','access-control-allow-methods':'*','content-type':'application/json'};
 const send=(c,o)=>{r.writeHead(c,H);r.end(o===undefined?'':JSON.stringify(o))};if(q.method=='OPTIONS')return send(200,{});
 if(u.pathname=='/count'){const o=n;n={};return send(200,o)}
 const t=u.pathname.split('/').pop();n[q.method+' '+t]=(n[q.method+' '+t]||0)+1;
 if(u.pathname.startsWith('/auth')){const user={id,is_anonymous:true,aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()};const e=Math.floor(Date.now()/1e3)+3600;return send(200,{access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:id,exp:e,role:'authenticated'})+'.x',token_type:'bearer',expires_in:3600,expires_at:e,refresh_token:'r',user})}
 const one=(q.headers.accept||'').includes('pgrst.object');const T=db[t]||[];
 if(q.method=='GET'){let rows=T;for(const[k,v]of u.searchParams)if(v.startsWith('eq.'))rows=rows.filter(x=>String(x[k])==v.slice(3));return one?(rows[0]?send(200,rows[0]):send(406,{code:'PGRST116',message:'0 rows'})):send(200,rows)}
 const d=b?[].concat(JSON.parse(b)):[];if(q.method=='POST'){const bad=cols[t]&&d.flatMap(Object.keys).find(k=>!cols[t].includes(k));if(bad)return send(400,{code:'PGRST204',message:`Could not find the '${bad}' column of '${t}'`});if(process.env.FAIL===t)return send(403,{code:'42501',message:'row-level security'});T.push(...d);return send(201,one?d[0]:d)}
 if(q.method=='PATCH'){let row;for(const x of T)if('eq.'+x.id==u.searchParams.get('id')){Object.assign(x,d[0]);row=x}return row?send(200,one?row:[row]):send(406,{code:'PGRST116'})}send(200,[])})}).listen(3056);
