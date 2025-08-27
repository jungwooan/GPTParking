/* =========================================================
 * 주차 관리 시스템 SPA
 * - 데이터: localStorage
 * - 페이지: /users, /statistics, /calendar (History API)
 * - 차트: Chart.js
 * - 내보내기: CSV, XLSX (SheetJS)
 * - 알림: Bootstrap Toast
 * - 다크모드: Bootstrap data-bs-theme
 * ========================================================= */

////////////////////////////////////////////////////////////
// 유틸
////////////////////////////////////////////////////////////
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const fmtDate = (d) => new Date(d).toISOString().slice(0,10);
const fmtDT = (d) => {
  const x = new Date(d);
  const z = (n)=>String(n).padStart(2,'0');
  return `${x.getFullYear()}-${z(x.getMonth()+1)}-${z(x.getDate())} ${z(x.getHours())}:${z(x.getMinutes())}`;
};
const monthKey = (d)=> {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}`;
};
const todayKey = ()=> monthKey(new Date());
const uid = (p='id') => `${p}_${Math.random().toString(36).slice(2,8)}_${Date.now().toString(36)}`;

////////////////////////////////////////////////////////////
// 이벤트 버스 (간단)
////////////////////////////////////////////////////////////
const Bus = {
  _map: new Map(),
  on(evt, fn){ if(!this._map.has(evt)) this._map.set(evt,new Set()); this._map.get(evt).add(fn); },
  off(evt, fn){ this._map.get(evt)?.delete(fn); },
  emit(evt, data){ this._map.get(evt)?.forEach(fn=>fn(data)); }
};

////////////////////////////////////////////////////////////
// 데이터 모델 & 저장소
////////////////////////////////////////////////////////////
const DB_KEY = 'pmdb_v1';

class User {
  constructor({id=uid('user'), name, dept='', hasPass=false}){
    this.id = id;
    this.name = name?.trim()||'무명';
    this.dept = dept?.trim()||'';
    this.hasPass = !!hasPass;
  }
}

class ParkingUsage {
  constructor({id=uid('usage'), userId, datetime=new Date().toISOString(), location='', returned=false}){
    this.id = id;
    this.userId = userId;
    this.datetime = new Date(datetime).toISOString();
    this.location = location;
    this.returned = !!returned;
  }
}

class ParkingReturn {
  constructor({id=uid('return'), userId, datetime=new Date().toISOString(), location='', usageId=null}){
    this.id = id;
    this.userId = userId;
    this.datetime = new Date(datetime).toISOString();
    this.location = location;
    this.usageId = usageId; // 관련 사용 기록 ID
  }
}

class ExternalParking {
  constructor({id=uid('ext'), userId, datetime=new Date().toISOString(), location='', cost=0, parkingName='', hours=0}){
    this.id = id;
    this.userId = userId;
    this.datetime = new Date(datetime).toISOString();
    this.location = location;
    this.cost = Number(cost)||0;
    this.parkingName = parkingName;
    this.hours = Number(hours)||0;
  }
}

const DefaultDB = () => ({
  users: [],
  usages: [],
  returns: [],
  externals: [],
  settings: {
    monthlyCostLimit: 300000, // KRW
    theme: 'light'
  },
});

const Store = {
  _db: null,
  _load(){
    try {
      const raw = localStorage.getItem(DB_KEY);
      this._db = raw ? JSON.parse(raw) : DefaultDB();
    } catch {
      this._db = DefaultDB();
    }
    // 마이그레이션 기본값
    this._db.settings ||= DefaultDB().settings;
  },
  _save(){
    localStorage.setItem(DB_KEY, JSON.stringify(this._db));
    Bus.emit('db:changed', null);
  },
  db(){ if(!this._db) this._load(); return this._db; },

  // Users
  listUsers(){ return this.db().users; },
  addUser(data){ const u = new User(data); this.db().users.push(u); this._save(); return u; },
  updateUser(id, patch){
    const u = this.db().users.find(x=>x.id===id); if(!u) return;
    Object.assign(u, new User({...u, ...patch, id:u.id}));
    this._save(); return u;
  },
  deleteUser(id){
    this._set('users', this.db().users.filter(x=>x.id!==id));
    // 연쇄 삭제는 하지 않음(데이터 보존). 필요시 필터링으로 노출 조절.
  },
  _set(key, val){ this.db()[key] = val; this._save(); },

  // Records
  listUsages(){ return this.db().usages; },
  listReturns(){ return this.db().returns; },
  listExternals(){ return this.db().externals; },

  addUsage(data){ const v = new ParkingUsage(data); this.db().usages.push(v); this._save(); return v; },
  addReturn(data){ const v = new ParkingReturn(data); this.db().returns.push(v); this._save(); return v; },
  addExternal(data){ const v = new ExternalParking(data); this.db().externals.push(v); this._save(); return v; },

  markUsageReturned(usageId){
    const u = this.db().usages.find(x=>x.id===usageId);
    if(u){ u.returned = true; this._save(); }
  },

  deleteUsage(id){ this._set('usages', this.db().usages.filter(x=>x.id!==id)); },
  deleteReturn(id){ this._set('returns', this.db().returns.filter(x=>x.id!==id)); },
  deleteExternal(id){ this._set('externals', this.db().externals.filter(x=>x.id!==id)); },

  // Settings
  getSettings(){ return this.db().settings; },
  setSettings(patch){ Object.assign(this.db().settings, patch); this._save(); },

  // Helpers
  byUser(id){ return this.db().users.find(x=>x.id===id); },
  nameOf(id){ return this.byUser(id)?.name || '(삭제됨)'; },
};

////////////////////////////////////////////////////////////
// 토스트 / 모달
////////////////////////////////////////////////////////////
function toast(msg, variant='primary'){
  const wrap = $('#toastArea');
  const id = uid('toast');
  const html = `
  <div class="toast align-items-center text-bg-${variant} border-0" id="${id}" role="status" aria-live="polite" aria-atomic="true">
    <div class="d-flex">
      <div class="toast-body">${msg}</div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="닫기"></button>
    </div>
  </div>`;
  wrap.insertAdjacentHTML('beforeend', html);
  const el = document.getElementById(id);
  const t = new bootstrap.Toast(el, { delay: 3000 });
  t.show();
  el.addEventListener('hidden.bs.toast', ()=> el.remove());
}

function showModal(html){
  const area = $('#modalArea');
  area.innerHTML = html;
  const el = area.querySelector('.modal');
  const m = new bootstrap.Modal(el);
  m.show();
  return { el, m };
}

////////////////////////////////////////////////////////////
/** 전역 검색어 상태 */
////////////////////////////////////////////////////////////
const GlobalState = { query: '' };
$('#globalSearchInput').addEventListener('input', e=>{
  GlobalState.query = e.target.value.trim().toLowerCase();
  Bus.emit('search:changed', GlobalState.query);
});

////////////////////////////////////////////////////////////
// 라우터
////////////////////////////////////////////////////////////
const routes = {};
function route(path, render){
  routes[path] = render;
}
async function renderRoute(pathname){
  const outlet = $('#app');
  const fn = routes[pathname] || routes['/users'];
  outlet.innerHTML = await fn();
  // 포커스 이동(접근성)
  outlet.setAttribute('tabindex','-1');
  outlet.focus({ preventScroll:true });
}
function navigate(path){
  if(location.pathname === path) { renderRoute(path); return; }
  history.pushState({}, '', path);
  renderRoute(path);
}
window.addEventListener('popstate', ()=> renderRoute(location.pathname));
document.addEventListener('click', (e)=>{
  const a = e.target.closest('a[data-link]');
  if(a){
    e.preventDefault();
    navigate(a.getAttribute('href'));
  }
});

////////////////////////////////////////////////////////////
// KPI 카드 공통
////////////////////////////////////////////////////////////
function kpiCards(items){
  return `
  <div class="row g-3 mb-3">
    ${items.map(x=>`
      <div class="col-6 col-md-3">
        <div class="card card-kpi">
          <div class="card-body">
            <div class="text-muted small">${x.label}</div>
            <div class="metric">${x.value}</div>
            ${x.sub?`<div class="text-muted small">${x.sub}</div>`:''}
          </div>
        </div>
      </div>`).join('')}
  </div>`;
}

////////////////////////////////////////////////////////////
// 통계 계산
////////////////////////////////////////////////////////////
function monthRange(ym){ // 'YYYY-MM'
  const [y,m] = ym.split('-').map(Number);
  const first = new Date(y,m-1,1);
  const last = new Date(y,m,0);
  return { first, last };
}
function inMonth(dt, ym){
  const mk = monthKey(dt);
  return mk===ym;
}
function monthlyStats(ym){
  const db = Store.db();
  const users = db.users;
  const usages = db.usages.filter(x=>inMonth(x.datetime, ym));
  const returns = db.returns.filter(x=>inMonth(x.datetime, ym));
  const externals = db.externals.filter(x=>inMonth(x.datetime, ym));

  const costSum = externals.reduce((a,b)=>a+b.cost,0);

  // 사용자별 집계
  const byUser = new Map();
  users.forEach(u=>{
    byUser.set(u.id, { user:u, usage:0, ret:0, ext:0, cost:0 });
  });
  usages.forEach(v=>{
    const row = byUser.get(v.userId) || {user:{id:v.userId,name:Store.nameOf(v.userId)}, usage:0, ret:0, ext:0, cost:0};
    row.usage++; byUser.set(v.userId, row);
  });
  returns.forEach(v=>{
    const row = byUser.get(v.userId) || {user:{id:v.userId,name:Store.nameOf(v.userId)}, usage:0, ret:0, ext:0, cost:0};
    row.ret++; byUser.set(v.userId, row);
  });
  externals.forEach(v=>{
    const row = byUser.get(v.userId) || {user:{id:v.userId,name:Store.nameOf(v.userId)}, usage:0, ret:0, ext:0, cost:0};
    row.ext++; row.cost += v.cost; byUser.set(v.userId, row);
  });

  const daysInMonth = monthRange(ym).last.getDate();
  const table = [...byUser.values()].map(r=>({
    userId: r.user.id, name: r.user.name,
    usage: r.usage, ret: r.ret, ext: r.ext, cost: r.cost,
    utilization: daysInMonth ? Math.round((r.usage / daysInMonth) * 100) : 0
  }));

  return {
    totalUsage: usages.length,
    totalReturn: returns.length,
    totalExternal: externals.length,
    totalCost: costSum,
    table,
    usages, returns, externals
  };
}

////////////////////////////////////////////////////////////
// Users View
////////////////////////////////////////////////////////////
route('/users', async function renderUsers(){
  const db = Store.db();
  const users = db.users;
  const ym = todayKey();
  const ms = monthlyStats(ym);

  // 전역 검색어 반영
  const q = GlobalState.query;
  const nameMatch = (s)=> s?.toLowerCase().includes(q);
  const byUserAgg = ms.table.reduce((map,row)=>{ map[row.userId]=row; return map; },{});

  const filtered = users.filter(u=>{
    if(!q) return true;
    const agg = byUserAgg[u.id] || {usage:0,ext:0,cost:0};
    return nameMatch(u.name) || nameMatch(u.dept) ||
           nameMatch(String(agg.usage)) || nameMatch(String(agg.ext)) || nameMatch(String(agg.cost));
  });

  const kpi = kpiCards([
    { label:'총 사용자', value: users.length },
    { label:`이번 달 주차 사용`, value: ms.totalUsage },
    { label:`이번 달 외부 주차`, value: ms.totalExternal },
    { label:`이번 달 총 비용`, value: ms.totalCost.toLocaleString()+'원' }
  ]);

  const rows = filtered.map(u=>{
    const agg = byUserAgg[u.id] || {usage:0,ext:0,cost:0};
    return `
      <tr>
        <td class="fw-semibold">${u.name}</td>
        <td>${u.dept||''}</td>
        <td>${u.hasPass?'<span class="badge text-bg-success">보유</span>':'<span class="badge text-bg-secondary">없음</span>'}</td>
        <td class="text-center">${agg.usage}</td>
        <td class="text-center">${agg.ext}</td>
        <td class="text-end">${agg.cost.toLocaleString()}원</td>
        <td class="text-end">
          <div class="btn-group btn-group-sm">
            <button class="btn btn-outline-primary" data-action="detail" data-id="${u.id}"><i class="bi bi-person-vcard"></i></button>
            <button class="btn btn-outline-secondary" data-action="edit" data-id="${u.id}"><i class="bi bi-pencil-square"></i></button>
            <button class="btn btn-outline-danger" data-action="del" data-id="${u.id}"><i class="bi bi-trash"></i></button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  const html = `
  <div class="d-flex justify-content-between align-items-center mb-2">
    <h1 class="h4 m-0">사용자</h1>
    <div class="d-flex gap-2">
      <button class="btn btn-primary" id="btnAddUser"><i class="bi bi-person-plus"></i> 사용자 추가</button>
      <button class="btn btn-outline-secondary" id="btnSeed">데모 데이터</button>
    </div>
  </div>
  ${kpi}
  <div class="card">
    <div class="card-body">
      <div class="table-responsive">
        <table class="table align-middle">
          <thead>
            <tr>
              <th>이름</th><th>소속</th><th>주차권</th>
              <th class="text-center">사용</th><th class="text-center">외부</th><th class="text-end">총 비용</th>
              <th class="text-end"></th>
            </tr>
          </thead>
          <tbody>${rows || `<tr><td colspan="7" class="text-center text-muted py-4">사용자가 없습니다.</td></tr>`}</tbody>
        </table>
      </div>
    </div>
  </div>
  `;
  // 이벤트 바인딩
  queueMicrotask(()=>{
    $('#btnAddUser')?.addEventListener('click', openUserModal);
    $('#btnSeed')?.addEventListener('click', seedDemo);
    $$('#app [data-action]').forEach(btn=>{
      btn.addEventListener('click', (e)=>{
        const id = btn.dataset.id;
        const act = btn.dataset.action;
        if(act==='edit') openUserModal(id);
        else if(act==='del') delUser(id);
        else if(act==='detail') openUserDetail(id);
      });
    });
  });

  return html;
});

