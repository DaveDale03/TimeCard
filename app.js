// ===== Utilities =====
const $ = sel => document.querySelector(sel);
const fmtDate = iso => new Date(iso).toLocaleDateString();
const fmtDT = iso => new Date(iso).toLocaleString([], {hour:'2-digit', minute:'2-digit', month:'short', day:'numeric'});
const ceilTenth = h => (h<=0 ? 0 : Math.ceil(h*10)/10);
const toNumber = v => isNaN(parseFloat(v)) ? 0 : parseFloat(v);

function calcHours(startIso, endIso, breakMin){
  if(!startIso || !endIso) return {raw:0, rounded:0};
  const ms = new Date(endIso) - new Date(startIso);
  const raw = (ms/3600000) - (toNumber(breakMin)/60);
  const rounded = ceilTenth(raw);
  return {raw: Math.max(0, raw), rounded: Math.max(0, rounded)};
}

// ===== Storage =====
const KEY = 'timecard_entries_v1';
const JOBS_KEY = 'timecard_jobs_v1';

function loadEntries(){ try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }
function saveEntries(list){ localStorage.setItem(KEY, JSON.stringify(list)); }
function loadJobs(){ try { return JSON.parse(localStorage.getItem(JOBS_KEY)) || []; } catch { return []; } }
function saveJobs(list){ localStorage.setItem(JOBS_KEY, JSON.stringify(list)); }

let entries = loadEntries();
let jobs = loadJobs();

// Populate datalist for job suggestions
function refreshJobList(){
  const dl = $('#joblist'); dl.innerHTML = '';
  jobs.slice(0,200).forEach(j => {
    const o = document.createElement('option'); o.value = j; dl.appendChild(o);
  });
}
refreshJobList();

// ===== Add Entry UI =====
function nowLocalISO(){
  const d = new Date();
  const tzoffset = d.getTimezoneOffset() * 60000;
  return new Date(Date.now() - tzoffset).toISOString().slice(0,16); // yyyy-MM-ddTHH:mm
}

$('#date').value = new Date().toISOString().slice(0,10);
$('#start').value = nowLocalISO();
$('#end').value = nowLocalISO();

$('#btnStart').onclick = ()=> { $('#start').value = nowLocalISO(); };
$('#btnStop').onclick = ()=> { $('#end').value = nowLocalISO(); };

$('#btnAdd').onclick = ()=>{
  const date = $('#date').value;
  const job = $('#job').value.trim();
  const dept = $('#dept').value.trim();
  const start = $('#start').value;
  const end = $('#end').value;
  const breakMin = $('#breakMin').value;
  const rate = $('#rate').value;
  const desc = $('#desc').value.trim();

  if(!date || !job || !start || !end){
    alert('Please enter Date, Job #, Start and End.'); return;
  }

  // Add job to suggestions
  if(job && !jobs.includes(job)){ jobs.unshift(job); jobs = jobs.slice(0,500); saveJobs(jobs); refreshJobList(); }

  const {raw, rounded} = calcHours(start, end, breakMin);
  const cost = rounded * toNumber(rate || 0);

  entries.unshift({date, job, dept, start, end, breakMin: toNumber(breakMin||0), raw, rounded, rate: toNumber(rate||0), cost, desc});
  saveEntries(entries);
  renderTable();
  renderSummary();
  // Keep the form mostly as-is but update Start to End time for quick consecutive entries
  $('#start').value = $('#end').value;
  $('#breakMin').value = 0;
  $('#desc').value = '';
};

