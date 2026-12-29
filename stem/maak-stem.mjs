/* Maakt de Nederlandse stemopnames voor de site met ElevenLabs.
     node stem/maak-stem.mjs              alles wat nieuw of gewijzigd is
     node stem/maak-stem.mjs --telling    alleen tellen, niets versturen
     node stem/maak-stem.mjs --stemmen    laat de stemmen van je account zien
     node stem/maak-stem.mjs --stem ID    kies zelf een stem
   De sleutel wordt gevraagd en nergens opgeslagen (of zet ELEVENLABS_API_KEY). */
import {readFileSync,writeFileSync,existsSync,unlinkSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
const map=new URL('./',import.meta.url),arg=process.argv.slice(2),MODEL='eleven_flash_v2_5',API='https://api.elevenlabs.io';

const html=readFileSync(new URL('../index.html',map),'utf8');
const LIB=new Function(html.slice(html.indexOf('const A='),html.indexOf('const byId='))+';return LIB')();
const teksten={wissel:'Wissel van kant.',begin:'Begin.',twintig:'Nog twintig seconden.',klaar:'Goed gedaan. Je set zit erop.'};
for(const e of LIB){teksten[e.id+'-st']=`${e.n}. ${e.st}`;teksten[e.id+'-how']=e.how}
const tekens=l=>l.reduce((n,[,t])=>n+t.length,0),alles=Object.entries(teksten);
if(arg.includes('--telling')){console.log(`${alles.length} fragmenten, ${tekens(alles)} tekens, ongeveer ${Math.ceil(tekens(alles)/2)} credits.`);process.exit()}

function vraag(q){return new Promise(ok=>{const r=createInterface({input:process.stdin,output:process.stdout,terminal:true});
  r.question(q,a=>{r.close();console.log();ok(a.trim())});r._writeToOutput=()=>{}})}
const sleutel=process.env.ELEVENLABS_API_KEY||await vraag('Plak je ElevenLabs-sleutel en druk op Enter (je ziet hem niet): ');
if(!sleutel){console.error('Geen sleutel ingevuld.');process.exit(1)}
async function api(pad,body){for(let n=0;;n++){
  const r=await fetch(API+pad,{method:body?'POST':'GET',headers:{'xi-api-key':sleutel,'content-type':'application/json'},body:body&&JSON.stringify(body)});
  if(r.ok)return r;if((r.status==429||r.status>=500)&&n<5){await new Promise(k=>setTimeout(k,1500*2**n));continue}
  throw Error(`ElevenLabs gaf fout ${r.status}: ${(await r.text()).slice(0,300)}`)}}

try{
  let id=arg.includes('--stem')?arg[arg.indexOf('--stem')+1]:'';
  if(!id||arg.includes('--stemmen')){
    const {voices}=await(await api('/v2/voices?page_size=100')).json();
    const isNl=v=>v.labels?.language=='nl'||v.verified_languages?.some(l=>l.language=='nl');
    if(arg.includes('--stemmen')){for(const v of voices)console.log(v.voice_id,v.name,isNl(v)?'(Nederlands)':'');process.exit()}
    const v=voices.find(v=>v.labels?.language=='nl')||voices.find(isNl)||voices.find(v=>v.labels?.gender=='female')||voices[0];
    if(!v)throw Error('Je account heeft geen stemmen. Voeg er op elevenlabs.io een toe.');
    id=v.voice_id;console.log(`Stem: ${v.name}`)}
  const pad=new URL('lijst.json',map),lijst=existsSync(pad)?JSON.parse(readFileSync(pad)):{};
  const code=t=>createHash('sha1').update([t,id,MODEL].join('|')).digest('hex').slice(0,8);
  const bewaar=()=>writeFileSync(pad,JSON.stringify(lijst,null,0)+'\n');
  const nodig=alles.filter(([k,t])=>lijst[k]!=code(t)||!existsSync(new URL(k+'.mp3',map)));
  console.log(`${nodig.length} van ${alles.length} fragmenten te maken, ${tekens(nodig)} tekens.`);
  let klaar=0;const rij=[...nodig];
  const werk=async()=>{for(let x;x=rij.shift();){const[k,t]=x;
    const r=await api(`/v1/text-to-speech/${encodeURIComponent(id)}?output_format=mp3_44100_64`,{text:t,model_id:MODEL,language_code:'nl',voice_settings:{stability:.6,similarity_boost:.8,speed:.97}});
    writeFileSync(new URL(k+'.mp3',map),Buffer.from(await r.arrayBuffer()));lijst[k]=code(t);bewaar();process.stdout.write(`\r${++klaar}/${nodig.length}`)}};
  try{await Promise.all([werk(),werk()])}catch(e){rij.length=0;throw e}
  for(const k of Object.keys(lijst))if(!(k in teksten))delete lijst[k];bewaar();
  for(const f of readdirSync(map))if(f.endsWith('.mp3')&&!(f.slice(0,-4) in teksten))unlinkSync(new URL(f,map));
  console.log('\nKlaar. De opnames staan in de map stem.');
}catch(e){console.error('\n'+e.message+'\nWat al gemaakt is, blijft staan. Start het script opnieuw om verder te gaan.');process.exit(1)}