function openUserModal(userId=null){
  const u = userId ? Store.listUsers().find(x=>x.id===userId) : null;
  const html = `
  <div class="modal fade" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog"><div class="modal-content">
      <div class="modal-header">
        <h5 class="modal-title">${u?'사용자 수정':'사용자 추가'}</h5>
        <button class="btn-close" data-bs-dismiss="modal" aria-label="닫기"></button>
      </div>
      <div class="modal-body">
        <div class="row g-2">
          <div class="col-12">
            <label class="form-label">이름</label>
            <input class="form-control" id="u_name" value="${u?.name||''}" required>
          </div>
          <div class="col-12">
            <label class="form-label">소속</label>
            <input class="form-control" id="u_dept" value="${u?.dept||''}">
          </div>
          <div class="col-12 form-check mt-2">
            <input type="checkbox" class="form-check-input" id="u_pass" ${u?.hasPass?'checked':''}>
            <label class="form-check-label" for="u_pass">주차권 보유</label>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        ${u?`<button class="btn btn-danger me-auto" id="u_delete"><i class="bi bi-trash"></i> 삭제</button>`:''}
        <button class="btn btn-secondary" data-bs-dismiss="modal">취소</button>
        <button class="btn btn-primary" id="u_save">저장</button>
      </div>
    </div></div>
  </div>`;
  const { el, m } = showModal(html);
  $('#u_save', el).addEventListener('click', ()=>{
    const name = $('#u_name', el).value.trim();
    if(!name){ toast('이름은 필수입니다.','warning'); return; }
    const dept = $('#u_dept', el).value.trim();
    const hasPass = $('#u_pass', el).checked;
    if(u) Store.updateUser(u.id,{name,dept,hasPass});
    else Store.addUser({name,dept,hasPass});
    m.hide(); toast('저장되었습니다.','success'); renderRoute('/users');
  });
  $('#u_delete', el)?.addEventListener('click', ()=>{
    Store.deleteUser(u.id); m.hide(); toast('삭제되었습니다.','danger'); renderRoute('/users');
  });
}