// ===== Render Table =====
function renderTable(){
  const tbody = $('#entriesTable tbody');
  tbody.innerHTML = '';
  const filter = $('#filterJob').value.trim().toLowerCase();
  const wk = $('#weekStart').value; // yyyy-mm-dd

  const startOfWeek = wk ? new Date(wk+'T00:00') : null;
  const endOfWeek = startOfWeek ? new Date(new Date(startOfWeek).getTime() + 7*86400000) : null;

  const filtered = entries.filter(e=>{
    if(filter && !e.job.toLowerCase().includes(filter)) return false;
    if(startOfWeek){
      const d = new Date(e.date+'T00:00');
      if(d < startOfWeek || d >= endOfWeek) return false;
    }
    return true;
  });

  filtered.forEach((e, idx)=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${e.date}</td>
      <td>${e.job}</td>
      <td>${e.dept||''}</td>
      <td>${fmtDT(e.start)}</td>
      <td>${fmtDT(e.end)}</td>
      <td>${e.breakMin||0}</td>
      <td>${e.raw.toFixed(2)}</td>
      <td><b>${e.rounded.toFixed(1)}</b></td>
      <td>${e.rate?('$'+e.rate.toFixed(2)):""}</td>
      <td>${e.cost?('$'+e.cost.toFixed(2)):""}</td>
      <td>${(e.desc||'').replace(/</g,'&lt;')}</td>
      <td><button data-i="${idx}" class="del">✕</button></td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll('button.del').forEach(btn=>{
    btn.onclick = ()=>{
      const i = +btn.dataset.i;
      // remove from main entries (careful with filtering index offset)
      const real = entries.findIndex((e, j)=> e===filtered[i]);
      if(real>=0){ entries.splice(real,1); saveEntries(entries); renderTable(); renderSummary(); }
    };
  });
}

$('#filterJob').oninput = renderTable;
$('#weekStart').onchange = renderTable;

// ===== Summary =====
function renderSummary(){
  const wk = $('#weekStart').value;
  const startOfWeek = wk ? new Date(wk+'T00:00') : null;
  const endOfWeek = startOfWeek ? new Date(new Date(startOfWeek).getTime() + 7*86400000) : null;
  const sumDiv = $('#summary');
  const inRange = e => {
    if(!startOfWeek) return true;
    const d = new Date(e.date+'T00:00');
    return d >= startOfWeek && d < endOfWeek;
  };
  const list = entries.filter(inRange);

  const totalRounded = list.reduce((a,e)=>a+e.rounded,0);
  const totalCost = list.reduce((a,e)=>a+ (e.cost||0),0);

  // Daily totals
  const byDay = {};
  list.forEach(e=>{
    byDay[e.date] = (byDay[e.date]||0) + e.rounded;
  });

  // Job totals
  const byJob = {};
  list.forEach(e=>{
    byJob[e.job] = byJob[e.job]||{hours:0,cost:0};
    byJob[e.job].hours += e.rounded;
    byJob[e.job].cost += (e.cost||0);
  });

  const dayHtml = Object.entries(byDay).sort().map(([d,h])=>`<div class="box"><b>${d}</b><div>${h.toFixed(1)} h</div></div>`).join('');
  const jobHtml = Object.entries(byJob).sort((a,b)=>a[0].localeCompare(b[0])).map(([j,v])=>`<div class="box"><b>${j}</b><div>${v.hours.toFixed(1)} h</div><div>${v.cost?('$'+v.cost.toFixed(2)):""}</div></div>`).join('');

  sumDiv.innerHTML = `
    <div class="box"><b>Week Hours</b><div>${totalRounded.toFixed(1)} h</div></div>
    <div class="box"><b>Week Cost</b><div>${totalCost?('$'+totalCost.toFixed(2)):"$0.00"}</div></div>
    <div class="box"><b>Entries</b><div>${list.length}</div></div>
    <div class="full" style="grid-column:1/-1;border:none;padding:0;margin-top:6px">
      <h3>Daily Totals</h3>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px">${dayHtml||'<i>No entries yet</i>'}</div>
      <h3 style="margin-top:10px">Job Totals</h3>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px">${jobHtml||'<i>No entries yet</i>'}</div>
    </div>
  `;
}

// ===== Export CSV =====
function toCSV(rows){
  const esc = v => ('"'+String(v).replace(/"/g,'""')+'"');
  const headers = ["Date","Job","Dept","Start","End","Break(min)","Raw(h)","Rounded(h)","Rate","Cost","Notes"];
  const lines = [headers.join(",")];
  rows.forEach(e=>{
    lines.push([e.date,e.job,e.dept||'',new Date(e.start).toISOString(),new Date(e.end).toISOString(),e.breakMin||0,
      e.raw.toFixed(2),e.rounded.toFixed(1), e.rate||'', e.cost?e.cost.toFixed(2):'', e.desc||''].map(esc).join(","));
  });
  return lines.join("\n");
}

$('#btnExport').onclick = ()=>{
  const csv = toCSV(entries);
  const blob = new Blob([csv], {type:'text/csv'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'timecard_entries.csv'; a.click();
  URL.revokeObjectURL(url);
};

$('#btnClear').onclick = ()=>{
  if(confirm('Delete ALL entries from this device?')){
    entries = []; saveEntries(entries); renderTable(); renderSummary();
  }
};

// Initial render
renderTable();
renderSummary();

// ===== PWA register SW =====
if('serviceWorker' in navigator){
  window.addEventListener('load', ()=>{
    navigator.serviceWorker.register('./service-worker.js');
  });
}