import { WebR } from 'https://webr.r-wasm.org/latest/webr.mjs';

const $ = s => document.querySelector(s);
const OUTCOMES = ['SAH', 'CTabnorm', 'norm'];

// Display labels and units. Variable names are unchanged; only what the user sees.
const META = {
  age:['Age','years'], gender:['Sex'],
  duration_symptoms:['Duration of symptoms'], onset_symptoms:['Onset'],
  location_of_headache:['Location'], severity:['Severity'],
  worst_headache_ever:['Worst headache ever'], head_trauma_within_last_week:['Head trauma in the last week'],
  relationship_to_exertion:['Related to exertion'], relationship_to_sexual_activity:['Related to sexual activity'],
  reported_neck_pain_or_stiffness:['Neck pain or stiffness'], nausea_or_vomiting:['Nausea or vomiting'],
  syncope_loss_of_consciousness:['Syncope / loss of consciousness'], photophobia_pt_reported:['Photophobia'],
  new_limb_weakness_transient_or_c:['New limb weakness'], new_limb_paraesthesia_transient_:['New limb paraesthesia'],
  new_speech_difficulty:['New speech difficulty'], new_reported_visual_disturbance:['New visual disturbance'],
  subjective_fever_or_rigors:['Fever or rigors'], rash_patient_reported:['Rash (reported)'],
  r_known_current_pregnancy:['Currently pregnant'], r_post_partum:['Post partum'],
  r_path_immun:['Immunosuppression'], r_any_neoplasm:['Any neoplasm'], rm_PastBenignHA:['Past benign headache'],
  r_prev_stroke_tia:['Previous stroke or TIA'], r_prev_sah:['Previous SAH'],
  r_known_ic_aneurysm_w_o_sah:['Known aneurysm without SAH'], r_known_ic_vasc_abnorm:['Known intracranial vascular abnormality'],
  r_known_ic_hypertension:['Known intracranial hypertension'], r_serious_intracranial_injury:['Serious intracranial injury'],
  r_vent_perit_shunt:['Ventriculoperitoneal shunt'],
  pulse_rate:['Pulse','bpm'], systolic_bp:['Systolic BP','mmHg'], temperature:['Temperature','°C'],
  confusion:['Confusion'], gcs_overall:['GCS','3–15'], rash_clinical_exam:['Rash (on exam)'],
  meningism:['Meningism'], limited_neck_flexion:['Limited neck flexion'],
  r_focal_sign_speech:['Focal sign: speech'], r_focal_sign_limb:['Focal sign: limb'],
  r_focal_sign_cerebellar:['Focal sign: cerebellar'], r_focal_sign_other:['Focal sign: other'],
  new_vision_defect:['New vision defect'], r_papilloedema_2:['Papilloedema'],
  white_cell_count:['White cell count','×10⁹/L'], r_CRP:['CRP','mg/L']
};
// Display text for factor levels (values sent to the model are unchanged)
const LEVEL_TEXT = {
  '0':'No','1':'Yes','<24h':'< 24 h','1-3d':'1–3 days','>3d':'> 3 days',
  '<1hr-not instant':'< 1 h, not instant','No papilloedema':'Absent','Papilloedema':'Present'
};
const LEVEL_ORDER = { duration_symptoms:['<24h','1-3d','>3d'] };

const SECTIONS = [
  ['Patient and headache', ['age','gender','onset_symptoms','duration_symptoms','severity','location_of_headache','worst_headache_ever','head_trauma_within_last_week','relationship_to_exertion','relationship_to_sexual_activity']],
  ['Associated symptoms', ['reported_neck_pain_or_stiffness','nausea_or_vomiting','syncope_loss_of_consciousness','photophobia_pt_reported','new_limb_weakness_transient_or_c','new_limb_paraesthesia_transient_','new_speech_difficulty','new_reported_visual_disturbance','subjective_fever_or_rigors','rash_patient_reported']],
  ['Medical history', ['rm_PastBenignHA','r_prev_sah','r_prev_stroke_tia','r_known_ic_aneurysm_w_o_sah','r_known_ic_vasc_abnorm','r_known_ic_hypertension','r_serious_intracranial_injury','r_vent_perit_shunt','r_path_immun','r_any_neoplasm','r_known_current_pregnancy','r_post_partum']],
  ['Examination', ['pulse_rate','systolic_bp','temperature','gcs_overall','confusion','meningism','limited_neck_flexion','r_focal_sign_speech','r_focal_sign_limb','r_focal_sign_cerebellar','r_focal_sign_other','new_vision_defect','r_papilloedema_2','rash_clinical_exam']],
  ['Blood tests', ['white_cell_count','r_CRP']]
];

