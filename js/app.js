(function(){
'use strict';
const DB=window.ContacalDB, C=window.ContacalCalc, Charts=window.ContacalCharts, SEED=window.CONTACAL_SEED;
const MEALS=[['breakfast','Colazione'],['lunch','Pranzo'],['snack','Spuntino'],['dinner','Cena']];
const CORE_NUTRIENTS=['energy_kcal','protein_g','carbs_g','fiber_g','sugars_g','fat_g'];
const $=(s,r=document)=>r.querySelector(s); const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const fmt=(n,d=1)=>Number.isFinite(Number(n))?Number(n).toLocaleString('it-IT',{maximumFractionDigits:d,minimumFractionDigits:0}):'—';
const todayISO=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10)};
const dateLabel=iso=>new Date(iso+'T12:00:00').toLocaleDateString('it-IT',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
const shortDate=iso=>new Date(iso+'T12:00:00').toLocaleDateString('it-IT',{day:'2-digit',month:'2-digit'});
const uid=p=>`${p}_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
const clone=o=>JSON.parse(JSON.stringify(o));

const state={view:'home',selectedDate:todayISO(),profile:null,nutrients:[],foods:[],supplements:[],routines:[],measurements:[],diary:[],suppEntries:[],activities:[],sessions:[],timer:{mode:'stopwatch',running:false,startMs:null,elapsedMs:0,interval:null,countdownTargetMs:10*60000,countdownRemainingMs:10*60000,endMs:null,completed:false,hasStarted:false,audioContext:null}};

async function init(){
  await seedIfNeeded();
  await runMigrations();
  await reload();
  bindGlobal();
  renderAll();
}

async function seedIfNeeded(){
  const seeded=await DB.get('meta','seeded');
  if(seeded) return;
  await DB.bulkPut('nutrientDefinitions',SEED.nutrientDefinitions);
  await DB.bulkPut('foods',SEED.foods);
  await DB.bulkPut('supplements',SEED.supplements);
  await DB.bulkPut('activities',SEED.activities);
  await DB.put('profile',{id:'main',sex:'',birthDate:'',heightCm:'',activityLevel:'active',goal:'maintain',carbPercent:15,manualCalories:'',manualProteinG:'',createdAt:new Date().toISOString()});
  await DB.put('meta',{id:'seeded',version:1,at:new Date().toISOString()});
}

async function runMigrations(){
  const current=await DB.get('meta','appVersion');
  if(current?.version==='0.9.4') return;

  // Le definizioni dei nutrienti e il catalogo alimentare predefinito sono
  // versionati separatamente dalla logica dell'app. L'aggiornamento tocca
  // soltanto questi due archivi e non diario, profilo, misure o attività.
  for(const n of SEED.nutrientDefinitions){
    if(!(await DB.get('nutrientDefinitions',n.id))) await DB.put('nutrientDefinitions',n);
  }
  if(Array.isArray(SEED.foods)&&SEED.foods.length) await DB.bulkPut('foods',SEED.foods);

  const vitd=await DB.get('supplements','sup_vitd');
  if(vitd && Number(vitd.composition?.vitD_ug)===50 && !vitd.compositionDisplay?.vitD_ug){
    vitd.compositionDisplay={...(vitd.compositionDisplay||{}),vitD_ug:{value:2000,unit:'UI'}};
    vitd.note='Esempio: 2000 UI per dose (50 µg).';
    await DB.put('supplements',vitd);
  }
  const mag=await DB.get('supplements','sup_magnesium');
  if(mag && Number(mag.composition?.magnesium_mg)===200 && !mag.compositionDisplay?.magnesium_mg){
    mag.compositionDisplay={...(mag.compositionDisplay||{}),magnesium_mg:{value:0.2,unit:'g'}};
    await DB.put('supplements',mag);
  }
  await DB.put('meta',{id:'appVersion',version:'0.9.4',at:new Date().toISOString()});
}

async function reload(){
  [state.profile,state.nutrients,state.foods,state.supplements,state.routines,state.measurements,state.diary,state.suppEntries,state.activities,state.sessions]=await Promise.all([
    DB.get('profile','main'),DB.getAll('nutrientDefinitions'),DB.getAll('foods'),DB.getAll('supplements'),DB.getAll('supplementRoutines'),DB.getAll('measurements'),DB.getAll('diaryEntries'),DB.getAll('supplementEntries'),DB.getAll('activities'),DB.getAll('activitySessions')
  ]);
  state.foods.sort((a,b)=>a.name.localeCompare(b.name,'it'));
  state.supplements.sort((a,b)=>a.name.localeCompare(b.name,'it'));
  state.routines.sort((a,b)=>a.name.localeCompare(b.name,'it'));
  state.activities.sort((a,b)=>a.name.localeCompare(b.name,'it',{sensitivity:'base'})||(Number(a.met)||0)-(Number(b.met)||0)||String(a.variant||'').localeCompare(String(b.variant||''),'it',{sensitivity:'base'}));
  state.measurements.sort((a,b)=>a.date.localeCompare(b.date)||String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
  state.sessions.sort((a,b)=>(a.date+(a.startTime||'')).localeCompare(b.date+(b.startTime||'')));
}

function bindGlobal(){
  $$('.tab').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.view)));
  $$('dialog [data-close]').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
  document.addEventListener('click',async e=>{
    const go=e.target.closest('[data-go-view]'); if(go){switchView(go.dataset.goView);return;}
    const del=e.target.closest('[data-delete-entry]'); if(del){await DB.delete('diaryEntries',del.dataset.deleteEntry);await reload();renderToday();renderHome();renderCharts();}
    const ds=e.target.closest('[data-delete-suppentry]'); if(ds){await DB.delete('supplementEntries',ds.dataset.deleteSuppentry);await reload();renderToday();renderHome();renderCharts();}
    const dm=e.target.closest('[data-delete-measure]'); if(dm&&confirm('Eliminare questa misurazione?')){await DB.delete('measurements',dm.dataset.deleteMeasure);await reload();renderMeasures();renderToday();renderHome();renderCharts();renderProfile();}
    const da=e.target.closest('[data-delete-session]'); if(da&&confirm('Eliminare questa attività?')){await DB.delete('activitySessions',da.dataset.deleteSession);await reload();renderToday();renderHome();renderCharts();}
  });
}

function switchView(view){
  state.view=view;
  document.body.classList.toggle('home-mode',view==='home');
  $$('.view').forEach(v=>v.classList.toggle('active',v.id===`view-${view}`));
  const navView=['charts','profile'].includes(view)?'more':view;
  $$('.tab').forEach(t=>t.classList.toggle('active',t.dataset.view===navView));
  window.scrollTo(0,0);
  if(view==='charts')setTimeout(renderCharts,20);
}
function renderAll(){renderHome();renderToday();renderFoods();renderMeasures();renderCharts();renderProfile();renderMore();switchView(state.view);}
function pageHeading(title,subtitle=''){return `<div class="page-heading"><div class="page-heading-main"><button class="back-home" data-go-view="home" aria-label="Torna alla Home">‹</button><div><h1>${escapeHtml(title)}</h1>${subtitle?`<div class="muted small">${escapeHtml(subtitle)}</div>`:''}</div></div></div>`;}

function latestMeasurement(onOrBefore=null){
  const list=state.measurements.filter(m=>!onOrBefore||m.date<=onOrBefore); return list.length?list[list.length-1]:null;
}
function currentWeight(date=state.selectedDate){return Number(latestMeasurement(date)?.weightKg||latestMeasurement()?.weightKg||0)||null;}
function profileComplete(){return !!(state.profile?.sex&&state.profile?.birthDate&&Number(state.profile?.heightCm)>0&&currentWeight());}
function nutrientDef(id){return state.nutrients.find(n=>n.id===id)||{id,name:id,unit:'',group:'Altro'};}

function supplementUnitsFor(nid){
  const n=nutrientDef(nid); let units=[n.unit];
  if(nid==='vitD_ug') units=['UI','µg'];
  else if(nid==='magnesium_mg') units=['g','mg'];
  else if(n.unit==='mg') units=['mg','g','µg'];
  else if(n.unit==='µg') units=['µg','mg'];
  else if(n.unit==='g') units=['g','mg'];
  return [...new Set(units.filter(Boolean))];
}
function toCanonicalNutrientValue(nid,value,unit){
  const n=nutrientDef(nid),v=Number(value); if(!Number.isFinite(v))return NaN;
  if(nid==='vitD_ug' && unit==='UI') return v/40;
  const mass={g:1,mg:1e-3,'µg':1e-6};
  if(mass[unit] && mass[n.unit]) return v*mass[unit]/mass[n.unit];
  return unit===n.unit?v:NaN;
}
function supplementDisplayRecord(s,nid,canonical){
  const n=nutrientDef(nid),d=s?.compositionDisplay?.[nid];
  if(d && Number.isFinite(Number(d.value)) && d.unit){
    const main=`${fmt(d.value,3)} ${escapeHtml(d.unit)}`;
    return d.unit===n.unit?main:`${main} <span class="muted tiny">(= ${fmt(canonical,3)} ${escapeHtml(n.unit)})</span>`;
  }
  return `${fmt(canonical,3)} ${escapeHtml(n.unit)}`;
}
function supplementCompositionShort(s){
  const parts=Object.entries(s.composition||{}).slice(0,2).map(([nid,v])=>{const n=nutrientDef(nid);const d=s.compositionDisplay?.[nid];return `${n.name} ${d?`${fmt(d.value,3)} ${d.unit}`:`${fmt(v,3)} ${n.unit}`}`;});
  const extra=Math.max(0,Object.keys(s.composition||{}).length-parts.length);
  return parts.join(' · ')+(extra?` · +${extra}`:'');
}
function foodById(id){return state.foods.find(x=>x.id===id);}
function suppById(id){return state.supplements.find(x=>x.id===id);}
function routineById(id){return state.routines.find(x=>x.id===id);}
function activityById(id){return state.activities.find(x=>x.id===id);}
function colorDot(food){const c=C.foodColor(food);return `<span class="dot ${c}" title="${c==='green'?'Normale':c==='orange'?'Meglio limitare':'Da evitare'}"></span>`;}

function dayFoodEntries(date=state.selectedDate){return state.diary.filter(x=>x.date===date);}
function daySuppEntries(date=state.selectedDate){return state.suppEntries.filter(x=>x.date===date);}
function daySessions(date=state.selectedDate){return state.sessions.filter(x=>x.date===date);}

function aggregateDay(date=state.selectedDate){
  const totals={},coverage={};
  const foodEntries=dayFoodEntries(date);
  for(const e of foodEntries){const f=foodById(e.foodId);if(!f)continue;for(const [id,val] of Object.entries(f.nutrients||{})){totals[id]=(totals[id]||0)+Number(val)*Number(e.grams)/100;coverage[id]=(coverage[id]||0)+1;}}
  for(const e of daySuppEntries(date)){const s=suppById(e.supplementId);if(!s)continue;for(const [id,val] of Object.entries(s.composition||{})){totals[id]=(totals[id]||0)+Number(val)*Number(e.amount||1);}}
  totals.net_carbs_g=Math.max(0,Number(totals.carbs_g||0)-Number(totals.fiber_g||0));
  return {totals,coverage,foodCount:foodEntries.length};
}

function renderHome(){
  const el=$('#view-home'); if(!el)return;
  const date=todayISO(),weight=currentWeight(date),targets=C.macroTargets(state.profile,weight),{totals}=aggregateDay(date),sessions=daySessions(date),latest=latestMeasurement(date);
  const kcal=Number(totals.energy_kcal||0),protein=Number(totals.protein_g||0),carbs=Number(totals.net_carbs_g||0),mins=sessions.reduce((a,b)=>a+Number(b.minutes||0),0);
  const pct=(v,t)=>t>0?Math.min(100,Math.max(0,v/t*100)):0;
  el.innerHTML=`
    <section class="hero"><div class="brand">Contacal</div><div class="hero-tagline">La tua app fitness offline e privata</div><div class="privacy-line">Tutti i dati restano sul tuo dispositivo.</div></section>
    <div class="card home-summary">
      <div class="row between"><div><div class="home-section-title" style="margin:0 0 4px">Oggi</div><div class="home-kcal">${fmt(kcal,0)} ${targets?`/ ${fmt(targets.kcal,0)}`:''} kcal</div></div><button class="btn small secondary" data-home-action="today">Apri diario</button></div>
      <div class="summary-row"><div class="summary-line"><span>Proteine</span><strong>${fmt(protein)}${targets?` / ${fmt(targets.proteinG)} g`:' g'}</strong></div><div class="progress"><span style="width:${targets?pct(protein,targets.proteinG):0}%"></span></div></div>
      <div class="summary-row"><div class="summary-line"><span>Carboidrati netti</span><strong>${fmt(carbs)}${targets?` / ${fmt(targets.carbsG)} g`:' g'}</strong></div><div class="progress"><span style="width:${targets?pct(carbs,targets.carbsG):0}%"></span></div></div>
      <div class="summary-meta"><span class="summary-chip">🏃 ${fmt(mins,0)} min attività</span>${latest?`<span class="summary-chip">⚖️ ${fmt(latest.weightKg)} kg</span><span class="summary-chip">📏 vita ${fmt(latest.waistCm)} cm</span>`:''}</div>
    </div>
    ${!profileComplete()?'<div class="warning">Completa Profilo e registra almeno un peso per visualizzare i target e le stime personalizzate.</div>':''}
    <div class="home-section-title">Funzioni</div>
    <div class="feature-list">
      ${featureCard('🍽️','Diario alimentare','Colazione, pranzo, spuntino e cena','today')}
      ${featureCard('💊','Integratori','Dosi singole e routine giornaliere','supplements')}
      ${featureCard('🏃','Attività fisica','Cronometro, conto alla rovescia e calorie stimate','activity')}
      ${featureCard('📏','Misure corporee','Peso, vita, BMI e rapporto vita/altezza','measures')}
      ${featureCard('📊','Grafici','Peso, vita, macronutrienti e attività','charts')}
      ${featureCard('🥑','Alimenti','Cerca, aggiungi e modifica il database','foods')}
      ${featureCard('⚙️','Profilo e obiettivi','Fabbisogno, calorie e macronutrienti','profile')}
      ${featureCard('💾','Backup ed esportazione','Backup JSON e dati CSV','backup')}
    </div>`;
  $$('[data-home-action]',el).forEach(b=>b.onclick=()=>{
    const a=b.dataset.homeAction;
    if(['today','supplements','activity','measures','charts'].includes(a))state.selectedDate=todayISO();
    if(a==='today'){renderToday();renderCharts();switchView('today');}
    else if(a==='supplements')openRoutineManager();
    else if(a==='activity')openActivityDialog();
    else if(a==='measures'){renderMeasures();switchView('measures');}
    else if(a==='charts'){renderCharts();switchView('charts');}
    else if(a==='backup'){switchView('profile');setTimeout(()=>$('#backupCard')?.scrollIntoView({behavior:'smooth',block:'start'}),60);}
    else switchView(a);
  });
}
function featureCard(icon,title,desc,action){return `<button class="feature-card" data-home-action="${action}"><span class="feature-icon">${icon}</span><span class="feature-copy"><span class="feature-title">${escapeHtml(title)}</span><span class="feature-desc">${escapeHtml(desc)}</span></span><span class="feature-arrow">›</span></button>`;}
function renderMore(){const el=$('#view-more');if(!el)return;el.innerHTML=`${pageHeading('Altro','Statistiche, impostazioni e gestione')}<div class="feature-list">${featureCard('📊','Grafici','Andamento di misure, macro e attività','charts')}${featureCard('💊','Routine integratori','Crea e modifica i gruppi da aggiungere con un tocco','supplements')}${featureCard('⚙️','Profilo e obiettivi','Dati personali, fabbisogno e target','profile')}${featureCard('💾','Backup ed esportazione','Salva o trasferisci i dati locali','backup')}</div>`;$$('[data-home-action]',el).forEach(b=>b.onclick=()=>{const a=b.dataset.homeAction;if(a==='supplements')openRoutineManager();else if(a==='backup'){switchView('profile');setTimeout(()=>$('#backupCard')?.scrollIntoView({behavior:'smooth',block:'start'}),60);}else switchView(a);});}

function renderToday(){
  const el=$('#view-today'); const weight=currentWeight(); const targets=C.macroTargets(state.profile,weight); const {totals,coverage,foodCount}=aggregateDay(); const kcal=Number(totals.energy_kcal||0);
  const progress=targets?Math.min(100,kcal/targets.kcal*100):0; const sessions=daySessions(); const active=sessions.reduce((s,x)=>s+Number(x.activeKcal||0),0); const mins=sessions.reduce((s,x)=>s+Number(x.minutes||0),0);
  let mealsHtml=MEALS.map(([id,label])=>{const entries=dayFoodEntries().filter(x=>x.meal===id);return `<div class="meal"><div class="row between"><div class="strong">${label}</div><button class="btn small secondary" data-add-food="${id}">+ Alimento</button></div><div>${entries.length?entries.map(e=>entryFoodHtml(e)).join(''):'<div class="muted small" style="padding:8px 0">Nessun alimento</div>'}</div></div>`}).join('');
  const supps=daySuppEntries();
  const macroKcal={p:Number(totals.protein_g||0)*4,c:Number(totals.net_carbs_g||0)*4,f:Number(totals.fat_g||0)*9}; const macroSum=macroKcal.p+macroKcal.c+macroKcal.f;
  el.innerHTML=`${pageHeading('Oggi','Diario alimentare e riepilogo della giornata')}
    <div class="card">
      <div class="row between wrap"><div><h2 style="margin:0">${dateLabel(state.selectedDate)}</h2><div class="muted small">Diario giornaliero</div></div><div class="date-nav"><button class="icon-btn" id="prevDay">‹</button><input id="dayPicker" type="date" value="${state.selectedDate}"><button class="icon-btn" id="nextDay">›</button></div></div>
    </div>
    ${!profileComplete()?'<div class="warning card">Completa Profilo e registra almeno un peso per ottenere fabbisogno, target e stime dell’attività.</div>':''}
    <div class="card"><div class="row between"><div><div class="big-kcal">${fmt(kcal,0)} ${targets?`/ ${fmt(targets.kcal,0)}`:''} kcal</div><div class="muted small">Calorie registrate${targets?' / obiettivo':''}</div></div><div class="pill">${targets?fmt(progress,0)+'%':'Target n.d.'}</div></div><div class="progress" style="margin-top:12px"><span style="width:${progress}%"></span></div>
      <div class="grid three" style="margin-top:14px">
        <div class="stat"><div class="value">${fmt(totals.protein_g||0)} g</div><div class="label">Proteine${targets?` / ${fmt(targets.proteinG)} g`:''}</div></div>
        <div class="stat"><div class="value">${fmt(totals.net_carbs_g||0)} g</div><div class="label">Carboidrati netti${targets?` / ${fmt(targets.carbsG)} g (${fmt(targets.carbPct,0)}%)`:''}</div></div>
        <div class="stat"><div class="value">${fmt(totals.fat_g||0)} g</div><div class="label">Grassi${targets?` / ${fmt(targets.fatG)} g`:''}</div></div>
      </div><div class="muted tiny" style="margin-top:8px">Carboidrati totali ${fmt(totals.carbs_g||0)} g · fibre ${fmt(totals.fiber_g||0)} g · netti ${fmt(totals.net_carbs_g||0)} g</div>
    </div>
    <div class="card"><div class="section-title"><h2>Pasti</h2></div>${mealsHtml}</div>
    <div class="card"><div class="section-title"><h2>Integratori</h2><div class="row wrap"><button class="btn small secondary" id="addSupplement">+ Singolo</button><button class="btn small ghost" id="manageRoutines">Gestisci routine</button></div></div>${state.routines.length?`<div class="muted tiny">Aggiungi tutti gli integratori di una routine con un solo tocco:</div><div class="quick-routines">${state.routines.map(r=>`<button class="btn small quick-routine" data-quick-routine="${r.id}">+ ${escapeHtml(r.name)}</button>`).join('')}</div>`:'<div class="muted small" style="margin-bottom:8px">Nessuna routine salvata.</div>'}${supps.length?`<div style="margin-top:10px">${supps.map(entrySuppHtml).join('')}</div>`:'<div class="muted small" style="margin-top:10px">Nessun integratore registrato oggi.</div>'}</div>
    <div class="card"><div class="section-title"><h2>Attività fisica</h2><button class="btn small secondary" id="addActivity">+ Attività / timer</button></div><div class="grid two"><div class="stat"><div class="value">${fmt(mins,0)} min</div><div class="label">Attività oggi</div></div><div class="stat"><div class="value">${fmt(active,0)} kcal</div><div class="label">Calorie attive stimate</div></div></div>${sessions.length?`<div style="margin-top:8px">${sessions.map(entryActivityHtml).join('')}</div>`:'<div class="muted small" style="margin-top:10px">Nessuna attività registrata.</div>'}</div>
    <div class="card"><details><summary class="strong">Riepilogo nutrienti della giornata</summary><div id="dailyNutrients" style="margin-top:10px">${nutrientSummaryHtml(totals,coverage,foodCount)}</div></details></div>
    <div class="card"><h2 style="font-size:1.05rem">Macronutrienti oggi</h2><div class="chart-wrap"><canvas id="todayPie" data-height="220"></canvas></div><div class="muted tiny">Il grafico usa l’energia stimata da proteine, carboidrati netti e grassi; le calorie ufficiali restano quelle registrate negli alimenti.</div></div>`;
  $('#dayPicker',el).addEventListener('change',e=>{state.selectedDate=e.target.value||todayISO();renderToday();renderCharts();});
  $('#prevDay',el).onclick=()=>changeDay(-1); $('#nextDay',el).onclick=()=>changeDay(1);
  $$('[data-add-food]',el).forEach(b=>b.onclick=()=>openFoodPicker(b.dataset.addFood));
  $('#addSupplement',el).onclick=openSupplementPicker; $('#manageRoutines',el).onclick=openRoutineManager; $$('[data-quick-routine]',el).forEach(b=>b.onclick=()=>addRoutineToDay(b.dataset.quickRoutine)); $('#addActivity',el).onclick=openActivityDialog;
  setTimeout(()=>{const cv=$('#todayPie');if(cv) Charts.pie(cv,[{label:'Proteine',value:macroKcal.p,color:'#477a5a'},{label:'Carboidrati netti',value:macroKcal.c,color:'#c28a38'},{label:'Grassi',value:macroKcal.f,color:'#6f6b8f'}]);},0);
}

function changeDay(delta){const d=new Date(state.selectedDate+'T12:00:00');d.setDate(d.getDate()+delta);state.selectedDate=d.toISOString().slice(0,10);renderToday();renderCharts();}
function entryFoodHtml(e){const f=foodById(e.foodId);if(!f)return'';const kcal=Number(f.nutrients?.energy_kcal||0)*e.grams/100;return `<div class="entry"><div class="entry-main"><div class="entry-name">${colorDot(f)} ${escapeHtml(f.name)}</div><div class="entry-meta">${fmt(e.grams)} g · ${fmt(kcal,0)} kcal</div></div><button class="btn small ghost" data-delete-entry="${e.id}">Rimuovi</button></div>`;}
function entrySuppHtml(e){const s=suppById(e.supplementId);if(!s)return'';return `<div class="entry"><div><div class="entry-name">💊 ${escapeHtml(s.name)}</div><div class="entry-meta">${fmt(e.amount)} × ${escapeHtml(s.servingLabel||s.unitLabel||'dose')}${e.routineName?` · routine ${escapeHtml(e.routineName)}`:''}</div></div><button class="btn small ghost" data-delete-suppentry="${e.id}">Rimuovi</button></div>`;}
function entryActivityHtml(e){const a=activityById(e.activityId);const name=a?`${a.name} — ${a.variant}`:(e.activityName||'Attività');return `<div class="entry"><div><div class="entry-name">🏃 ${escapeHtml(name)}</div><div class="entry-meta">${fmt(e.minutes,0)} min · ${e.activeKcal!=null?fmt(e.activeKcal,0)+' kcal attive stimate':'calorie n.d.'}</div></div><button class="btn small ghost" data-delete-session="${e.id}">Rimuovi</button></div>`;}

function nutrientSummaryHtml(totals,coverage,foodCount){
  const groups={}; state.nutrients.forEach(n=>{if(totals[n.id]==null)return;(groups[n.group]??=[]).push(n);});
  if(!Object.keys(groups).length)return '<div class="muted small">Nessun nutriente registrato.</div>';
  return Object.entries(groups).map(([g,defs])=>`<div class="group-title">${escapeHtml(g)}</div>${defs.map(n=>{const partial=foodCount>0&&Number(coverage[n.id]||0)<foodCount;const shown=n.id==='magnesium_mg'?`${fmt(Number(totals[n.id])/1000,3)} g`:n.id==='vitD_ug'?`${fmt(totals[n.id],1)} µg <span class="muted tiny">(${fmt(Number(totals[n.id])*40,0)} UI)</span>`:`${fmt(totals[n.id],n.unit==='µg'?1:2)} ${escapeHtml(n.unit)}`;return `<div class="nutrient-line"><span>${escapeHtml(n.name)}${partial?' <span class="badge">parziale</span>':''}</span><strong>${shown}</strong></div>`}).join('')}`).join('');
}

function openFoodPicker(meal){
  const d=$('#foodPickerDialog'),body=$('#foodPickerBody');
  body.innerHTML=`<div class="field"><input id="foodPickerSearch" class="search" placeholder="Cerca alimento…" autocomplete="off"></div><div id="foodPickerList"></div>`;
  const render=(q='')=>{const list=state.foods.filter(f=>f.name.toLowerCase().includes(q.toLowerCase())).slice(0,60);$('#foodPickerList',body).innerHTML=list.map(f=>`<button class="food-result" style="width:100%;border-left:0;border-right:0;border-top:0;background:transparent;text-align:left" data-pick-food="${f.id}"><div><div class="food-title">${colorDot(f)} ${escapeHtml(f.name)}</div><div class="food-meta">${fmt(f.nutrients?.energy_kcal||0,0)} kcal / 100 g · IG ${f.gi??'n.d.'}</div></div><span>›</span></button>`).join('')||'<div class="muted small">Nessun risultato.</div>';$$('[data-pick-food]',body).forEach(b=>b.onclick=()=>foodQuantityStep(b.dataset.pickFood,meal));};
  $('#foodPickerSearch',body).oninput=e=>render(e.target.value);render();if(!d.open)d.showModal();setTimeout(()=>$('#foodPickerSearch',body).focus(),50);
}
function foodQuantityStep(foodId,meal){const f=foodById(foodId),body=$('#foodPickerBody');const options=[`<option value="1" data-kind="grams">grammi</option>`,...(f.portions||[]).map((p,i)=>`<option value="${p.grams}" data-kind="portion">${escapeHtml(p.label)} (${fmt(p.grams)} g)</option>`)].join('');body.innerHTML=`<div class="row" style="margin-bottom:14px">${colorDot(f)}<div><div class="strong">${escapeHtml(f.name)}</div><div class="muted small">${fmt(f.nutrients?.energy_kcal||0,0)} kcal / 100 g</div></div></div><div class="form-grid"><div class="field"><label>Quantità</label><input id="foodQty" type="number" min="0" step="10" inputmode="decimal" value="100"><div id="foodQtyHelp" class="muted tiny">Le frecce cambiano la quantità di 10 g; puoi sempre digitare un valore preciso, es. 15,2.</div></div><div class="field"><label>Unità</label><select id="foodUnit">${options}</select></div></div><div id="foodQtyPreview" class="success"></div><div class="dialog-actions"><button class="btn secondary" id="backFood">Indietro</button><button class="btn" id="saveFoodEntry">Aggiungi</button></div>`;let previousKind='grams';const updateStep=(reset=false)=>{const opt=$('#foodUnit',body).selectedOptions[0],input=$('#foodQty',body),kind=opt?.dataset.kind||'grams';input.min='0';input.step=kind==='grams'?'10':'1';if(reset&&kind!==previousKind)input.value=kind==='grams'?'100':'1';previousKind=kind;$('#foodQtyHelp',body).textContent=kind==='grams'?'Le frecce cambiano la quantità di 10 g; puoi sempre digitare un valore preciso, es. 15,2.':'Le frecce cambiano una porzione alla volta; puoi comunque digitare manualmente una quantità diversa.';};const update=()=>{updateStep(false);const grams=Number($('#foodQty',body).value)*Number($('#foodUnit',body).value);const kcal=Number(f.nutrients?.energy_kcal||0)*grams/100;$('#foodQtyPreview',body).textContent=`${fmt(grams,2)} g · circa ${fmt(kcal,0)} kcal`;};$('#foodQty',body).oninput=update;$('#foodUnit',body).onchange=()=>{updateStep(true);update();};update();$('#backFood',body).onclick=()=>openFoodPicker(meal);$('#saveFoodEntry',body).onclick=async()=>{const grams=Number($('#foodQty',body).value)*Number($('#foodUnit',body).value);if(!(grams>0))return alert('Inserisci una quantità valida.');await DB.put('diaryEntries',{id:uid('de'),date:state.selectedDate,meal,foodId,grams,createdAt:new Date().toISOString()});$('#foodPickerDialog').close();await reload();renderToday();renderHome();renderCharts();};}

function openSupplementPicker(){
  const d=$('#supplementDialog'),body=$('#supplementBody');
  body.innerHTML=`<div class="row between wrap" style="margin-bottom:10px"><div class="muted small">Scegli un integratore già registrato: una dose corrisponde alla dose abituale salvata.</div><button class="btn small secondary" id="createSuppFromPicker">+ Nuovo integratore</button></div><div class="stack">${state.supplements.map(s=>`<button class="food-result" data-pick-supp="${s.id}"><div><div class="food-title">💊 ${escapeHtml(s.name)}</div><div class="food-meta">${escapeHtml(s.servingLabel||s.unitLabel||'dose')}${supplementCompositionShort(s)?` · ${escapeHtml(supplementCompositionShort(s))}`:''}</div></div><span>›</span></button>`).join('')||'<div class="muted small">Nessun integratore registrato. Creane uno con il pulsante qui sopra.</div>'}</div>`;
  $$('#supplementBody [data-pick-supp]',d).forEach(b=>b.onclick=()=>suppQuantityStep(b.dataset.pickSupp));
  $('#createSuppFromPicker',body).onclick=()=>{d.close();openSupplementEditor(null);};
  if(!d.open)d.showModal();
}
function suppQuantityStep(id){
  const s=suppById(id),body=$('#supplementBody');
  body.innerHTML=`<div class="strong" style="margin-bottom:4px">💊 ${escapeHtml(s.name)}</div><div class="muted small" style="margin-bottom:12px">Dose salvata: <strong>${escapeHtml(s.servingLabel||s.unitLabel||'1 dose')}</strong></div><div class="field"><label>Quante dosi hai assunto?</label><input id="suppAmount" type="number" min="0.1" step="0.1" inputmode="decimal" value="1"></div><div class="mini-list">${Object.entries(s.composition||{}).map(([nid,v])=>{const n=nutrientDef(nid);return `<div class="nutrient-line"><span>${escapeHtml(n.name)}</span><strong>${supplementDisplayRecord(s,nid,v)} / dose</strong></div>`}).join('')}</div><div class="dialog-actions"><button class="btn secondary" id="backSupp">Indietro</button><button class="btn" id="saveSuppEntry">Aggiungi</button></div>`;
  $('#backSupp',body).onclick=openSupplementPicker;
  $('#saveSuppEntry',body).onclick=async()=>{const amount=Number($('#suppAmount',body).value);if(!(amount>0))return alert('Inserisci una quantità valida.');await DB.put('supplementEntries',{id:uid('se'),date:state.selectedDate,supplementId:id,amount,createdAt:new Date().toISOString()});$('#supplementDialog').close();await reload();renderToday();renderHome();renderCharts();};
}

function routineItemsText(r){return (r.items||[]).map(i=>{const s=suppById(i.supplementId);return s?`${fmt(i.amount,2)} × ${s.name}`:null;}).filter(Boolean).join(' · ');}
function openRoutineManager(){
  const d=$('#routineDialog'),body=$('#routineBody');$('#routineTitle').textContent='Routine integratori';
  body.innerHTML=`<div class="row between wrap" style="margin-bottom:12px"><div class="muted small">Crea gruppi di integratori abituali e aggiungili alla giornata con un solo pulsante.</div><div class="row wrap"><button class="btn small secondary" id="singleSuppFromRoutine">+ Integratore singolo</button><button class="btn small" id="newRoutine">+ Nuova routine</button></div></div><div class="stack">${state.routines.length?state.routines.map(r=>`<div class="card" style="margin:0"><div class="row between wrap"><div><div class="strong">💊 ${escapeHtml(r.name)}</div><div class="muted tiny" style="margin-top:3px">${escapeHtml(routineItemsText(r)||'Routine vuota')}</div></div><div class="routine-actions"><button class="btn small" data-add-routine="${r.id}">Aggiungi alla giornata</button><button class="btn small secondary" data-edit-routine="${r.id}">Modifica</button></div></div></div>`).join(''):'<div class="muted small">Non hai ancora creato routine.</div>'}</div>`;
  $('#singleSuppFromRoutine',body).onclick=()=>{d.close();openSupplementPicker();};
  $('#newRoutine',body).onclick=()=>openRoutineEditor(null);
  $$('[data-edit-routine]',body).forEach(b=>b.onclick=()=>openRoutineEditor(b.dataset.editRoutine));
  $$('[data-add-routine]',body).forEach(b=>b.onclick=()=>addRoutineToDay(b.dataset.addRoutine));
  if(!d.open)d.showModal();
}
function openRoutineEditor(id){
  const original=id?routineById(id):null,r=clone(original||{id:uid('routine'),name:'Routine giornaliera',items:[]}),d=$('#routineDialog'),body=$('#routineBody');$('#routineTitle').textContent=original?'Modifica routine':'Nuova routine';
  const amounts=Object.fromEntries((r.items||[]).map(i=>[i.supplementId,Number(i.amount)||0]));
  body.innerHTML=`<div class="field"><label>Nome routine</label><input id="routineName" value="${attr(r.name||'')}" placeholder="es. Routine giornaliera"></div><div class="muted small" style="margin-bottom:8px">Imposta quante dosi abituali di ciascun prodotto fanno parte della routine. Lascia 0 per escluderlo.</div><div>${state.supplements.map(s=>`<div class="routine-row"><div><div class="strong">${escapeHtml(s.name)}</div><div class="muted tiny">${escapeHtml(s.servingLabel||s.unitLabel||'dose')}${supplementCompositionShort(s)?` · ${escapeHtml(supplementCompositionShort(s))}`:''}</div></div><div><label class="tiny">Dosi</label><input data-routine-supp="${s.id}" type="number" min="0" step="0.1" inputmode="decimal" value="${attr(amounts[s.id]||0)}"></div></div>`).join('')||'<div class="warning">Prima crea almeno un integratore nel database.</div>'}</div><div class="dialog-actions">${original?'<button class="btn danger" id="deleteRoutine">Elimina</button>':''}<button class="btn secondary" id="cancelRoutine">Indietro</button><button class="btn" id="saveRoutine">Salva routine</button></div>`;
  $('#cancelRoutine',body).onclick=openRoutineManager;
  $('#saveRoutine',body).onclick=async()=>{const name=$('#routineName',body).value.trim();if(!name)return alert('Inserisci un nome per la routine.');const items=$$('[data-routine-supp]',body).map(i=>({supplementId:i.dataset.routineSupp,amount:Number(i.value||0)})).filter(i=>i.amount>0);if(!items.length)return alert('Aggiungi almeno un integratore alla routine.');await DB.put('supplementRoutines',{...r,name,items,updatedAt:new Date().toISOString()});await reload();renderToday();renderHome();renderFoods();renderMore();openRoutineManager();};
  if(original)$('#deleteRoutine',body).onclick=async()=>{if(!confirm(`Eliminare la routine “${r.name}”?`))return;await DB.delete('supplementRoutines',r.id);await reload();renderToday();renderHome();renderFoods();renderMore();openRoutineManager();};
}
async function addRoutineToDay(id){
  const r=routineById(id);if(!r)return;
  const valid=(r.items||[]).filter(i=>i.amount>0&&suppById(i.supplementId));if(!valid.length)return alert('Questa routine non contiene integratori disponibili.');
  const already=daySuppEntries().some(e=>e.routineId===id);if(already&&!confirm(`La routine “${r.name}” risulta già aggiunta in questa giornata. Aggiungerla di nuovo?`))return;
  const now=new Date().toISOString();for(const i of valid)await DB.put('supplementEntries',{id:uid('se'),date:state.selectedDate,supplementId:i.supplementId,amount:Number(i.amount),routineId:r.id,routineName:r.name,createdAt:now});
  $('#routineDialog')?.close();await reload();renderToday();renderHome();renderCharts();
}

function renderFoods(){const el=$('#view-foods');el.innerHTML=`${pageHeading('Alimenti','Catalogo locale separato dalla logica dell’app')}<div class="card"><div class="row between wrap"><div><h2>Catalogo alimenti</h2><div class="muted small">${state.foods.length} alimenti · modificabili e importabili senza toccare diario, profilo o attività</div></div><div class="row wrap"><button class="btn small ghost" id="newNutrient">+ Nutriente</button><button class="btn small secondary" id="newSupp">+ Integratore</button><button class="btn small" id="newFood">+ Alimento</button></div></div><div class="success" style="margin-top:12px"><strong>Inserimento sicuro:</strong> puoi aggiungere un alimento dalla schermata oppure importare un catalogo JSON/CSV. L’importazione aggiorna esclusivamente alimenti e definizioni dei nutrienti.</div><div class="row wrap" style="margin-top:12px"><label class="btn small secondary" style="cursor:pointer">Importa alimenti<input id="importFoods" type="file" accept=".json,.csv,application/json,text/csv" class="hidden"></label><button class="btn small ghost" id="exportFoodCatalog">Esporta catalogo JSON</button><button class="btn small ghost" id="exportFoodCatalogCSV">Esporta catalogo CSV</button><button class="btn small ghost" id="foodCsvTemplate">Modello CSV</button></div><div class="muted tiny" style="margin-top:8px">Per grandi quantità: compila il CSV usando gli ID dei nutrienti nelle intestazioni, oppure usa il JSON esportato come modello. In caso di stesso ID o stesso nome, il record viene aggiornato; gli altri vengono aggiunti.</div></div><div class="card"><input id="foodSearch" class="search" placeholder="Cerca nel database…"><div id="foodList" style="margin-top:8px"></div></div><div class="card"><div class="section-title"><h2 style="font-size:1.05rem">Integratori</h2><button class="btn small ghost" id="openRoutinesFromFoods">Routine</button></div><div id="suppList"></div></div>`;
 const renderList=()=>{const q=$('#foodSearch',el).value.toLowerCase();const list=state.foods.filter(f=>f.name.toLowerCase().includes(q));$('#foodList',el).innerHTML=list.map(f=>`<button class="food-result" style="width:100%;background:transparent;border-left:0;border-right:0;border-top:0;text-align:left" data-edit-food="${f.id}"><div><div class="food-title">${colorDot(f)} ${escapeHtml(f.name)}</div><div class="food-meta">${escapeHtml(f.category||'Senza categoria')} · ${fmt(f.nutrients?.energy_kcal||0,0)} kcal/100 g · IG ${f.gi??'n.d.'}</div></div><span>Modifica</span></button>`).join('');$$('[data-edit-food]',el).forEach(b=>b.onclick=()=>openFoodEditor(b.dataset.editFood));};
 $('#foodSearch',el).oninput=renderList;renderList();$('#suppList',el).innerHTML=state.supplements.map(s=>`<button class="food-result" style="width:100%;background:transparent;border-left:0;border-right:0;border-top:0;text-align:left" data-edit-supp="${s.id}"><div><div class="food-title">💊 ${escapeHtml(s.name)}</div><div class="food-meta">${escapeHtml(s.servingLabel||'dose')}${supplementCompositionShort(s)?` · ${escapeHtml(supplementCompositionShort(s))}`:''}</div></div><span>Modifica</span></button>`).join('');$$('[data-edit-supp]',el).forEach(b=>b.onclick=()=>openSupplementEditor(b.dataset.editSupp));$('#newFood',el).onclick=()=>openFoodEditor(null);$('#newSupp',el).onclick=()=>openSupplementEditor(null);$('#newNutrient',el).onclick=addCustomNutrient;$('#openRoutinesFromFoods',el).onclick=openRoutineManager;$('#importFoods',el).onchange=importFoodsFile;$('#exportFoodCatalog',el).onclick=exportFoodCatalogJSON;$('#exportFoodCatalogCSV',el).onclick=()=>exportCSV('contacal-catalogo-alimenti.csv',foodCatalogCSVRows(false));$('#foodCsvTemplate',el).onclick=downloadFoodCSVTemplate;
}


async function addCustomNutrient(){
  const name=prompt('Nome del nuovo nutriente (es. Astaxantina):'); if(!name?.trim())return;
  const unit=prompt('Unità di misura (es. mg, µg, g):','mg'); if(!unit?.trim())return;
  const group=prompt('Gruppo (es. Vitamine, Minerali, Altri composti):','Altri composti')||'Altri composti';
  const base=name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'')||'nutriente';
  let id=`custom_${base}`,i=2; while(state.nutrients.some(n=>n.id===id)){id=`custom_${base}_${i++}`;}
  await DB.put('nutrientDefinitions',{id,name:name.trim(),unit:unit.trim(),group:group.trim(),custom:true});
  await reload(); renderFoods(); alert('Nutriente aggiunto. Ora è disponibile negli alimenti e negli integratori.');
}

function coreFields(n={}){return `<div class="form-grid">${[['energy_kcal','Calorie (kcal)'],['protein_g','Proteine (g)'],['carbs_g','Carboidrati (g)'],['fiber_g','Fibre (g)'],['sugars_g','Zuccheri (g)'],['fat_g','Grassi (g)']].map(([id,label])=>`<div class="field"><label>${label} / 100 g</label><input data-core="${id}" type="number" min="0" step="0.001" inputmode="decimal" value="${n[id]??''}"></div>`).join('')}</div>`;}
function openFoodEditor(id){const original=id?foodById(id):null;const f=clone(original||{id:uid('food'),name:'',category:'',gi:'',flags:{},portions:[],nutrients:{}});const d=$('#foodEditDialog'),body=$('#foodEditBody');$('#foodEditTitle').textContent=original?'Modifica alimento':'Nuovo alimento';body.innerHTML=`<div class="form-grid"><div class="field"><label>Nome</label><input id="feName" value="${attr(f.name)}"></div><div class="field"><label>Categoria</label><input id="feCategory" value="${attr(f.category||'')}"></div><div class="field"><label>Indice glicemico</label><input id="feGI" type="number" min="0" step="1" value="${attr(f.gi??'')}"></div><div class="field"><label>Bollino (anteprima)</label><div id="feColor" class="pill" style="margin-top:5px"></div></div></div><div class="group-title">Regole colore</div><div class="stack small"><label><input type="checkbox" id="flagSalt" ${f.flags?.highSaltSmallPortion?'checked':''}> Molto salato già in piccola porzione</label><label><input type="checkbox" id="flagFruit" ${f.flags?.sugaryFruit?'checked':''}> Frutta molto zuccherina</label><label><input type="checkbox" id="flagOil" ${f.flags?.processedOmega6Oil?'checked':''}> Olio processato / da limitare</label><label><input type="checkbox" id="flagSweet" ${f.flags?.sweetenerPolyol?'checked':''}> Dolcificante</label><label><input type="checkbox" id="flagUltra" ${f.flags?.ultraProcessed?'checked':''}> Ultraprocessato</label></div><div class="group-title">Macronutrienti</div>${coreFields(f.nutrients)}<div class="group-title">Porzioni pratiche</div><div class="muted tiny">Una riga per porzione: nome | grammi. Esempio: 1 cucchiaio | 15</div><textarea id="fePortions" class="search" rows="4" style="margin-top:7px">${escapeHtml((f.portions||[]).map(p=>`${p.label} | ${p.grams}`).join('\n'))}</textarea><div class="group-title">Altri nutrienti</div><div id="feOtherList"></div><div class="row"><select id="feNutrientSelect">${state.nutrients.filter(n=>!CORE_NUTRIENTS.includes(n.id)).map(n=>`<option value="${n.id}">${escapeHtml(n.group)} — ${escapeHtml(n.name)} (${escapeHtml(n.unit)})</option>`).join('')}</select><input id="feNutrientValue" type="number" min="0" step="0.001" placeholder="Valore /100 g"><button class="btn small secondary" id="feAddNutrient">Aggiungi</button></div><div class="dialog-actions">${original?'<button class="btn danger" id="deleteFood">Elimina</button>':''}<button class="btn" id="saveFood">Salva</button></div>`;
 let other=Object.fromEntries(Object.entries(f.nutrients||{}).filter(([k])=>!CORE_NUTRIENTS.includes(k)));const renderOther=()=>{$('#feOtherList',body).innerHTML=Object.entries(other).map(([nid,v])=>{const n=nutrientDef(nid);return `<div class="nutrient-line"><span>${escapeHtml(n.name)}</span><span><strong>${fmt(v,3)} ${escapeHtml(n.unit)}</strong> <button class="btn small ghost" data-rm-nut="${nid}">×</button></span></div>`}).join('')||'<div class="muted small">Nessun altro nutriente.</div>';$$('[data-rm-nut]',body).forEach(b=>b.onclick=()=>{delete other[b.dataset.rmNut];renderOther();});};renderOther();
 const preferredSweetener=()=>{const n=$('#feName',body).value.trim().toLocaleLowerCase('it-IT');return n==='stevia'||n==='eritritolo';};const preview=()=>{const tmp={gi:Number($('#feGI',body).value),flags:{highSaltSmallPortion:$('#flagSalt',body).checked,sugaryFruit:$('#flagFruit',body).checked,processedOmega6Oil:$('#flagOil',body).checked,sweetenerPolyol:$('#flagSweet',body).checked,preferredSweetener:preferredSweetener(),ultraProcessed:$('#flagUltra',body).checked}};const c=C.foodColor(tmp);$('#feColor',body).innerHTML=`<span class="dot ${c}"></span>${c==='green'?'Normale':c==='orange'?'Meglio limitare':'Da evitare'}`;};['feName','feGI','flagSalt','flagFruit','flagOil','flagSweet','flagUltra'].forEach(x=>$('#'+x,body).addEventListener('input',preview));preview();
 $('#feAddNutrient',body).onclick=()=>{const nid=$('#feNutrientSelect',body).value,v=Number($('#feNutrientValue',body).value);if(!Number.isFinite(v)||v<0)return alert('Inserisci un valore valido.');other[nid]=v;$('#feNutrientValue',body).value='';renderOther();};
 $('#saveFood',body).onclick=async()=>{const name=$('#feName',body).value.trim();if(!name)return alert('Il nome è obbligatorio.');const nutrients={...other};$$('[data-core]',body).forEach(i=>{if(i.value!=='')nutrients[i.dataset.core]=Number(i.value);});const portions=$('#fePortions',body).value.split('\n').map(x=>x.trim()).filter(Boolean).map(line=>{const [label,g]=line.split('|').map(x=>x.trim());return {label,grams:Number(g)}}).filter(p=>p.label&&p.grams>0);const out={...f,name,category:$('#feCategory',body).value.trim(),gi:$('#feGI',body).value===''?null:Number($('#feGI',body).value),flags:{highSaltSmallPortion:$('#flagSalt',body).checked,sugaryFruit:$('#flagFruit',body).checked,processedOmega6Oil:$('#flagOil',body).checked,sweetenerPolyol:$('#flagSweet',body).checked,preferredSweetener:preferredSweetener(),ultraProcessed:$('#flagUltra',body).checked},portions,nutrients,updatedAt:new Date().toISOString()};await DB.put('foods',out);d.close();await reload();renderFoods();renderToday();};
 if(original)$('#deleteFood',body).onclick=async()=>{if(!confirm('Eliminare questo alimento dal database? Le vecchie voci del diario potrebbero non essere più leggibili.'))return;await DB.delete('foods',id);d.close();await reload();renderFoods();renderToday();};d.showModal();
}

function openSupplementEditor(id){
  const original=id?suppById(id):null;
  const s=clone(original||{id:uid('sup'),name:'',unitLabel:'capsula',servingLabel:'1 capsula',composition:{},compositionDisplay:{}});
  const d=$('#suppEditDialog'),body=$('#suppEditBody'); $('#suppEditTitle').textContent=original?'Modifica integratore':'Nuovo integratore';
  body.innerHTML=`<div class="success" style="margin-bottom:14px"><strong>Salva il tuo prodotto una sola volta.</strong><br><span class="small">Esempi: “Vitamina D3”, dose abituale “1 capsula”, Vitamina D “2000 UI”; oppure “Magnesio”, dose “1 misurino”, Magnesio “0,4 g”. In seguito, nel diario, basterà scegliere il prodotto e indicare quante dosi hai preso.</span></div><div class="form-grid"><div class="field"><label>Nome integratore / prodotto</label><input id="seName" value="${attr(s.name)}" placeholder="es. Vitamina D3 marca X"></div><div class="field"><label>Unità pratica</label><input id="seUnit" value="${attr(s.unitLabel||'')}" placeholder="capsula, compressa, goccia, misurino…"></div><div class="field full"><label>Dose abituale</label><input id="seServing" value="${attr(s.servingLabel||'')}" placeholder="es. 1 capsula, 2 gocce, 1 misurino"></div></div><div class="group-title">Composizione della dose abituale</div><div id="seCompList"></div><div class="supp-component-row"><select id="seNutrientSelect">${state.nutrients.filter(n=>n.id!=='energy_kcal').map(n=>`<option value="${n.id}">${escapeHtml(n.group)} — ${escapeHtml(n.name)}</option>`).join('')}</select><input id="seNutrientValue" type="number" min="0" step="0.001" inputmode="decimal" placeholder="Quantità"><select id="seNutrientUnit"></select><button class="btn small secondary" id="seAdd">Aggiungi</button></div><div id="seConversionHelp" class="muted tiny" style="margin-top:7px"></div><div class="dialog-actions">${original?'<button class="btn danger" id="deleteSupp">Elimina</button>':''}<button class="btn" id="saveSupp">Salva integratore</button></div>`;
  let comp={...(s.composition||{})},display={...(s.compositionDisplay||{})};
  const renderComp=()=>{$('#seCompList',body).innerHTML=Object.entries(comp).map(([nid,v])=>{const n=nutrientDef(nid);const fake={compositionDisplay:display};return `<div class="nutrient-line"><span>${escapeHtml(n.name)}</span><span><strong>${supplementDisplayRecord(fake,nid,v)}</strong> <button class="btn small ghost" data-rm-comp="${nid}">×</button></span></div>`}).join('')||'<div class="muted small">Composizione vuota: aggiungi almeno il nutriente principale del prodotto.</div>';$$('[data-rm-comp]',body).forEach(b=>b.onclick=()=>{delete comp[b.dataset.rmComp];delete display[b.dataset.rmComp];renderComp();});};
  const updateInputStep=()=>{const nid=$('#seNutrientSelect',body).value,unit=$('#seNutrientUnit',body).value;const input=$('#seNutrientValue',body);input.step=(nid==='vitD_ug'&&unit==='UI')?'50':unit==='µg'?'1':'0.1';};
  const updateUnits=()=>{const nid=$('#seNutrientSelect',body).value,units=supplementUnitsFor(nid);$('#seNutrientUnit',body).innerHTML=units.map(u=>`<option value="${attr(u)}">${escapeHtml(u)}</option>`).join('');const n=nutrientDef(nid);$('#seConversionHelp',body).innerHTML=nid==='vitD_ug'?'Per la vitamina D puoi inserire direttamente le UI: <strong>2000 UI = 50 µg</strong>. Le frecce cambiano il valore di 50 UI.':nid==='magnesium_mg'?'Per il magnesio puoi inserire direttamente i grammi; Contacal li converte internamente per sommarli agli alimenti.':n.group?.startsWith('Amminoacidi')?'Gli amminoacidi vengono conteggiati separatamente e non sommati di nuovo alle proteine.':`Unità di base del nutriente: ${escapeHtml(n.unit)}.`;updateInputStep();};
  renderComp();updateUnits(); $('#seNutrientSelect',body).onchange=updateUnits; $('#seNutrientUnit',body).onchange=updateInputStep;
  $('#seAdd',body).onclick=()=>{const nid=$('#seNutrientSelect',body).value,v=Number($('#seNutrientValue',body).value),unit=$('#seNutrientUnit',body).value,canonical=toCanonicalNutrientValue(nid,v,unit);if(!Number.isFinite(v)||v<0||!Number.isFinite(canonical))return alert('Inserisci un valore e un’unità validi.');comp[nid]=canonical;display[nid]={value:v,unit};$('#seNutrientValue',body).value='';renderComp();};
  $('#saveSupp',body).onclick=async()=>{const name=$('#seName',body).value.trim(),unitLabel=$('#seUnit',body).value.trim(),servingLabel=$('#seServing',body).value.trim();if(!name)return alert('Il nome è obbligatorio.');if(!servingLabel)return alert('Indica la dose abituale, per esempio “1 capsula” o “2 gocce”.');await DB.put('supplements',{...s,name,unitLabel,servingLabel,composition:comp,compositionDisplay:display,updatedAt:new Date().toISOString()});d.close();await reload();renderFoods();renderToday();};
  if(original)$('#deleteSupp',body).onclick=async()=>{if(!confirm('Eliminare questo integratore?'))return;await DB.delete('supplements',id);d.close();await reload();renderFoods();renderToday();}; d.showModal();
}

function renderMeasures(){const el=$('#view-measures'),latest=latestMeasurement();el.innerHTML=`${pageHeading('Misure','Peso, circonferenza vita e indicatori')}<div class="card"><h2>Nuova misurazione</h2><form id="measureForm"><div class="form-grid"><div class="field"><label>Data</label><input id="mDate" type="date" value="${state.selectedDate}"></div><div></div><div class="field"><label>Peso (kg)</label><input id="mWeight" type="number" min="20" max="400" step="0.1" inputmode="decimal" value="${latest?.weightKg||''}" required></div><div class="field"><label>Circonferenza vita (cm)</label><input id="mWaist" type="number" min="30" max="250" step="0.1" inputmode="decimal" value="${latest?.waistCm||''}" required></div></div><button class="btn block" type="submit">Registra misurazione</button></form></div><div class="card"><h2>Storico</h2>${state.measurements.length?[...state.measurements].reverse().slice(0,30).map(m=>`<div class="entry"><div><div class="entry-name">${new Date(m.date+'T12:00:00').toLocaleDateString('it-IT')}</div><div class="entry-meta">${fmt(m.weightKg)} kg · vita ${fmt(m.waistCm)} cm · BMI ${m.bmi!=null?fmt(m.bmi,2):'n.d.'} · vita/altezza ${m.waistHeightRatio!=null?fmt(m.waistHeightRatio,3):'n.d.'}</div></div><button class="btn small ghost" data-delete-measure="${m.id}">Rimuovi</button></div>`).join(''):'<div class="muted small">Ancora nessuna misurazione.</div>'}</div>`;$('#measureForm',el).onsubmit=async e=>{e.preventDefault();const date=$('#mDate',el).value,weightKg=Number($('#mWeight',el).value),waistCm=Number($('#mWaist',el).value),height=Number(state.profile?.heightCm);const prev=latestMeasurement(date);const rec={id:uid('m'),date,weightKg,waistCm,bmi:height?C.bmi(weightKg,height):null,waistHeightRatio:height?C.waistHeightRatio(waistCm,height):null,createdAt:new Date().toISOString()};await DB.put('measurements',rec);await reload();renderMeasures();renderToday();renderHome();renderCharts();renderProfile();let msg='Misurazione salvata.';if(prev){msg+=`\nPeso: ${signed(weightKg-prev.weightKg)} kg\nVita: ${signed(waistCm-prev.waistCm)} cm rispetto alla precedente.`;}alert(msg);};}
function signed(v){return `${v>0?'+':''}${fmt(v,1)}`;}

function renderCharts(){const el=$('#view-charts');const meas=state.measurements;const {totals}=aggregateDay();const sessions=state.sessions;const now=new Date(state.selectedDate+'T12:00:00'),week=[];for(let i=6;i>=0;i--){const d=new Date(now);d.setDate(d.getDate()-i);const iso=d.toISOString().slice(0,10);const mins=sessions.filter(s=>s.date===iso).reduce((a,b)=>a+Number(b.minutes||0),0);week.push({label:iso,short:d.toLocaleDateString('it-IT',{weekday:'short'}).slice(0,2),value:mins});}const weekSessions=sessions.filter(s=>week.some(w=>w.label===s.date));const totalWeek=weekSessions.reduce((s,x)=>s+Number(x.minutes||0),0),activeWeek=weekSessions.reduce((s,x)=>s+Number(x.activeKcal||0),0);
 el.innerHTML=`${pageHeading('Grafici','Confronti e andamento nel tempo')}<div class="card"><h2>Corpo</h2><div class="chart-wrap"><canvas id="weightChart" data-height="220"></canvas></div><div class="chart-wrap"><canvas id="waistChart" data-height="220"></canvas></div></div><div class="card"><h2>Macronutrienti — ${shortDate(state.selectedDate)}</h2><div class="chart-wrap"><canvas id="macroChart" data-height="220"></canvas></div></div><div class="card"><h2>Attività — ultimi 7 giorni</h2><div class="grid two"><div class="stat"><div class="value">${fmt(totalWeek,0)} min</div><div class="label">Minuti totali</div></div><div class="stat"><div class="value">${fmt(activeWeek,0)} kcal</div><div class="label">Calorie attive stimate</div></div></div><div class="chart-wrap" style="margin-top:12px"><canvas id="activityChart" data-height="220"></canvas></div></div>`;
 setTimeout(()=>{const wp=meas.map(m=>({label:shortDate(m.date),value:Number(m.weightKg)}));const wap=meas.map(m=>({label:shortDate(m.date),value:Number(m.waistCm)}));Charts.line($('#weightChart'),wp,'Peso','kg');Charts.line($('#waistChart'),wap,'Circonferenza vita','cm');Charts.pie($('#macroChart'),[{label:'Proteine',value:Number(totals.protein_g||0)*4,color:'#477a5a'},{label:'Carboidrati netti',value:Number(totals.net_carbs_g||0)*4,color:'#c28a38'},{label:'Grassi',value:Number(totals.fat_g||0)*9,color:'#6f6b8f'}]);Charts.bars($('#activityChart'),week,'Minuti di attività');},0);
}

function renderProfile(){const el=$('#view-profile');const weight=currentWeight(),bmr=C.bmrMifflin(state.profile,weight),tdee=C.tdee(state.profile,weight),targets=C.macroTargets(state.profile,weight);el.innerHTML=`${pageHeading('Profilo','Dati personali, obiettivi e backup')}<div class="card"><h2>Profilo e obiettivi</h2><form id="profileForm"><div class="form-grid"><div class="field"><label>Sesso</label><select id="pSex"><option value="">Seleziona…</option><option value="female" ${state.profile.sex==='female'?'selected':''}>Donna</option><option value="male" ${state.profile.sex==='male'?'selected':''}>Uomo</option></select></div><div class="field"><label>Data di nascita</label><input id="pBirth" type="date" value="${attr(state.profile.birthDate||'')}"></div><div class="field"><label>Altezza (cm)</label><input id="pHeight" type="number" min="100" max="250" step="0.1" value="${attr(state.profile.heightCm||'')}"></div><div class="field"><label>Livello di attività abituale</label><select id="pActivity"><option value="sedentary" ${state.profile.activityLevel==='sedentary'?'selected':''}>Sedentario — poca attività</option><option value="light" ${state.profile.activityLevel==='light'?'selected':''}>Leggermente attivo — 1-2 volte/settimana</option><option value="active" ${state.profile.activityLevel==='active'?'selected':''}>Attivo — es. palestra ~3 volte/settimana</option><option value="very" ${state.profile.activityLevel==='very'?'selected':''}>Molto attivo — attività intensa/frequente</option></select></div><div class="field"><label>Obiettivo</label><select id="pGoal"><option value="loss" ${state.profile.goal==='loss'?'selected':''}>Dimagrimento</option><option value="maintain" ${state.profile.goal==='maintain'?'selected':''}>Mantenimento</option><option value="gain" ${state.profile.goal==='gain'?'selected':''}>Aumento peso</option></select></div><div class="field"><label>Carboidrati netti (% calorie)</label><input id="pCarb" type="number" min="1" max="60" step="1" value="${attr(state.profile.carbPercent||15)}"></div><div class="field"><label>Target calorie manuale (vuoto = automatico)</label><input id="pCalories" type="number" min="500" max="8000" step="10" value="${attr(state.profile.manualCalories||'')}"></div><div class="field"><label>Proteine manuali g/die (vuoto = 1,6 g/kg)</label><input id="pProtein" type="number" min="10" max="500" step="1" value="${attr(state.profile.manualProteinG||'')}"></div></div><button class="btn block" type="submit">Salva profilo</button></form></div><div class="card"><h2>Stime correnti</h2>${profileComplete()?`<div class="grid two"><div class="stat"><div class="value">${fmt(bmr,0)} kcal</div><div class="label">Metabolismo a riposo stimato</div></div><div class="stat"><div class="value">${fmt(tdee,0)} kcal</div><div class="label">Fabbisogno giornaliero stimato</div></div><div class="stat"><div class="value">${fmt(targets.kcal,0)} kcal</div><div class="label">Target giornaliero</div></div><div class="stat"><div class="value">${fmt(targets.carbsG)} g</div><div class="label">Carboidrati netti (${fmt(targets.carbPct,0)}%)</div></div><div class="stat"><div class="value">${fmt(targets.proteinG)} g</div><div class="label">Proteine</div></div><div class="stat"><div class="value">${fmt(targets.fatG)} g</div><div class="label">Grassi residui</div></div></div><div class="muted tiny" style="margin-top:9px">Peso usato: ${fmt(weight)} kg. Le stime non sono misurazioni cliniche.</div>`:'<div class="muted small">Servono sesso, nascita, altezza e almeno una misurazione del peso.</div>'}</div><div class="card" id="backupCard"><h2>Backup ed esportazione</h2><div class="grid two"><button class="btn secondary" id="exportJSON">Backup JSON completo</button><label class="btn secondary" style="text-align:center;margin:0">Importa backup JSON<input id="importJSON" type="file" accept="application/json,.json" class="hidden"></label><button class="btn secondary" id="csvDiary">CSV diario</button><button class="btn secondary" id="csvMeasures">CSV misure</button><button class="btn secondary" id="csvFoods">CSV alimenti</button><button class="btn secondary" id="csvActivity">CSV attività</button></div></div><div class="card danger-box"><div class="strong">Ripristino iniziale</div><div class="small" style="margin:6px 0 10px">Cancella tutti i dati locali e ricrea i dati di collaudo.</div><button class="btn danger" id="resetApp">Cancella e ripristina Contacal</button></div>`;
 $('#profileForm',el).onsubmit=async e=>{e.preventDefault();state.profile={...state.profile,sex:$('#pSex',el).value,birthDate:$('#pBirth',el).value,heightCm:$('#pHeight',el).value,activityLevel:$('#pActivity',el).value,goal:$('#pGoal',el).value,carbPercent:Number($('#pCarb',el).value||15),manualCalories:$('#pCalories',el).value,manualProteinG:$('#pProtein',el).value,updatedAt:new Date().toISOString()};await DB.put('profile',state.profile);await reload();renderAll();switchView('profile');alert('Profilo salvato.');};
 $('#exportJSON',el).onclick=exportBackup;$('#importJSON',el).onchange=importBackup;$('#csvDiary',el).onclick=()=>exportCSV('contacal-diario.csv',diaryCSV());$('#csvMeasures',el).onclick=()=>exportCSV('contacal-misure.csv',measuresCSV());$('#csvFoods',el).onclick=()=>exportCSV('contacal-alimenti.csv',foodsCSV());$('#csvActivity',el).onclick=()=>exportCSV('contacal-attivita.csv',activityCSV());$('#resetApp',el).onclick=async()=>{if(!confirm('Questa operazione cancella TUTTI i dati locali di Contacal. Continuare?'))return;await DB.reset();location.reload();};
}

function openActivityDialog(){
 const d=$('#activityDialog'),body=$('#activityBody');const weight=currentWeight();
 // Compatibilità con timer creati da versioni precedenti nella stessa sessione.
 Object.assign(state.timer,{mode:state.timer.mode||'stopwatch',countdownTargetMs:state.timer.countdownTargetMs||10*60000,countdownRemainingMs:state.timer.countdownRemainingMs||state.timer.countdownTargetMs||10*60000,completed:!!state.timer.completed,hasStarted:!!state.timer.hasStarted});
 const activityOptions=state.activities.map(a=>`<option value="${a.id}">${escapeHtml(a.name)} — ${escapeHtml(a.variant)} · ${a.met} MET</option>`).join('');
 body.innerHTML=`<div class="field"><label>Attività</label><div class="row"><select id="actSelect">${activityOptions}</select><button class="btn small secondary" id="newActivity" type="button">+ Nuova</button></div></div>
 <div class="row" style="justify-content:center;margin:4px 0 8px"><button class="btn small" id="modeStopwatch" type="button">Cronometro</button><button class="btn small secondary" id="modeCountdown" type="button">Conto alla rovescia</button></div>
 <div id="countdownSetup" class="hidden"><div class="field"><label>Durata del conto alla rovescia</label><div class="row wrap" id="countdownPresets">${[5,10,15,20,30,45,60].map(m=>`<button class="btn small secondary" type="button" data-countdown-min="${m}">${m} min</button>`).join('')}</div></div><div class="field"><label>Minuti personalizzati</label><input id="countdownMinutes" type="number" min="1" step="1" inputmode="decimal" value="${fmt(state.timer.countdownTargetMs/60000,1)}"></div></div>
 <div id="timerStatus" class="muted small" style="text-align:center"></div><div id="timerDisplay" class="timer">00:00:00</div><div class="row" style="justify-content:center"><button class="btn" id="timerStart">Avvia</button><button class="btn secondary" id="timerPause">Pausa</button><button class="btn ghost" id="timerReset">Azzera</button></div>
 <div class="group-title">Oppure inserimento manuale</div><div class="field"><label>Durata (minuti)</label><input id="manualMinutes" type="number" min="1" step="1" inputmode="decimal" placeholder="es. 45"></div><div id="activityEstimate" class="success"></div><div class="dialog-actions"><button class="btn" id="saveActivity">Salva attività</button></div>`;

 const ensureAudio=()=>{try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;if(!state.timer.audioContext)state.timer.audioContext=new AC();if(state.timer.audioContext.state==='suspended')state.timer.audioContext.resume();return state.timer.audioContext;}catch{return null;}};
 const finalBeeps=()=>{const ctx=ensureAudio();if(!ctx)return;const t=ctx.currentTime+0.03;[0,0.22,0.44].forEach((offset,i)=>{const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type='sine';osc.frequency.value=i===2?1046:880;gain.gain.setValueAtTime(0.0001,t+offset);gain.gain.exponentialRampToValueAtTime(0.22,t+offset+0.01);gain.gain.exponentialRampToValueAtTime(0.0001,t+offset+0.16);osc.connect(gain);gain.connect(ctx.destination);osc.start(t+offset);osc.stop(t+offset+0.18);});};
 const stopRunning=()=>{if(!state.timer.running)return;if(state.timer.mode==='stopwatch'){state.timer.elapsedMs+=Date.now()-state.timer.startMs;}else{state.timer.countdownRemainingMs=Math.max(0,state.timer.endMs-Date.now());}state.timer.running=false;state.timer.startMs=null;state.timer.endMs=null;};
 const resetCurrent=()=>{state.timer.running=false;state.timer.startMs=null;state.timer.endMs=null;state.timer.elapsedMs=0;state.timer.completed=false;state.timer.hasStarted=false;if(state.timer.mode==='countdown')state.timer.countdownRemainingMs=state.timer.countdownTargetMs;};
 const setCountdownMinutes=min=>{const n=Number(min);if(!(n>0))return;stopRunning();state.timer.countdownTargetMs=n*60000;state.timer.countdownRemainingMs=state.timer.countdownTargetMs;state.timer.elapsedMs=0;state.timer.completed=false;state.timer.hasStarted=false;$('#countdownMinutes',body).value=String(n);updateTimer();};
 const timerElapsedMs=()=>{if(state.timer.mode==='stopwatch')return state.timer.elapsedMs+(state.timer.running?(Date.now()-state.timer.startMs):0);const remaining=state.timer.running?Math.max(0,state.timer.endMs-Date.now()):state.timer.countdownRemainingMs;return Math.max(0,state.timer.countdownTargetMs-remaining);};
 const updateModeUI=()=>{const countdown=state.timer.mode==='countdown';$('#countdownSetup',body).classList.toggle('hidden',!countdown);$('#modeStopwatch',body).className=`btn small ${countdown?'secondary':''}`.trim();$('#modeCountdown',body).className=`btn small ${countdown?'':'secondary'}`.trim();$('#timerStart',body).textContent=state.timer.running?'In corso':(state.timer.hasStarted?'Riprendi':'Avvia');};
 const updateTimer=()=>{
   let displayMs,estimateMs;
   if(state.timer.mode==='countdown'){
     let remaining=state.timer.running?Math.max(0,state.timer.endMs-Date.now()):state.timer.countdownRemainingMs;
     if(state.timer.running&&remaining<=0){state.timer.running=false;state.timer.countdownRemainingMs=0;state.timer.endMs=null;if(!state.timer.completed){state.timer.completed=true;finalBeeps();}remaining=0;}
     displayMs=remaining;
     estimateMs=state.timer.hasStarted?Math.max(0,state.timer.countdownTargetMs-remaining):state.timer.countdownTargetMs;
     $('#timerStatus',body).textContent=state.timer.completed?'Tempo terminato — puoi salvare la sessione.':`Conto alla rovescia · ${fmt(state.timer.countdownTargetMs/60000,1)} min impostati`;
   }else{
     displayMs=state.timer.elapsedMs+(state.timer.running?(Date.now()-state.timer.startMs):0);estimateMs=displayMs;
     $('#timerStatus',body).textContent='Cronometro';
   }
   $('#timerDisplay',body).textContent=formatDuration(displayMs);updateModeUI();updateActivityEstimate(body,weight,estimateMs/60000);
 };
 if(state.timer.interval)clearInterval(state.timer.interval);state.timer.interval=setInterval(()=>{if(d.open)updateTimer();},250);updateTimer();
 $('#newActivity',body).onclick=async()=>{const name=prompt('Nome attività:');if(!name?.trim())return;const variant=prompt('Variante/intensità:','generale')||'generale';const met=Number(prompt('MET standard:','3.5'));if(!(met>0))return alert('MET non valido.');await DB.put('activities',{id:uid('act'),name:name.trim(),variant:variant.trim(),category:'Personalizzata',met,custom:true});await reload();openActivityDialog();};
 d.onclose=()=>{if(state.timer.interval){clearInterval(state.timer.interval);state.timer.interval=null;}};
 $('#modeStopwatch',body).onclick=()=>{stopRunning();state.timer.mode='stopwatch';resetCurrent();updateTimer();};
 $('#modeCountdown',body).onclick=()=>{stopRunning();state.timer.mode='countdown';resetCurrent();updateTimer();};
 $$('#countdownPresets [data-countdown-min]',body).forEach(b=>b.onclick=()=>setCountdownMinutes(b.dataset.countdownMin));
 $('#countdownMinutes',body).onchange=e=>setCountdownMinutes(e.target.value);
 $('#timerStart',body).onclick=()=>{if(state.timer.running)return;ensureAudio();state.timer.hasStarted=true;state.timer.completed=false;if(state.timer.mode==='countdown'){if(!(state.timer.countdownRemainingMs>0))state.timer.countdownRemainingMs=state.timer.countdownTargetMs;state.timer.endMs=Date.now()+state.timer.countdownRemainingMs;}else state.timer.startMs=Date.now();state.timer.running=true;updateTimer();};
 $('#timerPause',body).onclick=()=>{stopRunning();updateTimer();};
 $('#timerReset',body).onclick=()=>{resetCurrent();updateTimer();};
 $('#actSelect',body).onchange=()=>updateTimer();
 $('#manualMinutes',body).oninput=()=>{const manual=Number($('#manualMinutes',body).value||0);updateActivityEstimate(body,weight,manual>0?manual:timerElapsedMs()/60000);};
 $('#saveActivity',body).onclick=async()=>{stopRunning();const manualRaw=$('#manualMinutes',body).value.trim(),manual=manualRaw===''?0:Number(manualRaw),timerMin=state.timer.hasStarted?timerElapsedMs()/60000:0,minutes=manual>0?manual:timerMin;if(!(minutes>0))return alert('Avvia il timer/conto alla rovescia oppure inserisci la durata.');const a=activityById($('#actSelect',body).value);if(!a)return alert('Seleziona un’attività valida.');const calories=profileComplete()?C.activityCalories(state.profile,weight,a.met,minutes):{resting:null,total:null,active:null};await DB.put('activitySessions',{id:uid('as'),date:state.selectedDate,startTime:new Date().toTimeString().slice(0,5),activityId:a.id,activityName:`${a.name} — ${a.variant}`,minutes,met:a.met,weightKg:weight,restingKcal:calories.resting,totalKcal:calories.total,activeKcal:calories.active,correctedMet:calories.correctedMet,createdAt:new Date().toISOString()});resetCurrent();d.close();await reload();renderToday();renderHome();renderCharts();};
 if(!d.open)d.showModal();
}
function updateActivityEstimate(body,weight,minutes){const a=activityById($('#actSelect',body)?.value);if(!a)return;const box=$('#activityEstimate',body);if(!profileComplete()){box.textContent='Completa profilo e peso per calcolare le calorie stimate.';return;}const c=C.activityCalories(state.profile,weight,a.met,minutes);box.innerHTML=`${fmt(minutes,1)} min · <strong>${fmt(c.active,0)} kcal attive stimate</strong><br><span class="tiny">Totali durante attività ${fmt(c.total,0)} kcal; riposo nello stesso intervallo ${fmt(c.resting,0)} kcal; MET corretto ${fmt(c.correctedMet,2)}.</span>`;}
function formatDuration(ms){const s=Math.floor(ms/1000),h=Math.floor(s/3600),m=Math.floor((s%3600)/60),ss=s%60;return [h,m,ss].map(x=>String(x).padStart(2,'0')).join(':');}


function normalizeFoodName(name){return String(name||'').trim().toLocaleLowerCase('it-IT').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();}
function slugFoodId(name){const base=normalizeFoodName(name).replace(/\s+/g,'_').slice(0,55)||'alimento';return `food_${base}`;}
function cleanImportedFood(raw,existingNames){
  if(!raw||typeof raw!=='object')throw new Error('Record alimento non valido.');
  const name=String(raw.name??raw.nome??'').trim();if(!name)throw new Error('Ogni alimento deve avere un nome.');
  const same=existingNames.get(normalizeFoodName(name));
  const id=String(same?.id||raw.id||slugFoodId(name)).trim();
  const giRaw=raw.gi??raw.indice_glicemico;const gi=(giRaw===''||giRaw==null)?null:Number(giRaw);
  const nutrients={};for(const [k,v] of Object.entries(raw.nutrients||{})){if(v===''||v==null)continue;const n=Number(String(v).replace(',','.'));if(Number.isFinite(n))nutrients[k]=n;}
  const portions=Array.isArray(raw.portions)?raw.portions.map(p=>({label:String(p.label||'').trim(),grams:Number(p.grams)})).filter(p=>p.label&&p.grams>0):[];
  const flags={highSaltSmallPortion:false,sugaryFruit:false,processedOmega6Oil:false,sweetenerPolyol:false,preferredSweetener:false,ultraProcessed:false,...(raw.flags||{})};
  return {id,name,category:String(raw.category??raw.categoria??'').trim(),gi:Number.isFinite(gi)?gi:null,flags,portions,nutrients,updatedAt:new Date().toISOString()};
}
function parseDelimited(text,delimiter=';'){
  const rows=[];let row=[],cell='',quote=false;for(let i=0;i<text.length;i++){const ch=text[i];if(quote){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(ch==='"')quote=false;else cell+=ch;}else if(ch==='"')quote=true;else if(ch===delimiter){row.push(cell);cell='';}else if(ch==='\n'){row.push(cell);rows.push(row);row=[];cell='';}else if(ch!=='\r')cell+=ch;}row.push(cell);if(row.some(x=>x!==''))rows.push(row);return rows;
}
function csvToFoodRecords(text){
  const rows=parseDelimited(text.replace(/^\ufeff/,''),';');if(rows.length<2)throw new Error('CSV vuoto o senza righe dati.');const headers=rows[0].map(h=>h.trim());
  const known=new Set(state.nutrients.map(n=>n.id));return rows.slice(1).filter(r=>r.some(x=>String(x).trim())).map(r=>{const obj={nutrients:{},flags:{},portions:[]};headers.forEach((h,i)=>{const v=String(r[i]??'').trim();if(!v)return;if(h==='id')obj.id=v;else if(h==='nome'||h==='name')obj.name=v;else if(h==='categoria'||h==='category')obj.category=v;else if(h==='indice_glicemico'||h==='gi')obj.gi=v;else if(h==='porzioni'||h==='portions'){obj.portions=v.split('||').map(x=>x.trim()).filter(Boolean).map(x=>{const parts=x.split('|').map(y=>y.trim());return {label:parts[0],grams:Number(String(parts[1]||'').replace(',','.'))};}).filter(p=>p.label&&p.grams>0);}else if(h==='flags'){v.split(',').map(x=>x.trim()).filter(Boolean).forEach(k=>obj.flags[k]=true);}else if(known.has(h)){const n=Number(v.replace(',','.'));if(Number.isFinite(n))obj.nutrients[h]=n;}});return obj;});
}
async function importFoodsFile(e){
  const file=e.target.files?.[0];if(!file)return;try{const text=await file.text();let rawFoods=[],defs=[];if(file.name.toLowerCase().endsWith('.csv'))rawFoods=csvToFoodRecords(text);else{const data=JSON.parse(text);rawFoods=Array.isArray(data)?data:(data.foods||[]);defs=Array.isArray(data.nutrientDefinitions)?data.nutrientDefinitions:[];}if(!Array.isArray(rawFoods)||!rawFoods.length)throw new Error('Nessun alimento trovato nel file.');
    const byName=new Map(state.foods.map(f=>[normalizeFoodName(f.name),f]));const cleaned=rawFoods.map(f=>cleanImportedFood(f,byName));const ids=new Set();for(const f of cleaned){if(ids.has(f.id))throw new Error(`ID duplicato nel file: ${f.id}`);ids.add(f.id);}const existingIds=new Set(state.foods.map(f=>f.id));let updated=0,added=0;cleaned.forEach(f=>existingIds.has(f.id)?updated++:added++);
    const validDefs=defs.filter(n=>n&&n.id&&n.name&&n.unit);const msg=`Importare ${cleaned.length} alimenti?\nNuovi: ${added}\nAggiornati per ID: ${updated}\nDefinizioni nutrienti: ${validDefs.length}\n\nDiario, profilo, misure, integratori e attività non verranno modificati.`;if(!confirm(msg))return;
    if(validDefs.length)await DB.bulkPut('nutrientDefinitions',validDefs);await DB.bulkPut('foods',cleaned);await reload();renderFoods();renderToday();alert(`Importazione completata: ${cleaned.length} alimenti.`);
  }catch(err){alert('Importazione alimenti non riuscita: '+err.message);}finally{e.target.value='';}
}
function exportFoodCatalogJSON(){download('contacal-catalogo-alimenti.json',JSON.stringify({format:'contacal-foods-v1',exportedAt:new Date().toISOString(),nutrientDefinitions:state.nutrients,foods:state.foods},null,2),'application/json');}
function foodCatalogCSVRows(includeExample=false){
 const headers=['id','nome','categoria','indice_glicemico','porzioni','flags',...state.nutrients.map(n=>n.id)];const rows=[headers];if(includeExample)rows.push(['food_esempio','Alimento esempio','Categoria','','1 porzione|100 || 1 cucchiaio|15','',...state.nutrients.map(n=>n.id==='energy_kcal'?'100':n.id==='protein_g'?'10':'')]);else state.foods.forEach(f=>rows.push([f.id,f.name,f.category||'',f.gi??'',(f.portions||[]).map(p=>`${p.label}|${p.grams}`).join(' || '),Object.entries(f.flags||{}).filter(([,v])=>v).map(([k])=>k).join(','),...state.nutrients.map(n=>f.nutrients?.[n.id]??'')]));return rows;
}
function downloadFoodCSVTemplate(){exportCSV('contacal-modello-alimenti.csv',foodCatalogCSVRows(true));}

async function exportBackup(){const stores={};for(const s of DB.stores)stores[s]=await DB.getAll(s);download('contacal-backup.json',JSON.stringify({app:'Contacal',formatVersion:1,exportedAt:new Date().toISOString(),stores},null,2),'application/json');}
async function importBackup(e){const file=e.target.files?.[0];if(!file)return;try{const data=JSON.parse(await file.text());if(data.app!=='Contacal'||!data.stores)throw new Error('Backup non riconosciuto');if(!confirm('Importare il backup sostituendo i dati locali correnti?'))return;for(const s of DB.stores){await DB.clear(s);if(Array.isArray(data.stores[s])&&data.stores[s].length)await DB.bulkPut(s,data.stores[s]);}await reload();renderAll();alert('Backup importato.');}catch(err){alert('Importazione non riuscita: '+err.message);}finally{e.target.value='';}}
function csvEscape(v){const s=String(v??'');return /[;"\n]/.test(s)?`"${s.replaceAll('"','""')}"`:s;}
function makeCSV(rows){return '\ufeff'+rows.map(r=>r.map(csvEscape).join(';')).join('\n');}
function exportCSV(name,rows){download(name,makeCSV(rows),'text/csv;charset=utf-8');}
function diaryCSV(){const rows=[['data','pasto','alimento','grammi','kcal']];[...state.diary].sort((a,b)=>a.date.localeCompare(b.date)).forEach(e=>{const f=foodById(e.foodId);rows.push([e.date,MEALS.find(x=>x[0]===e.meal)?.[1]||e.meal,f?.name||e.foodId,e.grams,f?Number(f.nutrients?.energy_kcal||0)*e.grams/100:'']);});return rows;}
function measuresCSV(){return [['data','peso_kg','vita_cm','bmi','rapporto_vita_altezza'],...state.measurements.map(m=>[m.date,m.weightKg,m.waistCm,m.bmi,m.waistHeightRatio])];}
function foodsCSV(){const headers=['id','nome','categoria','indice_glicemico','colore',...state.nutrients.map(n=>`${n.name} [${n.unit}]`)];return [headers,...state.foods.map(f=>[f.id,f.name,f.category,f.gi,C.foodColor(f),...state.nutrients.map(n=>f.nutrients?.[n.id]??'')])];}
function activityCSV(){return [['data','ora','attivita','minuti','MET','peso_kg','kcal_totali_stimate','kcal_attive_stimate'],...state.sessions.map(s=>[s.date,s.startTime,s.activityName||activityById(s.activityId)?.name,s.minutes,s.met,s.weightKg,s.totalKcal,s.activeKcal])];}
function download(name,text,type){const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}

function escapeHtml(s){return String(s??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}
function attr(s){return escapeHtml(s).replace(/`/g,'&#96;');}

window.addEventListener('resize',()=>{if(state.view==='charts')renderCharts();});
init().catch(err=>{console.error(err);document.body.innerHTML=`<div class="app"><div class="danger-box"><strong>Contacal non è riuscita ad avviarsi.</strong><br>${escapeHtml(err.message)}</div></div>`;});
})();
