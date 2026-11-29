const fs=require('node:fs');const path=require('node:path');
const {parse,TYPE}=require(path.resolve('node_modules/@formatjs/icu-messageformat-parser'));
const dir=path.resolve('../.codex-attachments/ui-translation-work');
const plan=JSON.parse(fs.readFileSync(path.join(dir,'plan.json'),'utf8'));
const brands=new Set(['WhatsApp','Sri Lanka Tours Driver','Tripadvisor','TripAdvisor','YouTube','Instagram','Facebook','TikTok','Google']);
const set=(obj,key,value)=>{const parts=key.split('.');let node=obj;for(const part of parts.slice(0,-1))node=node[part]??={};node[parts.at(-1)]=value;};
const literal=(text)=>text.replaceAll("'","''").replace(/[{}#]/g,char=>`'${char}'`);
let changed=0;
const report=[];
for(const {locale,messages} of plan){
 const file=`messages/${locale}.json`;
 const data=JSON.parse(fs.readFileSync(file,'utf8'));
 const cache=JSON.parse(fs.readFileSync(path.join(dir,`${locale}.json`),'utf8'));
 for(const m of messages){
  let result=m.source;
  for(const u of [...m.units].sort((a,b)=>b.start-a.start)){
   const translated=cache[u.text.trim()];
   if(!translated)throw new Error(`${locale}: unfinished translation ${m.key}`);
   const prefix=u.text.match(/^\s*/)[0],suffix=u.text.match(/\s*$/)[0];
   let text=literal(translated.trim());
   for(const {marker,raw} of u.tokens){
    if(!text.includes(marker))throw new Error(`${locale}: missing token ${m.key}`);
    text=text.replaceAll(marker,raw);
   }
   result=result.slice(0,u.start)+prefix+text+suffix+result.slice(u.end);
  }
  if(brands.has(m.source))result=m.source;
  parse(result);
  set(data,m.key,result);
  changed++;
 }
 fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n');
 report.push({locale,translatedMessages:messages.length});
 console.log(locale,messages.length,'messages completed');
}
fs.writeFileSync(path.join(dir,'result-summary.json'),JSON.stringify(report,null,2)+'\n');
console.log('Updated messages:',changed);