let schema = [], byName = {}, metrics = null, webr = null, ready = false, probs = null, outcome = 'SAH';
const values = {};              // name -> string value ('' = missing)
const label = n => (META[n] || [n.replaceAll('_', ' ')])[0];

/* ---------- status ---------- */
function setStatus(text, kind = '') {
  const el = $('#status');
  el.className = 'pill ' + kind;
  el.querySelector('span').textContent = text;
}

/* ---------- fields ---------- */
function numField(f) {
  const wrap = document.createElement('label');
  wrap.className = 'f';
  wrap.title = f.name;
  const unit = (META[f.name] || [])[1] || '';
  wrap.innerHTML = `<span class="lbl"></span><span class="num"><input type="number" inputmode="decimal" step="any" placeholder="Unknown"><span class="u"></span></span>`;
  wrap.querySelector('.lbl').textContent = label(f.name);
  wrap.querySelector('.u').textContent = unit;
  const input = wrap.querySelector('input');
  input.id = f.name; input.name = f.name;
  input.addEventListener('input', () => {
    const v = input.value.trim();
    const ok = v === '' || Number.isFinite(Number(v));
    input.classList.toggle('bad', !ok);
    values[f.name] = ok ? v : '';
    changed();
  });
  return wrap;
}

function segField(f) {
  const wrap = document.createElement('div');
  wrap.className = 'f';
  wrap.title = f.name;
  const lbl = document.createElement('span');
  lbl.className = 'lbl'; lbl.id = 'l-' + f.name; lbl.textContent = label(f.name);
  const seg = document.createElement('div');
  seg.className = 'seg'; seg.id = f.name; seg.setAttribute('role', 'group');
  seg.setAttribute('aria-labelledby', lbl.id);
  const levels = LEVEL_ORDER[f.name] || f.levels;
  for (const lv of levels) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.v = lv; b.textContent = LEVEL_TEXT[lv] ?? lv;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => setSeg(f.name, values[f.name] === lv ? '' : lv, true));
    seg.append(b);
  }
  wrap.append(lbl, seg);
  return wrap;
}

function setSeg(name, v, user) {
  values[name] = v;
  for (const b of document.getElementById(name).children) b.setAttribute('aria-pressed', String(b.dataset.v === v));
  if (user) changed();
}

function setValue(name, v) {
  v = v == null ? '' : String(v);
  if (byName[name].type === 'numeric') {
    const i = document.getElementById(name); i.value = v; i.classList.remove('bad'); values[name] = v;
  } else setSeg(name, v, false);
}

function render() {
  const host = $('#fields');
  const used = new Set(SECTIONS.flatMap(s => s[1]));
  const extra = schema.map(f => f.name).filter(n => !used.has(n));   // safety: never drop a predictor
  const sections = extra.length ? [...SECTIONS, ['Other', extra]] : SECTIONS;
  for (const [title, names] of sections) {
    const d = document.createElement('details');
    d.className = 'sec'; d.open = true; d.dataset.names = names.join(',');
    d.innerHTML = `<summary><h2></h2><span class="n"></span></summary><div class="grid"></div>`;
    d.querySelector('h2').textContent = title;
    const grid = d.querySelector('.grid');
    for (const n of names) {
      const f = byName[n];
      if (!f) continue;
      values[n] = '';
      grid.append(f.type === 'numeric' ? numField(f) : segField(f));
    }
    host.append(d);
  }
  updateCounts();
}