function delUser(id){
  if(!confirm('정말 삭제할까요? (관련 기록은 유지됩니다)')) return;
  Store.deleteUser(id);
  toast('삭제되었습니다.','danger');
  renderRoute('/users');
}

function openUserDetail(userId){
  const u = Store.byUser(userId);
  const ym = todayKey();
  const ms = monthlyStats(ym);
  const row = ms.table.find(x=>x.userId===userId) || {usage:0,ret:0,ext:0,cost:0,utilization:0};
  const html = `
  <div class="modal fade" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-lg"><div class="modal-content">
      <div class="modal-header">
        <h5 class="modal-title">${u?.name||'(삭제됨)'} 상세</h5>
        <button class="btn-close" data-bs-dismiss="modal" aria-label="닫기"></button>
      </div>
      <div class="modal-body">
        <div class="row g-3">
          <div class="col-12 col-md-4">
            <div class="border rounded p-3 h-100">
              <div><span class="text-muted">소속</span><div class="fw-semibold">${u?.dept||'-'}</div></div>
              <hr>
              <div><span class="text-muted">주차권</span><div>${u?.hasPass?'<span class="badge text-bg-success">보유</span>':'<span class="badge text-bg-secondary">없음</span>'}</div></div>
            </div>
          </div>
          <div class="col-12 col-md-8">
            <div class="row g-2">
              <div class="col-6"><div class="card card-kpi"><div class="card-body"><div class="text-muted small">이번 달 사용</div><div class="metric">${row.usage}</div></div></div></div>
              <div class="col-6"><div class="card card-kpi"><div class="card-body"><div class="text-muted small">이번 달 반납</div><div class="metric">${row.ret}</div></div></div></div>
              <div class="col-6"><div class="card card-kpi"><div class="card-body"><div class="text-muted small">이번 달 외부</div><div class="metric">${row.ext}</div></div></div></div>
              <div class="col-6"><div class="card card-kpi"><div class="card-body"><div class="text-muted small">이번 달 비용</div><div class="metric">${row.cost.toLocaleString()}원</div></div></div></div>
            </div>
          </div>
        </div>
        <hr>
        <div class="d-flex gap-2">
          <button class="btn btn-outline-primary" id="addUsageFor"><i class="bi bi-plus-circle"></i> 사용 추가</button>
          <button class="btn btn-outline-success" id="addReturnFor"><i class="bi bi-plus-circle"></i> 반납 추가</button>
          <button class="btn btn-outline-secondary" id="addExtFor"><i class="bi bi-plus-circle"></i> 외부 주차 추가</button>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" data-bs-dismiss="modal">닫기</button>
      </div>
    </div></div>
  </div>`;
  const { el, m } = showModal(html);
  $('#addUsageFor', el).addEventListener('click', ()=> openRecordModal('usage', u?.id, m));
  $('#addReturnFor', el).addEventListener('click', ()=> openRecordModal('return', u?.id, m));
  $('#addExtFor', el).addEventListener('click', ()=> openRecordModal('external', u?.id, m));
}

