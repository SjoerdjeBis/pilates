/* Maakt de Nederlandse stemopnames voor de site met ElevenLabs.
     node stem/maak-stem.mjs              alles wat nieuw of gewijzigd is
     node stem/maak-stem.mjs --telling    alleen tellen, niets versturen
     node stem/maak-stem.mjs --proef      één zin in vijf stemmen, om te kiezen (map stem/proef)
     node stem/maak-stem.mjs --stemmen    laat de stemmen van je account zien
     node stem/maak-stem.mjs --stem ID    kies zelf een stem
     node stem/maak-stem.mjs --tempo 0.8  spreektempo, van 0.7 (traag) tot 1.2 (snel)
   De sleutel wordt gevraagd en nergens opgeslagen (of zet ELEVENLABS_API_KEY). */
import {mkdirSync,readFileSync,writeFileSync,existsSync,unlinkSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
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

const tempo=arg.includes('--tempo')?+arg[arg.indexOf('--tempo')+1]:.8;
if(!(tempo>=.7&&tempo<=1.2)){console.error('Kies een tempo tussen 0.7 en 1.2, met een punt.');process.exit(1)}
const spreek=async(id,text,speed=tempo)=>Buffer.from(await(await api(`/v1/text-to-speech/${encodeURIComponent(id)}?output_format=mp3_44100_64`,{text,model_id:MODEL,language_code:'nl',voice_settings:{stability:.6,similarity_boost:.8,speed}})).arrayBuffer());

try{
  let id=arg.includes('--stem')?arg[arg.indexOf('--stem')+1]:'';
  if(id&&arg.includes('--proef')){const m=new URL('proef/',map);mkdirSync(m,{recursive:true});
    const speel=process.platform=='darwin'&&!process.env.GEEN_OPEN;
    for(const v of arg.includes('--tempo')?[tempo]:[.7,.8,.9]){const f=new URL(`tempo-${v}.mp3`,m);
      writeFileSync(f,await spreek(id,'Muurzit. Zak tot je knieën recht gebogen zijn en blijf rustig zitten.',v));console.log('Tempo '+v);if(speel)execFileSync('afplay',[fileURLToPath(f)])}
    console.log('Klaar. Nog eens luisteren kan in de map stem/proef.');process.exit()}
  if(!id||arg.includes('--stemmen')||arg.includes('--proef')){
    const {voices}=await(await api('/v2/voices?page_size=100')).json();
    const isNl=v=>v.labels?.language=='nl'||v.verified_languages?.some(l=>l.language=='nl');
    if(arg.includes('--stemmen')){for(const v of voices)console.log(v.voice_id,v.name,isNl(v)?'(Nederlands)':'');process.exit()}
    /* Beste eerst: zelf gemaakte of toegevoegde stem, Nederlandse stem, geschikt voor Nederlands, vrouw */
    const punt=v=>(v.category&&v.category!='premade'?8:0)+(v.labels?.language=='nl'?4:0)+(isNl(v)?1:0)+(v.labels?.gender=='female'?2:0);
    voices.sort((a,b)=>punt(b)-punt(a));const v=voices[0];
    if(arg.includes('--proef')){const m=new URL('proef/',map);mkdirSync(m,{recursive:true});
      for(const x of voices.slice(0,5)){const n=x.name.split(' - ')[0].replace(/[^\p{L}\d ]/gu,'').trim();
        writeFileSync(new URL(encodeURIComponent(n)+'.mp3',m),await spreek(x.voice_id,'Muurzit. Zak tot je knieën recht gebogen zijn en blijf rustig zitten.'));
        console.log(`${n}:  --stem ${x.voice_id}`)}
      console.log('Klaar. Luister ze af in de map stem/proef.');if(process.platform=='darwin'&&!process.env.GEEN_OPEN)execFileSync('open',[fileURLToPath(m)]);process.exit()}
    if(!v)throw Error('Je account heeft geen stemmen. Voeg er op elevenlabs.io een toe.');
    id=v.voice_id;console.log(`Stem: ${v.name}`)}
  const pad=new URL('lijst.json',map),lijst=existsSync(pad)?JSON.parse(readFileSync(pad)):{};
  const code=t=>createHash('sha1').update([t,id,MODEL,tempo].join('|')).digest('hex').slice(0,8);
  const bewaar=()=>writeFileSync(pad,JSON.stringify(lijst,null,0)+'\n');
  const nodig=alles.filter(([k,t])=>lijst[k]!=code(t)||!existsSync(new URL(k+'.mp3',map)));
  console.log(`${nodig.length} van ${alles.length} fragmenten te maken, ${tekens(nodig)} tekens.`);
  let klaar=0;const rij=[...nodig];
  const werk=async()=>{for(let x;x=rij.shift();){const[k,t]=x;
    writeFileSync(new URL(k+'.mp3',map),await spreek(id,t));lijst[k]=code(t);bewaar();process.stdout.write(`\r${++klaar}/${nodig.length}`)}};
  try{await Promise.all([werk(),werk()])}catch(e){rij.length=0;throw e}
  for(const k of Object.keys(lijst))if(!(k in teksten))delete lijst[k];bewaar();
  for(const f of readdirSync(map))if(f.endsWith('.mp3')&&!(f.slice(0,-4) in teksten))unlinkSync(new URL(f,map));
  console.log('\nKlaar. De opnames staan in de map stem.');
}catch(e){console.error('\n'+e.message+'\nWat al gemaakt is, blijft staan. Start het script opnieuw om verder te gaan.');process.exit(1)}
