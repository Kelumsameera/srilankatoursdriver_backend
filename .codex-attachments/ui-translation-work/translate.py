import json,time,re,urllib.request,urllib.parse,concurrent.futures,threading,sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
ROOT=Path(__file__).resolve().parent
plan=json.loads((ROOT/'plan.json').read_text(encoding='utf-8'))
lock=threading.Lock()
def call(text,locale):
 url='https://translate.googleapis.com/translate_a/single?'+urllib.parse.urlencode({'client':'gtx','sl':'en','tl':'zh-CN' if locale=='zh' else locale,'dt':'t','q':text})
 req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'})
 for attempt in range(3):
  try:
   with urllib.request.urlopen(req,timeout=15) as r:data=json.load(r)
   result=''.join(part[0] for part in data[0] if part and part[0])
   if not result.strip():raise ValueError('Empty translation')
   return result
  except Exception:
   if attempt==2:raise
   time.sleep(1+attempt*2)
def run(item):
 locale=item['locale'];dest=ROOT/(locale+'.json')
 cache=json.loads(dest.read_text(encoding='utf-8')) if dest.exists() else {}
 units=list(dict.fromkeys(u['text'].strip() for m in item['messages'] for u in m['units']))
 todo=[t for t in units if t not in cache]
 batches=[];batch=[];size=0
 for t in todo:
  if batch and (len(batch)>=12 or size+len(t)>1800):batches.append(batch);batch=[];size=0
  batch.append(t);size+=len(t)
 if batch:batches.append(batch)
 for i,batch in enumerate(batches):
  try:
   # Line boundaries keep unrelated UI labels independent in the response.
   result=call('\n'.join(batch),locale).splitlines()
   if len(result)!=len(batch):result=[call(t,locale) for t in batch]
   for src,out in zip(batch,result):
    # Placeholder tokens may gain harmless spaces, never discard or translate their content.
    out=re.sub(r'ZXQ\s*(\d+)\s*QXZ',lambda m:'ZXQ'+m[1]+'QXZ',out,flags=re.I)
    needed=sorted(re.findall(r'ZXQ\d+QXZ',src))
    if sorted(re.findall(r'ZXQ\d+QXZ',out))!=needed:
     out=call(src,locale)
     out=re.sub(r'ZXQ\s*(\d+)\s*QXZ',lambda m:'ZXQ'+m[1]+'QXZ',out,flags=re.I)
     if sorted(re.findall(r'ZXQ\d+QXZ',out))!=needed:raise ValueError('Placeholder preservation failed: '+src+' => '+out)
    cache[src]=out
   dest.write_text(json.dumps(cache,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
   if i%5==0 or i==len(batches)-1:
    with lock:print(locale, str(i+1)+'/'+str(len(batches)), 'batches translated',flush=True)
   time.sleep(0.4)
  except Exception as e:
   with lock:print(locale,'BLOCKED:',type(e).__name__,str(e)[:70],flush=True)
   return False
 return True
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
 results=list(pool.map(run,plan))
print('Completed locales:',sum(results),'/',len(results),flush=True)