////////////////////////////////////////////////////////////
// Statistics View
////////////////////////////////////////////////////////////
let statCharts = [];
function destroyCharts(){ statCharts.forEach(c=>c.destroy()); statCharts=[]; }

route('/statistics', async function renderStats(){
  const ym = todayKey();
  const stats = monthlyStats(ym);

  const html = `
  <div class="d-flex justify-content-between align-items-center mb-2">
    <h1 class="h4 m-0">통계</h1>
    <div class="d-flex align-items-center gap-2">
      <input type="month" class="form-control form-control-sm" id="statMonth" value="${ym}">
      <button class="btn btn-sm btn-outline-primary" id="btnStatGo">조회</button>
    </div>
  </div>
  ${kpiCards([
    {label:'총 주차 사용', value: stats.totalUsage},
    {label:'총 주차 반납', value: stats.totalReturn},
    {label:'총 외부 주차', value: stats.totalExternal},
    {label:'총 비용', value: stats.totalCost.toLocaleString()+'원'},
  ])}
  <div class="row g-3">
    <div class="col-12 col-lg-6">
      <div class="card"><div class="card-header">주차 사용 패턴 (일자별)</div>
        <div class="card-body"><canvas id="chartUsage"></canvas></div>
      </div>
    </div>
    <div class="col-12 col-lg-6">
      <div class="card"><div class="card-header">비용 분포 (사용자별)</div>
        <div class="card-body"><canvas id="chartCost"></canvas></div>
      </div>
    </div>
  </div>
  <div class="card mt-3">
    <div class="card-header">사용자별 통계</div>
    <div class="card-body">
      <div class="table-responsive">
        <table class="table align-middle">
          <thead><tr>
            <th>사용자</th><th class="text-center">사용</th><th class="text-center">반납</th>
            <th class="text-center">외부</th><th class="text-end">총 비용</th><th class="text-end">평균 사용률</th>
          </tr></thead>
          <tbody>
            ${stats.table
              .filter(r=>!GlobalState.query || r.name.toLowerCase().includes(GlobalState.query))
              .map(r=>`<tr>
                <td>${r.name}</td>
                <td class="text-center">${r.usage}</td>
                <td class="text-center">${r.ret}</td>
                <td class="text-center">${r.ext}</td>
                <td class="text-end">${r.cost.toLocaleString()}원</td>
                <td class="text-end">${r.utilization}%</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  </div>
  `;

  queueMicrotask(()=>{
    $('#btnStatGo').addEventListener('click', ()=>{
      const v = $('#statMonth').value || todayKey();
      drawStatCharts(v);
      renderRoute('/statistics');
    });
    drawStatCharts(ym);
  });

  return html;
});

function drawStatCharts(ym){
  destroyCharts();
  const stats = monthlyStats(ym);
  // 일자별 사용횟수
  const { first, last } = monthRange(ym);
  const days = [];
  const dayCount = {};
  for(let d=new Date(first); d<=last; d.setDate(d.getDate()+1)){
    const s = fmtDate(d);
    days.push(s.slice(-2));
    dayCount[s]=0;
  }
  stats.usages.forEach(u=>{ const k=fmtDate(u.datetime); if(dayCount[k]!=null) dayCount[k]++; });
  const usageData = days.map((dd,i)=> dayCount[`${ym}-${dd}`]);

  const ctx1 = $('#chartUsage');
  statCharts.push(new Chart(ctx1, {
    type:'line',
    data:{ labels:days, datasets:[{ label:'사용 수', data:usageData }]},
    options:{ responsive:true, maintainAspectRatio:false }
  }));

  // 사용자별 비용
  const byUser = {};
  stats.externals.forEach(e=>{
    const name = Store.nameOf(e.userId);
    byUser[name] = (byUser[name]||0) + e.cost;
  });
  const labels = Object.keys(byUser);
  const costs = Object.values(byUser);
  const ctx2 = $('#chartCost');
  statCharts.push(new Chart(ctx2, {
    type:'bar',
    data:{ labels, datasets:[{ label:'비용(원)', data:costs }]},
    options:{ responsive:true, maintainAspectRatio:false }
  }));
}

////////////////////////////////////////////////////////////
// Calendar View
////////////////////////////////////////////////////////////
route('/calendar', async function renderCal(){
  const ym = todayKey();
  const html = `
  <div class="d-flex justify-content-between align-items-center mb-2">
    <h1 class="h4 m-0">캘린더</h1>
    <div class="d-flex align-items-center gap-2">
      <button class="btn btn-sm btn-outline-secondary" id="prevMonth"><i class="bi bi-chevron-left"></i></button>
      <input type="month" class="form-control form-control-sm" id="calMonth" value="${ym}">
      <button class="btn btn-sm btn-outline-secondary" id="nextMonth"><i class="bi bi-chevron-right"></i></button>
      <button class="btn btn-sm btn-primary" id="addRecord"><i class="bi bi-plus-circle"></i> 기록 추가</button>
    </div>
  </div>
  <div id="calWrap"></div>
  `;
  queueMicrotask(()=>{
    const input = $('#calMonth');
    const draw = ()=> drawCalendar(input.value || todayKey());
    $('#prevMonth').addEventListener('click', ()=>{
      const [y,m]=input.value.split('-').map(Number);
      const d = new Date(y,m-2,1);
      input.value = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; draw();
    });
    $('#nextMonth').addEventListener('click', ()=>{
      const [y,m]=input.value.split('-').map(Number);
      const d = new Date(y,m,1);
      input.value = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; draw();
    });
    input.addEventListener('change', draw);
    $('#addRecord').addEventListener('click', ()=> openRecordModal());

    draw();
  });
  return html;
});

function drawCalendar(ym){
  const wrap = $('#calWrap');
  const { first, last } = monthRange(ym);
  const firstW = new Date(first.getFullYear(), first.getMonth(), 1).getDay(); // 0=Sun
  const cells = [];

  // 날짜별 집계
  const usages = Store.listUsages().filter(x=>inMonth(x.datetime, ym));
  const returns = Store.listReturns().filter(x=>inMonth(x.datetime, ym));
  const externals = Store.listExternals().filter(x=>inMonth(x.datetime, ym));
  const map = {};

  for(let d = new Date(first); d <= last; d.setDate(d.getDate()+1)){
    const key = fmtDate(d);
    map[key] = { usage:0, ret:0, ext:0 };
  }
  usages.forEach(v=> map[fmtDate(v.datetime)].usage++);
  returns.forEach(v=> map[fmtDate(v.datetime)].ret++);
  externals.forEach(v=> map[fmtDate(v.datetime)].ext++);

  // 빈칸 채우기 (월 시작 요일 앞부분)
  for(let i=0;i<firstW;i++) cells.push('<div></div>');

  for(let d = 1; d <= last.getDate(); d++){
    const key = `${ym}-${String(d).padStart(2,'0')}`;
    const v = map[key] || {usage:0,ret:0,ext:0};
    cells.push(`
      <div class="calendar-cell cursor-pointer" data-date="${key}">
        <div class="date">${d}</div>
        <div class="mt-auto">
          <div class="badge-dot"><i class="bi bi-circle-fill text-primary"></i> 사용 ${v.usage}</div>
          <div class="badge-dot"><i class="bi bi-circle-fill text-success"></i> 반납 ${v.ret}</div>
          <div class="badge-dot"><i class="bi bi-circle-fill text-secondary"></i> 외부 ${v.ext}</div>
        </div>
      </div>
    `);
  }

  wrap.innerHTML = `
    <div class="row g-1 mb-2 text-muted small">
      <div class="col text-center">일</div><div class="col text-center">월</div><div class="col text-center">화</div>
      <div class="col text-center">수</div><div class="col text-center">목</div><div class="col text-center">금</div><div class="col text-center">토</div>
    </div>
    <div class="calendar-grid">${cells.join('')}</div>
  `;

  $$('#calWrap .calendar-cell').forEach(c=>{
    c.addEventListener('click', ()=> openDayDetail(c.dataset.date));
  });
}

function openDayDetail(dateStr){
  const usages = Store.listUsages().filter(v=>fmtDate(v.datetime)===dateStr);
  const returns = Store.listReturns().filter(v=>fmtDate(v.datetime)===dateStr);
  const externals = Store.listExternals().filter(v=>fmtDate(v.datetime)===dateStr);

  const li = (text, right='')=> `<li class="list-group-item d-flex justify-content-between align-items-center">${text}<span class="text-muted small">${right}</span></li>`;

  const html = `
  <div class="modal fade" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-lg"><div class="modal-content">
      <div class="modal-header">
        <h5 class="modal-title">${dateStr} 기록</h5>
        <button class="btn-close" data-bs-dismiss="modal" aria-label="닫기"></button>
      </div>
      <div class="modal-body">
        <div class="row g-3">
          <div class="col-12 col-md-4">
            <div class="card"><div class="card-header">사용 (${usages.length})</div>
              <ul class="list-group list-group-flush">
                ${usages.map(u=>li(`${Store.nameOf(u.userId)} · ${u.location||'위치없음'}`, fmtDT(u.datetime))).join('') || '<li class="list-group-item text-muted">없음</li>'}
              </ul>
            </div>
          </div>
          <div class="col-12 col-md-4">
            <div class="card"><div class="card-header">반납 (${returns.length})</div>
              <ul class="list-group list-group-flush">
                ${returns.map(u=>li(`${Store.nameOf(u.userId)} · ${u.location||'위치없음'}`, fmtDT(u.datetime))).join('') || '<li class="list-group-item text-muted">없음</li>'}
              </ul>
            </div>
          </div>
          <div class="col-12 col-md-4">
            <div class="card"><div class="card-header">외부 (${externals.length})</div>
              <ul class="list-group list-group-flush">
                ${externals.map(u=>li(`${Store.nameOf(u.userId)} · ${u.parkingName||'주차장'} (${u.cost.toLocaleString()}원)`, fmtDT(u.datetime))).join('') || '<li class="list-group-item text-muted">없음</li>'}
              </ul>
            </div>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline-primary" id="dayAdd">기록 추가</button>
        <button class="btn btn-secondary" data-bs-dismiss="modal">닫기</button>
      </div>
    </div></div>
  </div>`;
  const { el, m } = showModal(html);
  $('#dayAdd', el).addEventListener('click', ()=> openRecordModal(null, null, m, dateStr));
}

////////////////////////////////////////////////////////////
// 기록 추가 모달 (사용/반납/외부)
////////////////////////////////////////////////////////////
function openRecordModal(type='usage', userId=null, parentModal=null, presetDate=null){
  const users = Store.listUsers();
  const dateVal = presetDate || fmtDate(new Date());
  const types = [
    {key:'usage', label:'주차 사용'},
    {key:'return', label:'주차 반납'},
    {key:'external', label:'외부 주차'}
  ];
  const html = `
  <div class="modal fade" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog"><div class="modal-content">
      <div class="modal-header">
        <h5 class="modal-title">기록 추가</h5>
        <button class="btn-close" data-bs-dismiss="modal" aria-label="닫기"></button>
      </div>
      <div class="modal-body">
        <div class="row g-2">
          <div class="col-12">
            <label class="form-label">유형</label>
            <select class="form-select" id="r_type">${types.map(t=>`<option value="${t.key}" ${t.key===type?'selected':''}>${t.label}</option>`).join('')}</select>
          </div>
          <div class="col-12">
            <label class="form-label">사용자</label>
            <select class="form-select" id="r_user">
              ${users.map(u=>`<option value="${u.id}" ${u.id===userId?'selected':''}>${u.name} ${u.dept?`· ${u.dept}`:''}</option>`).join('')}
            </select>
          </div>
          <div class="col-7">
            <label class="form-label">날짜</label>
            <input type="date" class="form-control" id="r_date" value="${dateVal}">
          </div>
          <div class="col-5">
            <label class="form-label">시간</label>
            <input type="time" class="form-control" id="r_time" value="${new Date().toISOString().slice(11,16)}">
          </div>
          <div class="col-12">
            <label class="form-label">위치 / 주차장</label>
            <input class="form-control" id="r_loc" placeholder="예: B2 17번 / 외부-롯데주차장">
          </div>
          <div class="col-6 external-only d-none">
            <label class="form-label">비용(원)</label>
            <input type="number" class="form-control" id="r_cost" value="0" min="0" step="100">
          </div>
          <div class="col-6 external-only d-none">
            <label class="form-label">이용시간(시간)</label>
            <input type="number" class="form-control" id="r_hours" value="0" min="0" step="0.5">
          </div>
          <div class="col-12 return-only d-none">
            <label class="form-label">관련 사용 기록 (선택)</label>
            <select class="form-select" id="r_usageId">
              <option value="">선택 안 함</option>
              ${Store.listUsages().slice(-50).reverse().map(u=>`<option value="${u.id}">${Store.nameOf(u.userId)} · ${fmtDT(u.datetime)} (${u.location||''})</option>`).join('')}
            </select>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" data-bs-dismiss="modal">취소</button>
        <button class="btn btn-primary" id="r_save">추가</button>
      </div>
    </div></div>
  </div>`;
  const { el, m } = showModal(html);

  const typeSel = $('#r_type', el);
  const toggleFields = ()=>{
    const t = typeSel.value;
    $$('.external-only', el).forEach(x=> x.classList.toggle('d-none', t!=='external'));
    $$('.return-only', el).forEach(x=> x.classList.toggle('d-none', t!=='return'));
  };
  typeSel.addEventListener('change', toggleFields);
  toggleFields();

  $('#r_save', el).addEventListener('click', ()=>{
    const t = $('#r_type', el).value;
    const userId = $('#r_user', el).value;
    const dt = new Date(`${$('#r_date', el).value}T${$('#r_time', el).value}:00`);
    const loc = $('#r_loc', el).value.trim();

    if(t==='usage'){
      Store.addUsage({ userId, datetime: dt, location: loc });
      toast('사용 기록이 추가되었습니다.','success');
    } else if(t==='return'){
      const usageId = $('#r_usageId', el).value || null;
      Store.addReturn({ userId, datetime: dt, location: loc, usageId });
      if(usageId) Store.markUsageReturned(usageId);
      toast('반납 기록이 추가되었습니다.','success');
    } else {
      const cost = Number($('#r_cost', el).value||0);
      const hours = Number($('#r_hours', el).value||0);
      Store.addExternal({ userId, datetime: dt, location: loc, cost, hours, parkingName: loc });
      toast('외부 주차가 추가되었습니다.','success');
      // 비용 한도 초과 알림
      const ym = monthKey(dt);
      const { totalCost } = monthlyStats(ym);
      const limit = Store.getSettings().monthlyCostLimit || 0;
      if(limit && totalCost > limit){
        toast(`경고: ${ym} 총 외부 주차 비용이 한도(${limit.toLocaleString()}원)를 초과했습니다.`, 'warning');
      }
    }

    m.hide();
    parentModal?.hide();
    renderRoute(location.pathname);
  });
}

////////////////////////////////////////////////////////////
// 내보내기
////////////////////////////////////////////////////////////
$('#btnExportCSV').addEventListener('click', ()=>{
  const ym = todayKey();
  const { table, usages, returns, externals } = monthlyStats(ym);

  const lines = [];
  lines.push(['[요약] 사용자,사용,반납,외부,비용,사용률(%)'].join(','));
  table.forEach(r=> lines.push([r.name,r.usage,r.ret,r.ext,r.cost,r.utilization].join(',')));

  lines.push('');
  const rec = (title, arr, cols, getter)=> {
    lines.push(`[${title}] ${cols.join(',')}`);
    arr.forEach(v=> lines.push(getter(v).map(x=> (typeof x==='string' && x.includes(','))?`"${x}"`:x).join(',')));
    lines.push('');
  };
  rec('사용', usages, ['사용자','일시','위치','반납여부'], v=> [Store.nameOf(v.userId), fmtDT(v.datetime), v.location||'', v.returned?'Y':'N']);
  rec('반납', returns, ['사용자','일시','위치','관련사용ID'], v=> [Store.nameOf(v.userId), fmtDT(v.datetime), v.location||'', v.usageId||'']);
  rec('외부', externals, ['사용자','일시','주차장','비용','이용시간(h)'], v=> [Store.nameOf(v.userId), fmtDT(v.datetime), v.parkingName||v.location||'', v.cost, v.hours]);

  const blob = new Blob([lines.join('\n')], {type:'text/csv;charset=utf-8;'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `parking-stat-${ym}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('CSV가 다운로드되었습니다.','primary');
});