function updateCounts() {
  let total = 0;
  for (const d of document.querySelectorAll('.sec')) {
    const names = d.dataset.names.split(',').filter(n => byName[n]);
    const k = names.filter(n => values[n] !== '').length;
    total += k;
    const el = d.querySelector('.n');
    el.textContent = `${k} / ${names.length}`;
    el.classList.toggle('some', k > 0);
  }
  $('#filled').textContent = `${total} of ${schema.length} entered`;
}

/* ---------- prediction ---------- */
const q = x => JSON.stringify(x);
let timer = null, running = false, pending = false;

function changed(fromExample = false) {
  $('#example-note').hidden = !fromExample;
  updateCounts();
  $('#probs').classList.add('stale');
  clearTimeout(timer);
  timer = setTimeout(calculate, 250);
}

async function calculate() {
  if (!ready) return;
  if (running) { pending = true; return; }
  running = true;
  setStatus('Updating…');
  try {
    const assign = schema.map(f => {
      const v = values[f.name];
      if (v === '' || v == null)
        return `row[[${q(f.name)}]] <- ${f.type === 'factor' ? `factor(NA,levels=levels(model$schema[[${q(f.name)}]]))` : 'NA_real_'}`;
      if (f.type === 'factor') return `row[[${q(f.name)}]] <- factor(${q(v)},levels=levels(model$schema[[${q(f.name)}]]))`;
      return `row[[${q(f.name)}]] <- ${Number(v)}`;
    }).join(';');
    const out = await webr.evalRString(`row<-as.data.frame(lapply(model$schema,function(x) if(is.factor(x)) factor(NA,levels=levels(x)) else NA_real_)); ${assign}; paste(sprintf("%.10f",predict_rows(row)[1,]),collapse=",")`);
    const p = out.split(',').map(Number);
    if (p.length !== 3 || p.some(x => !Number.isFinite(x))) throw Error('model returned invalid probabilities');
    probs = p;
    showProbs();
    updateClassification();
    setStatus('Ready', 'ready');
  } catch (e) {
    console.error(e);
    setStatus('Could not calculate', 'err');
  } finally {
    running = false;
    if (pending) { pending = false; calculate(); }
  }
}

function buildProbs() {
  $('#probs').innerHTML = OUTCOMES.map(o =>
    `<div class="prob" data-o="${o}"><div class="prob-row"><span class="prob-name">${o}</span><span class="prob-val">–</span></div><div class="bar"><b></b></div></div>`
  ).join('');
}

function showProbs() {
  const box = $('#probs');
  box.classList.remove('stale');
  const top = probs.indexOf(Math.max(...probs));
  OUTCOMES.forEach((o, i) => {
    const row = box.querySelector(`[data-o="${o}"]`);
    row.classList.toggle('top', i === top);
    row.querySelector('.prob-val').textContent = (100 * probs[i]).toFixed(1) + '%';
    row.querySelector('.bar b').style.width = (100 * probs[i]).toFixed(2) + '%';
  });
  $('#mini').innerHTML = OUTCOMES.map((o, i) => `<span${i === top ? ' class="top"' : ''}>${o} <b>${(100 * probs[i]).toFixed(1)}%</b></span>`).join('');
}

/* ---------- classification (logic unchanged from the original) ---------- */
function buildOutcomeSeg() {
  const seg = $('#outcome');
  seg.innerHTML = OUTCOMES.map(o => `<button type="button" role="radio" data-v="${o}" aria-checked="${o === outcome}">${o}</button>`).join('');
  seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    outcome = b.dataset.v;
    for (const x of seg.children) x.setAttribute('aria-checked', String(x === b));
    updateClassification();
  });
}