$('#btnExportXLSX').addEventListener('click', ()=>{
  const ym = todayKey();
  const { table, usages, returns, externals } = monthlyStats(ym);
  const wb = XLSX.utils.book_new();

  const wsSummary = XLSX.utils.json_to_sheet(table.map(r=>({
    사용자:r.name, 사용:r.usage, 반납:r.ret, 외부:r.ext, 비용:r.cost, '사용률(%)':r.utilization
  })));
  XLSX.utils.book_append_sheet(wb, wsSummary, '요약');

  const mapSheet = (title, arr, cols, getter)=>{
    const rows = arr.map(getter);
    const ws = XLSX.utils.aoa_to_sheet([cols, ...rows]);
    XLSX.utils.book_append_sheet(wb, ws, title);
  };
  mapSheet('사용', Store.listUsages().filter(x=>inMonth(x.datetime, ym)),
    ['사용자','일시','위치','반납여부'],
    v=> [Store.nameOf(v.userId), fmtDT(v.datetime), v.location||'', v.returned?'Y':'N']);
  mapSheet('반납', Store.listReturns().filter(x=>inMonth(x.datetime, ym)),
    ['사용자','일시','위치','관련사용ID'],
    v=> [Store.nameOf(v.userId), fmtDT(v.datetime), v.location||'', v.usageId||'']);
  mapSheet('외부', Store.listExternals().filter(x=>inMonth(x.datetime, ym)),
    ['사용자','일시','주차장','비용','이용시간(h)'],
    v=> [Store.nameOf(v.userId), fmtDT(v.datetime), v.parkingName||v.location||'', v.cost, v.hours]);

  XLSX.writeFile(wb, `parking-stat-${ym}.xlsx`);
  toast('Excel이 다운로드되었습니다.','primary');
});

////////////////////////////////////////////////////////////
// 설정(비용 한도, 테마)
////////////////////////////////////////////////////////////
$('#btnSettings').addEventListener('click', ()=>{
  const s = Store.getSettings();
  const html = `
  <div class="modal fade" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog"><div class="modal-content">
      <div class="modal-header">
        <h5 class="modal-title">설정</h5>
        <button class="btn-close" data-bs-dismiss="modal" aria-label="닫기"></button>
      </div>
      <div class="modal-body">
        <label class="form-label">월별 외부 주차 비용 한도(원)</label>
        <input type="number" class="form-control" id="s_limit" value="${s.monthlyCostLimit||0}" min="0" step="1000">
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" data-bs-dismiss="modal">닫기</button>
        <button class="btn btn-primary" id="s_save">저장</button>
      </div>
    </div></div>
  </div>`;
  const { el, m } = showModal(html);
  $('#s_save', el).addEventListener('click', ()=>{
    const v = Number($('#s_limit', el).value||0);
    Store.setSettings({ monthlyCostLimit:v });
    m.hide(); toast('저장되었습니다.','success');
  });
});

// 다크모드 토글
function applyTheme(t){
  document.documentElement.setAttribute('data-bs-theme', t);
  Store.setSettings({ theme: t });
}
$('#btnTheme').addEventListener('click', ()=>{
  const cur = Store.getSettings().theme || 'light';
  applyTheme(cur==='light'?'dark':'light');
});