function updateClassification() {
  if (!metrics) return;
  const idx = Number($('#threshold').value);
  const c = metrics.outcomes.find(o => o.name === outcome);
  const sens = 100 * c.sensitivity[idx] / c.positive, spec = 100 * c.specificity[idx] / c.negative, thr = idx / 1000;
  $('#threshold-value').textContent = (100 * thr).toFixed(1) + '%';
  $('#sensitivity').value = sens; $('#specificity').value = spec;
  $('#sensitivity-value').textContent = sens.toFixed(1) + '%';
  $('#specificity-value').textContent = spec.toFixed(1) + '%';
  $('#counts').textContent = `${c.sensitivity[idx]}/${c.positive} cases detected · ${c.specificity[idx]}/${c.negative} non-cases correctly excluded`;
  const v = $('#verdict');
  if (!probs) { v.textContent = '—'; v.className = 'verdict neg'; return; }
  const pos = probs[OUTCOMES.indexOf(outcome)] >= thr;
  v.textContent = pos ? `Positive for ${outcome}` : `Negative for ${outcome}`;
  // Red = result points to pathology (positive SAH/CTabnorm, or negative for norm); teal otherwise
  const alarm = outcome === 'norm' ? !pos : pos;
  v.className = 'verdict' + (alarm ? '' : ' neg');
}

$('#threshold').addEventListener('input', updateClassification);
$('#sensitivity').addEventListener('input', e => {
  const c = metrics.outcomes.find(o => o.name === outcome), target = Number(e.target.value) / 100;
  let i = 0; for (let j = 0; j < c.sensitivity.length; j++) if (c.sensitivity[j] / c.positive + 1e-12 >= target) i = j;
  $('#threshold').value = i; updateClassification();
});
$('#specificity').addEventListener('input', e => {
  const c = metrics.outcomes.find(o => o.name === outcome), target = Number(e.target.value) / 100;
  const i = c.specificity.findIndex(v => v / c.negative + 1e-12 >= target);
  $('#threshold').value = i < 0 ? 1000 : i; updateClassification();
});

/* ---------- actions ---------- */
$('#clear').addEventListener('click', () => { schema.forEach(f => setValue(f.name, '')); changed(); });

$('#random').addEventListener('click', () => {
  const n = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
  const nums = { age:() => n(18,90), pulse_rate:() => n(55,110), systolic_bp:() => n(95,180), temperature:() => ((360 + n(0,25)) / 10).toFixed(1),
    gcs_overall:() => n(13,15), white_cell_count:() => ((40 + n(0,140)) / 10).toFixed(1), r_CRP:() => n(0,100) };
  schema.forEach(f => {
    let v;
    if (f.type === 'numeric') v = nums[f.name] ? nums[f.name]() : '';
    else if (f.levels.join(',') === '0,1') v = Math.random() < .15 ? '1' : '0';
    else v = f.levels[n(0, f.levels.length - 1)];
    setValue(f.name, v);
  });
  changed(true);
});

/* ---------- help pop-ups ---------- */
const dlg = $('#dialog');
document.addEventListener('click', e => {
  const b = e.target.closest('[data-help]'); if (!b) return;
  e.preventDefault();
  const tpl = document.getElementById('help-' + b.dataset.help).content.cloneNode(true);
  const h = tpl.querySelector('h2'); $('#dlg-title').textContent = h.textContent; h.remove();
  $('#dlg-body').replaceChildren(tpl);
  dlg.showModal();
});
$('#dlg-close').addEventListener('click', () => dlg.close());
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
$('#form').addEventListener('submit', e => e.preventDefault());

/* ---------- init ---------- */
async function init() {
  buildProbs(); buildOutcomeSeg();
  try {
    const sr = await fetch('schema.json'); if (!sr.ok) throw Error('schema');
    schema = await sr.json(); byName = Object.fromEntries(schema.map(f => [f.name, f]));
    render();
    const mr = await fetch('metrics.json'); if (!mr.ok) throw Error('metrics');
    metrics = await mr.json(); updateClassification();
    setStatus('Loading R engine…');
    webr = new WebR(); await webr.init();
    for (const f of ['model.rds', 'predict.R']) {
      const r = await fetch(f); if (!r.ok) throw Error(f);
      await webr.FS.writeFile('/' + f, new Uint8Array(await r.arrayBuffer()));
    }
    await webr.evalRVoid("source('/predict.R')");
    ready = true;
    setStatus('Ready', 'ready');
    calculate();
  } catch (e) {
    console.error(e);
    setStatus('Engine failed to load', 'err');
  }
}
init();