////////////////////////////////////////////////////////////
// 데모 데이터
////////////////////////////////////////////////////////////
function seedDemo(){
  if(!confirm('데모 데이터를 추가할까요? (기존 데이터 유지)')) return;
  const names = [
    ['김민수','연구1팀',true],
    ['이서연','연구2팀',false],
    ['박지현','개발팀',true],
    ['최준혁','운영팀',false],
  ];
  const users = names.map(n=>Store.addUser({name:n[0], dept:n[1], hasPass:n[2]}));

  const base = new Date(); base.setDate(1);
  for(let i=0;i<20;i++){
    const u = users[i%users.length];
    const d = new Date(base); d.setDate(1+Math.floor(Math.random()*27)); d.setHours(9+Math.floor(Math.random()*8));
    Store.addUsage({ userId: u.id, datetime:d, location:`B${1+Math.floor(Math.random()*3)}-${10+Math.floor(Math.random()*80)}` });
    if(Math.random()>0.5){
      const rd = new Date(d); rd.setHours(d.getHours()+8);
      Store.addReturn({ userId: u.id, datetime:rd, location:`정산` });
    }
  }
  for(let i=0;i<8;i++){
    const u = users[i%users.length];
    const d = new Date(base); d.setDate(1+Math.floor(Math.random()*27)); d.setHours(10+Math.floor(Math.random()*6));
    const cost = 5000 + Math.floor(Math.random()*15000);
    Store.addExternal({ userId:u.id, datetime:d, location:'외부-시청주차장', parkingName:'시청주차장', cost, hours: 1+Math.floor(Math.random()*5) });
  }
  toast('데모 데이터가 추가되었습니다.','success');
  renderRoute(location.pathname);
}

////////////////////////////////////////////////////////////
// 기본 렌더 & 초기화
////////////////////////////////////////////////////////////
function boot(){
  // 테마 적용
  applyTheme(Store.getSettings().theme || 'light');

  // 알림: 미반납 사용 안내(같은 달 기준)
  Bus.on('db:changed', ()=> {
    const ym = todayKey();
    const openUsages = Store.listUsages().filter(u=>inMonth(u.datetime, ym) && !u.returned);
    if(openUsages.length>0){
      toast(`주의: 미반납 사용 기록 ${openUsages.length}건이 있습니다.`, 'warning');
    }
  });

  // 전역 검색 변화 시 현재 뷰 다시 그림
  Bus.on('search:changed', ()=> renderRoute(location.pathname));

  // 상단 내비 활성화
  const setActive = ()=>{
    $$('.navbar .nav-link').forEach(a=>{
      a.classList.toggle('active', a.getAttribute('href')===location.pathname);
    });
  };
  window.addEventListener('popstate', setActive);
  document.addEventListener('click', (e)=>{
    if(e.target.closest('a[data-link]')) queueMicrotask(setActive);
  });
  setActive();

  // 첫 화면
  const initial = ['/users','/statistics','/calendar'].includes(location.pathname) ? location.pathname : '/users';
  if(location.pathname !== initial) history.replaceState({},'',initial);
  renderRoute(initial);
}
boot();
