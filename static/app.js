const main = document.querySelector('#main');
const header = document.querySelector('#site-header');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const TZ = 'Asia/Tehran';
const panelHost = 'panel.civilab.ir';
const publicOnly = ['civilab.ir', '37.152.177.47'].includes(location.hostname);
const panelOnly = location.hostname === panelHost;
const publicRoutes = ['', 'home', 'journey', 'about'];
const loginHref = publicOnly ? 'https://' + panelHost + '/#login' : '#login';
const homeHref = panelOnly ? 'https://civilab.ir/' : '#home';
const number = new Intl.NumberFormat('fa-IR', {useGrouping: false});
const date = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {timeZone: TZ, day:'numeric', month:'long', year:'numeric'});
const time = new Intl.DateTimeFormat('fa-IR', {timeZone: TZ, hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const monthFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {timeZone:'UTC', month:'long', year:'numeric'});
const partsFormat = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {timeZone:'UTC', day:'numeric', month:'numeric'});
const civilFormat = new Intl.DateTimeFormat('en-CA-u-ca-gregory-nu-latn', {
  timeZone: TZ, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});
const tzDay = timestamp => civilFormat.formatToParts(timestamp).filter(p => ['year','month','day'].includes(p.type)).map(p => [p.type,p.value]);
const isoDay = timestamp => {
  const p = Object.fromEntries(tzDay(timestamp));
  return `${p.year}-${p.month}-${p.day}`;
};
const toCivil = seconds => {
  const p = Object.fromEntries(civilFormat.formatToParts(seconds * 1000).map(p => [p.type,p.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
const dayLabel = civil => date.format(Date.parse(civil + 'T12:00:00Z'));
const dateLabel = seconds => date.format(seconds * 1000) + '، ساعت ' + time.format(seconds * 1000);
const today = () => isoDay(Date.now());
const roles = {student:'دانشجو', professor:'استاد', ta:'دستیار آموزشی', site_admin:'مدیر سامانه'};
let user = null;
let renderId = 0;
let toastTimer;
let savedTheme;
try { savedTheme = localStorage.getItem('civilab-theme'); } catch {}
if (savedTheme === 'light') document.documentElement.dataset.theme = 'light';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const logo = `<img class="dark" src="/static/brand-dark.svg" alt="سیویلب" width="149" height="32">
  <img class="light" src="/static/brand-light.svg" alt="سیویلب" width="149" height="32">`;
const signedIn = () => Boolean(user);
const manages = () => user && ['site_admin','professor'].includes(user.role);
const reviews = () => user && user.role !== 'student';

async function api(url, data, signal) {
  const opts = {headers: {'X-CiviLab':'1'}, signal};
  if (data !== undefined) {
    opts.method = 'POST';
    opts.body = data;
    if (!(data instanceof FormData)) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(data);
    }
  }
  let response;
  try { response = await fetch('/api' + url, opts); }
  catch { throw new Error('ارتباط با سامانه برقرار نشد. دوباره امتحان کنید.'); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && user) {
      user = null;
      banner(result.error || 'برای ادامه دوباره وارد شوید.');
      go('login');
    }
    throw new Error(result.error || 'انجام درخواست ممکن نشد. دوباره امتحان کنید.');
  }
  return result;
}

function banner(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4200);
}

function headerView(route) {
  const theme = document.documentElement.dataset.theme;
  const themeButton = `<button class="icon-button" data-action="theme" aria-label="${theme === 'light' ? 'نمای تیره' : 'نمای روشن'}">${icon(theme === 'light' ? 'moon' : 'sun')}</button>`;
  const isPanel = signedIn() && !publicRoutes.includes(route);
  const items = isPanel
    ? [['dashboard','پیشخوان'],['homework','تمرین‌ها'],['resources','منابع'],['tai','TAI'], ...(manages() ? [['accounts','حساب‌های کاربری']] : [])]
    : ['login','password'].includes(route) ? [] : [['journey','مسیر یک تمرین'],['about','دربارهٔ سیویلب']];
  header.classList.toggle('panel-header', Boolean(isPanel));
  header.innerHTML = `<div class="shell header-inner">
    <div class="header-actions">
      ${user ? `${isPanel ? `<a class="icon-button" href="#password" aria-label="تغییر گذرواژه" title="تغییر گذرواژه">${icon('user')}</a>` : ''}
        <button class="button" data-action="logout">${icon('logout')} خروج</button>`
      : route !== 'login' ? `<a class="button" href="${loginHref}">${icon('lock')} ورود به پنل</a>` : ''}
      ${themeButton}
    </div>
    ${items.length ? `<nav class="nav" aria-label="${isPanel ? 'ناوبری پنل آموزشی' : 'ناوبری سایت'}">${items.map(([id,label]) => `<a href="#${id}" ${route === id || (isPanel && route.startsWith(id + '/')) ? 'class="active" aria-current="page"' : ''}>${label}</a>`).join('')}</nav>` : ''}
    <a class="brand" href="${isPanel ? '#dashboard' : homeHref}">${logo}</a>
  </div>`;
}

const modules = [
  {id:'homework', icon:'homework', title:'تمرین‌ها', description:'مهلت‌ها و ارسال پاسخ تمرین‌ها'},
  {id:'labs', icon:'lab', title:'آزمایشگاه تعاملی', description:'کار با مدل‌های آزمایشگاهی', disabled:true},
  {id:'resources', icon:'book', title:'منابع و جزوه‌ها', description:'یادداشت‌ها و فایل‌های آموزشی'},
  {id:'tai', icon:'tai', title:'TAI', description:'دستیار هوش مصنوعی'}
];

function tiles() {
  return `<div class="tiles dashboard-tiles">${modules.map(item => {
    const tag = item.disabled ? 'article' : 'a';
    return `<${tag} class="tile ${item.disabled ? 'disabled' : ''}" ${item.disabled ? '' : `href="${'#' + item.id}"`}>
      <span class="tile-icon">${icon(item.icon)}</span>
      ${item.disabled ? '<span class="badge">به‌زودی</span>' : `<span class="end-icon">${icon('up')}</span>`}
      <h3>${item.title}</h3><p>${item.description}</p>
    </${tag}>`;
  }).join('')}</div>`;
}

function studentJourney() {
  return `<section class="student-journey" id="journey" aria-labelledby="journey-title">
    <div class="journey-intro">
      <div>
        <p class="kicker"><i class="diamond"></i> مسیر دانشجو در سیویلب</p>
        <h2 id="journey-title">یک تمرین، از صورت‌مسئله تا تحویل</h2>
      </div>
      <p>فرض کن استاد تمرین تحلیل سازه‌ها را در پنل گذاشته است. باید صورت‌مسئله را ببینی، راه‌حل را پیدا کنی و پاسخ را تا موعد مقرر بفرستی.</p>
    </div>
    <ol class="journey-steps" role="list">
      <li class="journey-step">
        <div class="journey-visual" aria-hidden="true">
          <div class="journey-sample">
            <div class="journey-sample-top"><span class="journey-icon">${icon('homework')}</span><strong>تمرین تحلیل سازه‌ها</strong></div>
            <div class="journey-sample-detail">${icon('file')} صورت تمرین</div>
            <div class="journey-sample-detail">${icon('calendar')} مهلت تحویل</div>
          </div>
        </div>
        <div class="journey-copy">
          <h3><span aria-hidden="true">۱</span> می‌بینی چه کاری در پیش داری</h3>
          <p>در پنل، صورت تمرین را باز می‌کنی و مهلت تحویل را در تقویم می‌بینی. حالا می‌دانی چه چیزی را باید آماده کنی و چقدر وقت داری.</p>
        </div>
      </li>
      <li class="journey-step">
        <div class="journey-visual" aria-hidden="true">
          <div class="journey-sample">
            <div class="journey-sample-top"><span class="journey-icon">${icon('tai')}</span><strong>پرسش از TAI</strong></div>
            <span class="journey-question">علامت لنگر در این شکل را چطور تعیین کنم؟</span>
            <div class="journey-sample-detail">${icon('book')} مرور جزوهٔ درس</div>
          </div>
        </div>
        <div class="journey-copy">
          <h3><span aria-hidden="true">۲</span> وقتی گیر می‌کنی، کمک می‌گیری</h3>
          <p>وسط حل، علامت لنگر برایت مبهم می‌شود. از پنل به جزوهٔ درس برمی‌گردی یا همان سؤال مشخص را از TAI می‌پرسی و دوباره سراغ راه‌حلت می‌روی.</p>
        </div>
      </li>
      <li class="journey-step">
        <div class="journey-visual" aria-hidden="true">
          <div class="journey-sample">
            <div class="journey-sample-top"><span class="journey-icon">${icon('file')}</span><strong>پاسخ تمرین</strong></div>
            <span class="journey-status">${icon('check')} ارسال شده</span>
            <div class="journey-sample-detail">${icon('upload')} جایگزینی فایل تا پایان مهلت</div>
          </div>
        </div>
        <div class="journey-copy">
          <h3><span aria-hidden="true">۳</span> پاسخ را تحویل می‌دهی</h3>
          <p>فایل پاسخ را بارگذاری می‌کنی و وضعیت «ارسال شده» را می‌بینی. اگر پیش از پایان مهلت چیزی را اصلاح کردی، می‌توانی فایل تازه را جایگزین کنی.</p>
        </div>
      </li>
    </ol>
    <div class="journey-close">
      <p>برای دیدن تمرین‌ها و منابع درس، با شمارهٔ دانشجویی و گذرواژهٔ سیویلب وارد پنل شو.</p>
      <a class="button primary" href="${loginHref}">ورود به پنل آموزشی ${icon('arrow')}</a>
    </div>
  </section>`;
}

function landing() {
  return `<section class="hero">
    <div class="hero-copy">
      <h1>سامانه تعاملی دروس <span>مهندسی عمران</span></h1>
      <p>سیویلب کمک می‌کند تمرین‌هایت را پیگیری کنی، برای فهم بخش‌های دشوار درس کمک بگیری و پاسخ‌هایت را به‌موقع تحویل بدهی.</p>
      <div class="actions"><a class="button primary" href="${loginHref}">ورود به پنل آموزشی ${icon('arrow')}</a><a class="button" href="#journey">سیویلب چطور کمک می‌کند؟ ${icon('down')}</a></div>
      <div class="access">${icon('lock')} ورود دانشجویی فعلاً ویژهٔ دانشگاه صنعتی شریف است.</div>
    </div>
    <div class="hero-figure" aria-hidden="true">
      <div class="hero-visual">
        <img class="dark" src="/static/symbol-dark.svg" alt="" width="240" height="240">
        <img class="light" src="/static/symbol-light.svg" alt="" width="240" height="240">
      </div>
    </div>
  </section>
  ${studentJourney()}`;
}

const authMark = `<div class="auth-mark" aria-hidden="true">
  <img class="dark" src="/static/symbol-dark.svg" width="53" height="53" alt="">
  <img class="light" src="/static/symbol-light.svg" width="53" height="53" alt="">
</div>`;

function passwordField({id, name, label, autocomplete, hint = ''}) {
  return `<div class="password-field">
    <label for="${id}">${label}</label>
    <div class="password-input">
      <input id="${id}" type="password" name="${name}" required maxlength="128" dir="ltr"
        autocomplete="${autocomplete}" ${hint ? `aria-describedby="${hint}"` : ''}>
      <button class="password-visibility" type="button" data-action="password-visibility" aria-controls="${id}"
        aria-label="نمایش ${label}" aria-pressed="false">${icon('eye')}</button>
    </div>
  </div>`;
}

function loginView() {
  return `<div class="login-layout">
    <section class="panel login-panel" aria-labelledby="login-title">
      <div class="auth-heading">${authMark}<h1 id="login-title">ورود به پنل سیویلب</h1></div>
      <form class="form" id="login-form">
        <label>دانشگاه<select name="university" required><option value="sharif">دانشگاه صنعتی شریف</option></select></label>
        <label>شمارهٔ دانشجویی یا نام کاربری<input name="username" maxlength="64" required autocomplete="username" dir="ltr" autocapitalize="none" spellcheck="false"></label>
        ${passwordField({id:'login-password',name:'password',label:'گذرواژه',autocomplete:'current-password'})}
        <p class="error" role="alert"></p>
        <button class="button primary" type="submit">ورود ${icon('arrow')}</button>
      </form>
      <a class="text-link auth-home" href="${homeHref}">${icon('next')} صفحهٔ اصلی سیویلب</a>
    </section>
  </div>`;
}

function passwordView() {
  return `<div class="login-layout"><section class="panel login-panel" aria-labelledby="password-title">
    ${back('dashboard','پیشخوان')}
    <div class="auth-heading"><h1 id="password-title">تغییر گذرواژه</h1></div>
    <form class="form" id="password-form" novalidate>
      <input type="hidden" name="username" value="${esc(user.username)}" autocomplete="username">
      ${passwordField({id:'current-password',name:'current',label:'گذرواژهٔ فعلی',autocomplete:'current-password'})}
      ${passwordField({id:'new-password',name:'password',label:'گذرواژهٔ جدید',autocomplete:'new-password',hint:'password-hint'})}
      <p id="password-hint" class="hint">گذرواژهٔ جدید باید دست‌کم ۱۲ نویسه داشته باشد.</p>
      ${passwordField({id:'confirm-password',name:'confirm',label:'تکرار گذرواژهٔ جدید',autocomplete:'new-password'})}
      <p class="error" role="alert"></p>
      <button type="submit" class="button primary">ذخیرهٔ گذرواژه ${icon('arrow')}</button>
    </form>
  </section></div>`;
}

function mountPassword() {
  const form = document.querySelector('#password-form');
  form.addEventListener('input', event => event.target.removeAttribute('aria-invalid'));
  bindForm(form, async data => {
    const current = form.elements.current;
    const password = form.elements.password;
    const confirm = form.elements.confirm;
    const reject = (field, message) => {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      throw new Error(message);
    };
    if (current && !current.value) reject(current, 'گذرواژهٔ فعلی را وارد کنید.');
    if ([...password.value].length < 12 || [...password.value].length > 128) {
      reject(password, 'گذرواژهٔ جدید باید بین ۱۲ تا ۱۲۸ نویسه باشد.');
    }
    if (confirm.value !== password.value) reject(confirm, 'تکرار گذرواژه با گذرواژهٔ جدید یکسان نیست.');
    if (current?.value === password.value) reject(password, 'گذرواژهٔ جدید باید با گذرواژهٔ فعلی فرق داشته باشد.');
    const {user: updated} = await api('/password', {current:data.get('current'), password:data.get('password')});
    user = updated;
    form.reset();
    banner('گذرواژه ذخیره شد.');
    go('dashboard');
  });
}

function dashboard() {
  const dateText = date.format(Date.now());
  return `<div class="workspace dashboard">
    <section class="dashboard-heading">
      <div><div class="kicker"><i class="diamond"></i> پنل آموزشی <span aria-hidden="true">·</span> ${roles[user.role]}</div>
      <h1>سلام، ${esc(user.name)}</h1></div>
      <span class="dashboard-date">${icon('calendar')} ${dateText}</span>
    </section>
    ${tiles()}
  </div>`;
}

const back = (href,label) => `<a class="text-link breadcrumb" href="#${href}">${icon('next')} ${label}</a>`;
const download = (url,label) => `<a class="button" href="/api${url}" download>${icon('download')} ${label}</a>`;
const status = item => item.submitted_at ? '<span class="badge good">ارسال شده</span>'
  : item.deadline * 1000 > Date.now() ? '<span class="badge">مهلت دارد</span>' : '<span class="badge">مهلت تمام شده</span>';
const empty = label => `<p class="empty">${label}</p>`;
const heading = (title, description = '', action = '') => `<div class="page-top"><div><h1>${title}</h1>${description ? `<p>${description}</p>` : ''}</div>${action}</div>`;

function homeworkView(items) {
  return `<div class="workspace">${back('dashboard','پیشخوان')}
    ${heading('تمرین‌ها','صورت تمرین‌ها، مهلت تحویل و پاسخ‌های ارسالی.',
      manages() ? `<button class="button primary" data-action="new-homework">${icon('plus')} تمرین تازه</button>` : '')}
    <div class="split">
      <section class="panel"><h2>فهرست تمرین‌ها</h2><div class="list">
        ${items.map(item => `<a class="row" href="#homework/${item.id}"><div><strong>${esc(item.title)}</strong><small>${dateLabel(item.deadline)}</small></div>${status(item)}</a>`).join('') || empty('هنوز تمرینی ثبت نشده است.')}
      </div></section>
      <section class="panel"><h2 class="inline">${icon('calendar')} تقویم تحویل تمرین‌ها</h2><div id="homework-calendar"></div><div class="calendar-events" id="calendar-events"></div></section>
    </div></div>`;
}

function detailView(item) {
  const submission = item.submissions[0];
  const open = item.deadline * 1000 > Date.now();
  return `<div class="workspace">${back('homework','تمرین‌ها')}
    ${heading(esc(item.title), 'مهلت تحویل: ' + dateLabel(item.deadline) + ' به وقت تهران',
      manages() ? '<button class="button" data-action="edit-homework">ویرایش تمرین</button>' : '')}
    <section class="panel"><h2>صورت تمرین</h2><p class="readable">${esc(item.description)}</p>
      ${item.file_id ? download('/homework/' + item.id + '/file','دریافت فایل صورت تمرین') : ''}
    </section>
    <section class="panel">
      ${reviews() ? `<div class="section-title"><h2>پاسخ‌های دانشجویان · ${number.format(item.submissions.length)}</h2>
      ${item.submissions.length ? download('/homework/' + item.id + '/zip', 'دریافت همه (ZIP)') : ''}</div>
        <div class="list">${item.submissions.map(s => `<div class="row"><div><strong>${esc(s.name)} · <bdi dir="ltr">${esc(s.username)}</bdi></strong><small><bdi>${esc(s.file_name)}</bdi> · ${dateLabel(s.submitted_at)}</small></div>
          ${download('/homework/' + item.id + '/submission/' + s.student_id, 'دریافت')}</div>`).join('') || empty('هنوز پاسخی برای این تمرین دریافت نشده است.')}</div>`
      : `<h2>پاسخ شما</h2>
        ${submission ? `<div class="row"><div><strong><bdi>${esc(submission.file_name)}</bdi></strong><small>ارسال‌شده در ${dateLabel(submission.submitted_at)}</small></div>${download('/homework/' + item.id + '/submission/' + submission.student_id, 'دریافت')}</div>` : ''}
        ${open ? `<form class="form" id="submit-form"><label>${submission ? 'فایل جایگزین' : 'فایل پاسخ'}<input type="file" name="file" required></label>
          <p class="hint">یک فایل، حداکثر ۲۰ مگابایت. تا پایان مهلت می‌توانید فایل را جایگزین کنید.</p>
          <p class="error" role="alert"></p><div class="actions"><button class="button primary" type="submit">${icon('upload')} ${submission ? 'جایگزینی فایل' : 'ارسال پاسخ'}</button></div></form>`
        : empty('مهلت ارسال پاسخ این تمرین تمام شده است.')}`}</section></div>`;
}

function resourcesView(items) {
  return `<div class="workspace">${back('dashboard','پیشخوان')}
    ${heading('منابع و جزوه‌ها','یادداشت‌ها و فایل‌های آموزشی درس.',
      manages() ? `<button class="button primary" data-action="new-resource">${icon('upload')} بارگذاری منبع</button>` : '')}
    <section class="panel"><div class="list">${items.map(item => `<article class="row">
      <div><strong>${esc(item.title)}</strong>
      ${item.description ? `<p class="muted">${esc(item.description)}</p>` : ''}
      <small><bdi>${esc(item.file_name)}</bdi> · ${date.format(item.created_at * 1000)}</small></div>
      ${download('/resources/' + item.id + '/file', 'دریافت PDF')}
    </article>`).join('') || empty('هنوز منبعی بارگذاری نشده است.')}</div></section></div>`;
}

function accountsView(items) {
  return `<div class="workspace">${back('dashboard','پیشخوان')}
    ${heading('حساب‌های کاربری', user.role === 'site_admin' ? 'ثبت دانشجو و دستیار آموزشی و بازنشانی گذرواژه.' : 'ثبت دانشجویان شریف و بازنشانی گذرواژهٔ آن‌ها.',
      `<button class="button primary" data-action="new-account">${icon('plus')} ساخت حساب</button>`)}
    <section class="panel"><div class="list">${items.map(item => `<div class="row"><div><strong>${esc(item.name)}</strong>
      <small>${roles[item.role]} · <bdi dir="ltr">${esc(item.username)}</bdi></small></div>
      <button class="button" data-action="reset-account" data-id="${item.id}">بازنشانی گذرواژه</button></div>`).join('') || empty('هنوز حسابی در این فهرست ثبت نشده است.')}</div></section></div>`;
}

const dollar = amount => new Intl.NumberFormat('fa-IR', {minimumFractionDigits:2, maximumFractionDigits:6}).format(amount / 1e9) + ' دلار';
const usdInput = amount => (amount / 1e9).toFixed(3).replace(/\.?0+$/, '') || '0';
const quotaPeriod = usage => usage.period === 'daily' ? 'امروز' : 'کل دوره';
const examples = [
  'چرا خاک را روی الک شماره ۲۰۰ می‌شویند؟',
  'تصحیح منیسک در آزمایش هیدرومتر چیست؟',
  'کد پایتون برای محاسبهٔ خیز تیر ساده بنویس.',
  'تفاوت خمش و برش در تیر چیست؟',
  'How does a stormwater detention basin work?'
];

function taiQuota(quota) {
  return `<span>${quotaPeriod(quota)}</span><strong>${dollar(quota.spent)} <small>از ${dollar(quota.cap)}</small></strong>
    ${quota.reserved ? `<small>در انتظار محاسبه: ${dollar(quota.reserved)}</small>` : ''}`;
}

const engineeringRun = /([\p{Script=Latin}\p{Script=Greek}\p{N}][\p{Script=Latin}\p{Script=Greek}\p{N}\p{M}]*(?:(?:[’']|[ \t]+|[ \t]*[.,:/=+−×^·–—-][ \t]*)[\p{Script=Latin}\p{Script=Greek}\p{N}][\p{Script=Latin}\p{Script=Greek}\p{N}\p{M}]*)*[°%]?)/u;
const displayTex = /(\\\[[\s\S]{1,650}?\\\]|\$\$[\s\S]{1,650}?\$\$)/u;
const inlineTex = /(\\\([^\n]{1,400}?\\\)|(?<!\$)\$(?!\$)[^$\n]{1,400}\$(?!\$))/u;
let mathLibrary;

function mathMarkup(piece, display) {
  const size = display || piece.startsWith('\\(') ? 2 : 1;
  const formula = piece.slice(size, -size).trim();
  if (size === 1 && /^\d[\d.,\s]*$/.test(formula)) return esc(piece);
  const element = display ? 'div' : 'span';
  return `<${element} class="tai-equation${display ? ' equation-display' : ''}" dir="ltr">${esc(formula)}</${element}>`;
}

async function renderTaiMath(container, beforeLayout) {
  const formulas = container.querySelectorAll('.tai-equation:not([data-rendered])');
  if (!formulas.length) return;
  mathLibrary ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/static/katex-0.19.1.min.js';
    script.onload = () => resolve(window.katex);
    script.onerror = reject;
    document.head.append(script);
  });
  let renderer;
  try { renderer = await mathLibrary; } catch { mathLibrary = undefined; return; }
  const afterLayout = beforeLayout?.();
  for (const formula of formulas) {
    if (!formula.isConnected || formula.dataset.rendered) continue;
    const source = formula.textContent;
    formula.dataset.rendered = '1';
    try {
      renderer.render(source, formula, {
        output:'mathml', displayMode:formula.classList.contains('equation-display'),
        trust:false, maxExpand:50, maxSize:8, throwOnError:true
      });
    } catch { formula.textContent = source; }
  }
  afterLayout?.();
}

function taiLanguage(value) {
  const latin = value.match(/\p{Script=Latin}+/gu)?.length || 0;
  const arabic = (value.match(/\p{Script=Arabic}+/gu) || []).filter(word => /\p{L}/u.test(word)).length;
  return latin || arabic ? (latin > arabic ? 'en' : 'fa') : null;
}

function taiText(text) {
  const blocks = String(text ?? '').split(displayTex);
  const prose = blocks.filter((_, index) => index % 2 === 0)
    .flatMap(block => block.split(inlineTex).filter((_, index) => index % 2 === 0)).join(' ');
  const fallback = taiLanguage(prose) || 'fa';
  return blocks.map((block, index) => {
    if (index % 2) return mathMarkup(block, true);
    return block.trim().split(/\r?\n/).map(line => {
      if (!line.trim()) return block.trim() ? '<span class="tai-text-break" aria-hidden="true"></span>' : '';
      const segments = line.split(inlineTex);
      const lang = taiLanguage(segments.filter((_, i) => i % 2 === 0).join(' ')) || fallback;
      const isEnglish = lang === 'en';
      const content = segments.map((segment, i) => {
        if (i % 2) return mathMarkup(segment, false);
        if (isEnglish) return esc(segment);
        return segment.split(engineeringRun).map((part, pos) =>
          pos % 2 ? `<bdi dir="ltr">${esc(part)}</bdi>` : esc(part)
        ).join('');
      }).join('');
      return `<p class="tai-text-line" lang="${lang}" dir="${isEnglish ? 'ltr' : 'rtl'}">${content}</p>`;
    }).join('');
  }).join('');
}

function taiCode(block) {
  if (!block) return '';
  const names = {python:'Python', matlab:'MATLAB', octave:'Octave', r:'R', julia:'Julia', javascript:'JavaScript', excel:'Excel'};
  return `<div class="tai-code">
    <div class="tai-code-heading"><div><strong><bdi dir="auto">${esc(block.title)}</bdi></strong>
      <span class="badge" dir="ltr">${names[block.language] || ''}</span></div>
      <button class="button" type="button" data-action="copy-snippet">کپی کد</button></div>
    <pre dir="ltr" tabindex="0"><code>${esc(block.source)}</code></pre>
  </div>`;
}

function taiAccuracy(answer) {
  return taiLanguage(answer) === 'en'
    ? '<small class="tai-accuracy" lang="en" dir="ltr">TAI can make mistakes.</small>'
    : '<small class="tai-accuracy" lang="fa" dir="rtl"><bdi dir="ltr">TAI</bdi> ممکن است اشتباه کند</small>';
}

function taiQuestion(question) {
  return `<div class="tai-question"><span>شما</span>${taiText(question)}</div>`;
}

function taiRetry(label, attributes) {
  return `<button class="button tai-retry" type="button" ${attributes}>${icon('refresh')} ${label}</button>`;
}

function taiWaiting() {
  return `<div class="tai-reply tai-reply-enter"><span class="tile-icon">${icon('tai')}</span>
    <div class="tai-pending" role="status"><span class="thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span>
    TAI در حال آماده‌کردن پاسخ است…</div></div>`;
}

function taiTurn(turn) {
  const sources = turn.sources.length ? `<details class="tai-citations"><summary>منابعی که به آن‌ها رجوع کردم</summary>
    <ul>${turn.sources.map(source => `<li><strong>${esc(source.title)} · ${esc(source.locator)}</strong>
      <blockquote>${taiText(source.quote)}</blockquote></li>`).join('')}</ul></details>` : '';
  return `<article class="tai-turn" data-slot="${turn.slot ?? turn.id}">
    ${taiQuestion(turn.question)}
    <div class="tai-reply"><span class="tile-icon">${icon('tai')}</span><div class="tai-answer">
      <strong>TAI</strong>${taiText(turn.answer)}${taiCode(turn.code)}
      ${sources}
      ${turn.status === 'general' ? '<small class="tai-provenance">دانش عمومی مهندسی</small>' : ''}
      <div class="tai-votes" role="group" aria-label="گزینه‌های پاسخ">
        ${!['error','stopped'].includes(turn.status) ? `<button type="button" class="icon-button" data-vote="1" data-turn="${turn.id}" aria-pressed="${turn.vote === 1}" title="پاسخ مفید بود" aria-label="پاسخ مفید بود">${icon('like')}</button>
        <button type="button" class="icon-button" data-vote="-1" data-turn="${turn.id}" aria-pressed="${turn.vote === -1}" title="پاسخ مفید نبود" aria-label="پاسخ مفید نبود">${icon('dislike')}</button>` : ''}
        ${!['refused','identity'].includes(turn.status)
          ? taiRetry(['error','stopped'].includes(turn.status) ? 'تلاش دوباره' : 'پاسخ دوباره', `data-retry="${turn.id}"`) : ''}
      </div>
      ${taiAccuracy(turn.answer)}
    </div></div>
  </article>`;
}

function taiConversations(data) {
  const active = data.chats.map(chat => {
    const current = chat.id === data.chat?.id;
    return `<li class="tai-conversation">
      <a href="#tai/${chat.id}" class="tai-conversation-link" ${current ? 'aria-current="page"' : ''}>
        <bdi dir="auto" title="${esc(chat.title)}">${esc(chat.title)}</bdi></a>
      <button class="icon-button" type="button" data-chat-action="rename" data-id="${chat.id}" aria-label="ویرایش عنوان" title="ویرایش عنوان">${icon('edit')}</button>
      <button class="icon-button" type="button" data-chat-action="archive" data-id="${chat.id}" aria-label="بایگانی گفت‌وگو" title="بایگانی گفت‌وگو">${icon('archive')}</button>
    </li>`;
  }).join('');
  return `<ul class="tai-conversation-list" aria-label="گفت‌وگوهای ذخیره‌شده">${active ||
    '<li class="hint">هنوز گفت‌وگویی ذخیره نشده است.</li>'}</ul>
    ${data.archived.length ? `<details class="tai-archive"><summary>بایگانی · ${number.format(data.archived.length)}</summary>
      <ul class="tai-conversation-list">${data.archived.map(chat => `<li class="tai-conversation">
        <bdi dir="auto">${esc(chat.title)}</bdi>
        <button class="button" type="button" data-chat-action="restore" data-id="${chat.id}">بازگردانی</button></li>`).join('')}</ul></details>` : ''}`;
}

function taiView(data) {
  return `<div class="workspace tai-workspace">${back('dashboard','پیشخوان')}
    <div class="tai-layout">
      <aside class="panel tai-conversations" aria-label="مدیریت گفت‌وگوها">
        <button class="button tai-new-chat" type="button" data-chat-action="new">${icon('plus')} گفت‌وگوی تازه</button>
        <details id="tai-chat-history">
          <summary>گفت‌وگوهای من</summary>
          <div id="tai-chat-list">${taiConversations(data)}</div>
        </details>
      </aside>
      <section class="panel tai-chat" aria-labelledby="tai-title">
        <header class="tai-heading">
          <div class="inline"><span class="tile-icon">${icon('tai')}</span>
            <div><h1 id="tai-title"><bdi lang="en">TAI</bdi></h1><p>دستیار هوش مصنوعی</p></div></div>
          <span class="badge ${data.configured ? 'good' : ''}">${data.configured ? 'آمادهٔ گفت‌وگو' : 'در انتظار اتصال'}</span>
        </header>
        <p class="tai-current-chat"><bdi id="tai-chat-title" dir="auto">${esc(data.chat?.title || 'گفت‌وگوی تازه')}</bdi></p>
        <div class="tai-log-wrap">
          <div class="tai-timeline" id="tai-timeline" role="log" aria-live="polite" tabindex="0">
          ${data.turns.length ? data.turns.map(taiTurn).join('') : `<div class="tai-intro" id="tai-intro">
            <span class="tile-icon">${icon('tai')}</span><h2>از TAI بپرس</h2>
            <p>دربارهٔ مهندسی عمران، آزمایش‌های درس یا موضوعات مرتبط، به فارسی یا انگلیسی بپرس. اگر TAI از منابع سیویلب استفاده کند، آن‌ها را کنار پاسخ می‌بینی.</p>
            <div class="tai-examples">${examples.map((example, i) => `<button class="button" type="button" data-example="${i}"><bdi dir="auto">${esc(example)}</bdi> ${icon('up')}</button>`).join('')}</div>
          </div>`}
          </div>
          <button type="button" class="icon-button tai-latest" title="رفتن به آخرین پیام"
            aria-label="رفتن به آخرین پیام" hidden>${icon('down')}</button>
        </div>
        <form class="form tai-form" id="tai-form">
          <label for="tai-question">پرسش شما</label>
          <div class="tai-composer"><textarea id="tai-question" name="question" dir="auto" maxlength="720" rows="2" required placeholder="مثلاً چرا در آزمایش هیدرومتر دمای آب مهم است؟"></textarea>
          <button type="submit" class="button primary">${icon('arrow')} ارسال</button></div>
          <p class="error" role="alert"></p>
          <div class="tai-form-note"><small class="hint">پرسشت و بخش‌های مرتبط منابع برای پاسخ‌گویی به سرویس هوش مصنوعی ارسال می‌شوند. اطلاعات شخصی در پرسش ننویسید.</small><a class="tai-help-link" href="#tai/help">راهنما و پشتیبانی</a></div>
        </form>
      </section>
      <aside class="tai-sidebar">
        <section class="panel"><h2>مصرف TAI</h2><div class="tai-quota" id="tai-quota">${taiQuota(data.usage)}</div>
          <p class="hint">${data.usage.period === 'daily' ? 'سهمیهٔ روزانه به وقت تهران تازه می‌شود.' : 'سهمیه برای کل دوره محاسبه می‌شود.'}</p>
        </section>
        <section class="panel"><h2>دربارهٔ TAI</h2><p class="muted">TAI به پرسش‌های عمرانی و موضوعات نزدیک به آن پاسخ می‌دهد. پاسخِ برگرفته از منابع سیویلب همراه با ارجاع نمایش داده می‌شود.</p>
          ${manages() ? `<a class="button tai-side-link" href="#tai/sources">${icon('book')} منابع TAI</a>` : ''}
          ${user.role === 'site_admin' ? `<a class="button tai-side-link" href="#tai/admin">${icon('grid')} مصرف و بازخوردها</a>` : ''}
        </section>
      </aside>
    </div></div>`;
}

function taiHelp() {
  return `<div class="workspace">${back('tai','گفت‌وگو با TAI')}
    <section class="panel center-panel tai-help">
      ${heading('راهنما و پشتیبانی TAI')}
      <details><summary>اگر پرسش عمرانی‌ام رد شد چه کار کنم؟</summary>
        <p>موضوع عمرانی یا ارتباط پرسشت با مهندسی عمران را روشن‌تر بنویس. پرسش را به فارسی یا انگلیسی، بدون نویسه‌های نامرتبط، دوباره بفرست.</p>
      </details>
      <details><summary>اگر پاسخ نادرست بود چه کار کنم؟</summary>
        <p>اگر پاسخت منبع دارد، بخش «منابعی که به آن‌ها رجوع کردم» را باز کن و متن را بررسی کن. با دکمهٔ «پاسخ مفید نبود» می‌توانی نظر خودت را ثبت کنی.</p>
      </details>
      <details><summary>تماس با پشتیبانی</summary>
        <p>اگر مشکل حل نشد، در تلگرام یا بله به پشتیبانی پیام بده.</p>
        <div class="tai-support-links">
          <a class="button tai-support-channel" href="https://t.me/ArshaNiksa" target="_blank" rel="noopener noreferrer">
            <img src="/static/support-telegram.svg" alt="" width="32" height="32">
            <span>تلگرام <bdi dir="ltr">@ArshaNiksa</bdi></span>
          </a>
          <a class="button tai-support-channel" href="https://ble.ir/ArshaNiksaEdu" target="_blank" rel="noopener noreferrer">
            <img src="/static/support-bale.png" alt="" width="32" height="32">
            <span>بله <bdi dir="ltr">@ArshaNiksaEdu</bdi></span>
          </a>
        </div>
        <p class="hint">گذرواژه‌ات را در پیام ننویس.</p>
      </details>
    </section></div>`;
}

function mountTai(data) {
  const form = document.querySelector('#tai-form');
  const log = document.querySelector('#tai-timeline');
  const conversations = document.querySelector('.tai-conversations');
  const list = conversations.querySelector('#tai-chat-list');
  const historyPanel = conversations.querySelector('#tai-chat-history');
  const title = document.querySelector('#tai-chat-title');
  historyPanel.open = window.matchMedia('(min-width: 761px)').matches;
  const refreshList = () => {
    const archiveOpen = list.querySelector('.tai-archive')?.open;
    list.innerHTML = taiConversations(data);
    if (archiveOpen && list.querySelector('.tai-archive')) list.querySelector('.tai-archive').open = true;
  };

  conversations.addEventListener('click', async event => {
    const button = event.target.closest('[data-chat-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.chatAction;
    const id = Number(button.dataset.id);
    const chat = [...data.chats, ...data.archived].find(item => item.id === id);
    if (action === 'rename' && chat) {
      const edit = openDialog('ویرایش عنوان گفت‌وگو', `<form class="form"><label>عنوان
        <input name="title" dir="auto" maxlength="70" value="${esc(chat.title)}" required></label>
        ${formEnd('ذخیرهٔ عنوان')}</form>`);
      edit.elements.title.select();
      bindForm(edit, async fields => {
        const updated = await api('/tai/chats/' + id + '/title', {title:fields.get('title')});
        chat.title = updated.title;
        if (data.chat?.id === id) title.textContent = updated.title;
        refreshList();
        dialog.close();
        list.querySelector('[data-chat-action="rename"][data-id="' + id + '"]')?.focus();
      });
      return;
    }
    button.disabled = true;
    try {
      if (action === 'new') {
        const created = await api('/tai/chats', {});
        if (conversations.isConnected) go('tai/' + created.id);
      } else if (chat && (action === 'archive' || action === 'restore')) {
        const archived = action === 'archive';
        const updated = await api('/tai/chats/' + id + '/archive', {archived});
        if (!conversations.isConnected) return;
        if (archived) {
          data.chats = data.chats.filter(item => item.id !== id);
          data.archived.unshift({...chat, ...updated});
          if (data.chat?.id === id) {
            if (location.hash === '#tai') await render();
            else go('tai');
          } else refreshList();
          banner('گفت‌وگو به بایگانی رفت.');
        } else {
          go('tai/' + id);
          banner('گفت‌وگو بازگردانی شد.');
        }
      }
    } catch (error) {
      banner(error.message);
    } finally {
      button.disabled = false;
    }
  });
  const composer = form.elements.question;
  const submit = form.querySelector('button[type=submit]');
  const requests = new WeakMap();
  const latest = document.querySelector('.tai-latest');
  let active;
  const nearLatest = () => log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  const updateLatest = () => { latest.hidden = nearLatest(); };
  const scrollBottom = () => {
    log.scrollTop = log.scrollHeight;
    updateLatest();
  };
  const preserveScroll = () => {
    const follow = nearLatest();
    return () => { if (follow) scrollBottom(); else updateLatest(); };
  };
  log.addEventListener('scroll', updateLatest, {passive:true});
  latest.addEventListener('click', () => {
    log.focus({preventScroll:true});
    scrollBottom();
  });

  function showSend() {
    active = null;
    submit.type = 'submit';
    submit.disabled = false;
    submit.innerHTML = icon('arrow') + ' ارسال';
  }

  function showReply(turn, article) {
    const restoreScroll = preserveScroll();
    if (turn.chat) {
      data.chat = turn.chat;
      if (!turn.chat.archived_at) {
        data.chats = [turn.chat, ...data.chats.filter(chat => chat.id !== turn.chat.id)];
        window.history.replaceState(null, '', '#tai/' + turn.chat.id);
      }
      title.textContent = turn.chat.title;
      refreshList();
    }
    const template = document.createElement('template');
    template.innerHTML = taiTurn(turn);
    const reply = template.content.querySelector('.tai-reply');
    reply.classList.add('tai-reply-enter');
    article.querySelector('.tai-reply').replaceWith(reply);
    article.dataset.slot = turn.slot ?? turn.id;
    restoreScroll();
    void renderTaiMath(article, preserveScroll);
    document.querySelector('#tai-quota').innerHTML = taiQuota(turn.usage);
  }

  async function send(question, article, payload) {
    const chatHash = location.hash;
    if (active || (chatHash !== '#tai' && chatHash !== '#tai/' + data.chat?.id)) return;
    const controller = new AbortController();
    const restoreScroll = article ? preserveScroll() : scrollBottom;
    const refocusRetry = Boolean(article && document.activeElement?.closest('.tai-turn') === article);
    if (article) {
      article.querySelector('.tai-reply').outerHTML = taiWaiting();
    } else {
      log.querySelector('#tai-intro')?.remove();
      log.insertAdjacentHTML('beforeend', `<article class="tai-turn tai-turn-enter">${taiQuestion(question)}${taiWaiting()}</article>`);
      article = log.lastElementChild;
      composer.value = '';
      composer.focus({preventScroll:true});
    }
    const operation = {article, payload, controller, chatHash};
    active = operation;
    submit.type = 'button';
    submit.innerHTML = icon('stop') + ' توقف';
    restoreScroll();
    try {
      const turn = await api('/tai/ask', payload, controller.signal);
      if (active !== operation || !form.isConnected || location.hash !== chatHash) return;
      showReply(turn, article);
      if (refocusRetry && document.activeElement === document.body) {
        article.querySelector('[data-retry]')?.focus({preventScroll:true});
      }
    } catch (error) {
      if (active !== operation || !article.isConnected || location.hash !== chatHash) return;
      const restore = preserveScroll();
      article.querySelector('.tai-reply').outerHTML = `<div class="tai-reply tai-reply-enter">
        <span class="tile-icon">${icon('tai')}</span><div class="tai-answer"><strong>TAI</strong>
        <p role="status">${esc(error.message)}</p>${taiRetry('تلاش دوباره', 'data-repeat')}
        ${taiAccuracy(error.message)}</div></div>`;
      requests.set(article, {question, payload});
      restore();
    } finally {
      if (active === operation) showSend();
    }
  }

  submit.addEventListener('click', async event => {
    if (!active) return;
    event.preventDefault();
    const operation = active;
    submit.disabled = true;
    try {
      const {turn} = await api('/tai/stop', {request_id:operation.payload.request_id});
      if (active !== operation || !form.isConnected || location.hash !== operation.chatHash) return;
      if (turn) {
        operation.controller.abort();
        showReply(turn, operation.article);
        showSend();
      }
    } catch (error) {
      if (active === operation) banner(error.message);
    } finally {
      if (active === operation) submit.disabled = false;
    }
  });

  if (data.turns.length) {
    scrollBottom();
    void renderTaiMath(log, preserveScroll);
  } else updateLatest();
  log.addEventListener('click', async event => {
    const example = event.target.closest('[data-example]');
    if (example) {
      form.elements.question.value = examples[Number(example.dataset.example)];
      form.elements.question.focus();
      return;
    }
    const retry = event.target.closest('[data-retry], [data-repeat]');
    if (retry) {
      const article = retry.closest('.tai-turn');
      if (retry.hasAttribute('data-repeat')) {
        const previous = requests.get(article);
        if (previous) void send(previous.question, article, previous.payload);
      } else {
        void send('', article, {retry_id:Number(retry.dataset.retry), chat_id:data.chat.id, request_id:crypto.randomUUID()});
      }
      return;
    }
    const button = event.target.closest('[data-vote]');
    if (!button || button.disabled) return;
    const siblings = [...button.closest('.tai-votes').querySelectorAll('button')];
    const value = Number(button.dataset.vote);
    for (const control of siblings) control.disabled = true;
    try {
      const result = await api('/tai/feedback/' + button.dataset.turn, {
        vote: button.getAttribute('aria-pressed') === 'true' ? 0 : value
      });
      for (const control of siblings) control.setAttribute('aria-pressed', Number(control.dataset.vote) === result.vote);
      banner(result.vote ? 'بازخوردت ثبت شد.' : 'بازخورد برداشته شد.');
    } catch (error) {
      banner(error.message);
    } finally {
      for (const control of siblings) control.disabled = false;
    }
  });
  composer.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !active) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const question = composer.value.trim();
    if (question && !active) {
      void send(question, null, {question, chat_id:data.chat?.id ?? null, request_id:crypto.randomUUID()});
    }
  });
}

function taiSources(items) {
  return `<div class="workspace">${back('tai','گفت‌وگو با TAI')}
    ${heading('منابع TAI','TAI برای پاسخ‌گویی از بخش‌های نمایه‌شدهٔ منابع فعال استفاده می‌کند.',
      `<button class="button primary" data-action="tai-source">${icon('upload')} افزودن منبع</button>`)}
    <section class="panel"><div class="list">${items.map(source => `<div class="row"><div><strong>${esc(source.title)}</strong>
      <small><bdi>${esc(source.filename)}</bdi> · ${number.format(source.chunks)} بخش · ${date.format(source.created_at * 1000)}</small></div>
      <div class="inline"><span class="badge ${source.active ? 'good' : ''}">${source.active ? 'فعال' : 'غیرفعال'}</span>
      <button class="button" type="button" data-action="tai-source-status" data-id="${source.id}" data-active="${source.active ? '0' : '1'}">${source.active ? 'غیرفعال‌کردن' : 'فعال‌کردن'}</button></div></div>`).join('') || empty('هنوز منبعی نمایه نشده است.')}</div></section></div>`;
}

function taiSourceDialog() {
  const form = openDialog('افزودن منبع به TAI', `<form class="form">
    <label>عنوان منبع<input name="title" maxlength="130" required></label>
    <label>فایل منبع<input name="file" type="file" required accept=".docx,.pdf,.txt"></label>
    <p class="hint">فایل DOCX، PDF متنی یا TXT با کدگذاری UTF-8، حداکثر ۸ مگابایت. فقط فایل‌های تأییدشدهٔ درس را اضافه کنید.</p>
    ${formEnd('بارگذاری و نمایه‌سازی')}`);
  bindForm(form, async data => {
    await api('/tai/sources', data);
    dialog.close();
    banner('منبع نمایه شد و در پاسخ‌های TAI قابل استفاده است.');
    await render();
  });
}

let taiAdminAccounts = [];

function taiAdmin(data) {
  return `<div class="workspace">${back('tai','گفت‌وگو با TAI')}
    ${heading('مصرف و بازخوردهای TAI','هزینه‌ها بر اساس تعرفهٔ حداکثری سرویس پاسخ‌گویی برآورد می‌شوند. درخواست‌های با نتیجهٔ نامعلوم با مبلغ رزروشده ثبت می‌شوند.')}
    <div class="tai-metrics">
      <section class="panel"><span>مصرف کل / سقف سامانه</span><strong>${dollar(data.total.spent)} / ${dollar(data.total.cap)}</strong></section>
      <section class="panel"><span>مصرف امروز به وقت تهران</span><strong>${dollar(data.total.today)}</strong></section>
      <section class="panel"><span>توکن ورودی / خروجی</span><strong>${number.format(data.total.input_tokens)} / ${number.format(data.total.output_tokens)}</strong></section>
      <section class="panel"><span>مفید / غیرمفید</span><strong>${number.format(data.total.likes)} / ${number.format(data.total.dislikes)}</strong></section>
    </div>
    <section class="panel"><h2>سهمیهٔ حساب‌ها</h2><div class="list">
      ${data.accounts.map(account => `<div class="row"><div><strong>${esc(account.name)} · <bdi dir="ltr">${esc(account.username)}</bdi></strong>
        <small>${roles[account.role]} · ${quotaPeriod(account)} · ${number.format(account.calls)} درخواست دارای مصرف</small></div>
        <span>${dollar(account.spent)} از ${dollar(account.cap)}</span>
        <button class="button" type="button" data-action="tai-limit" data-id="${account.id}">تغییر سقف</button></div>`).join('')}
    </div></section>
    <section class="panel"><h2>آخرین بازخوردها</h2><div class="list">
      ${data.feedback.map(item => `<article class="tai-review">
        <div class="inline"><span class="badge ${item.vote === 1 ? 'good' : ''}">${item.vote === 1 ? 'مفید' : 'غیرمفید'}</span>
        <strong>${esc(item.name)} · <bdi dir="ltr">${esc(item.username)}</bdi></strong><small>${dateLabel(item.created_at)}</small></div>
        ${taiText(item.question)}<details><summary>پاسخ TAI</summary>${taiText(item.answer)}${taiCode(item.code)}${taiAccuracy(item.answer)}</details>
      </article>`).join('') || empty('هنوز بازخوردی ثبت نشده است.')}
    </div></section></div>`;
}

function taiLimitDialog(account) {
  const form = openDialog('تغییر سقف مصرف', `<form class="form">
    <p>${esc(account.name)} · ${account.period === 'daily' ? 'سهمیهٔ روزانه' : 'سهمیهٔ کل دوره'}</p>
    <label>سقف به دلار<input name="cap" dir="ltr" inputmode="decimal" type="number" step="0.001" min="0" max="100" value="${usdInput(account.cap)}" required></label>
    <p class="hint">صفر یعنی حساب نمی‌تواند درخواست تازه‌ای به سرویس پاسخ‌گویی بفرستد.</p>
    ${formEnd('ثبت سقف')}`);
  bindForm(form, async data => {
    await api('/tai/admin/' + account.id + '/limit', {cap: Math.round(Number(data.get('cap')) * 1e9)});
    dialog.close();
    banner('سقف مصرف ثبت شد.');
    await render();
  });
}

function mountCalendar(root, {selected = '', initial = selected || today(), events = [], onSelect = () => {}} = {}) {
  const dayMs = 86400000;
  const parsed = key => Date.parse(key + 'T12:00:00Z');
  const keyOf = value => new Date(value).toISOString().slice(0, 10);
  const dayNumber = value => Number(partsFormat.formatToParts(value).find(p => p.type === 'day').value);
  const firstDay = value => value - (dayNumber(value) - 1) * dayMs;
  let month = firstDay(parsed(initial));
  const eventsByDay = new Map();
  for (const item of events) {
    const key = isoDay(item.deadline * 1000);
    if (!eventsByDay.has(key)) eventsByDay.set(key, []);
    eventsByDay.get(key).push(item);
  }

  function draw(focus) {
    const names = ['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
    const offset = (new Date(month).getUTCDay() + 1) % 7;
    const days = (firstDay(month + 32 * dayMs) - month) / dayMs;
    const labels = names.map(name => `<span class="weekday" title="${name}">${name[0]}</span>`).join('');
    const dates = Array.from({length: days}, (_, i) => {
      const key = keyOf(month + i * dayMs);
      const hasWork = eventsByDay.has(key);
      const isToday = key === today();
      return `<button type="button" class="day ${isToday ? 'today' : ''} ${selected === key ? 'selected' : ''} ${hasWork ? 'has-work' : ''}" data-day="${key}"
          aria-pressed="${selected === key}" ${isToday ? 'aria-current="date"' : ''} aria-label="${dayLabel(key)}${hasWork ? '، دارای مهلت تحویل تمرین' : ''}">${number.format(i + 1)}</button>`;
    }).join('');
    root.innerHTML = `<div class="calendar-nav">
      <button type="button" class="icon-button" data-month="previous" aria-label="ماه قبل">${icon('next')}</button>
      <strong aria-live="polite">${monthFormat.format(month)}</strong>
      <button type="button" class="icon-button" data-month="next" aria-label="ماه بعد">${icon('prev')}</button>
    </div><div class="calendar-grid">${labels}${'<span aria-hidden="true"></span>'.repeat(offset)}${dates}</div>`;
    if (focus) root.querySelector(focus)?.focus();
  }

  root.addEventListener('click', event => {
    const monthButton = event.target.closest('[data-month]');
    const dayButton = event.target.closest('[data-day]');
    if (monthButton) {
      const previous = monthButton.dataset.month === 'previous';
      month = firstDay(month + (previous ? -1 : 32) * dayMs);
      draw(`[data-month="${monthButton.dataset.month}"]`);
    } else if (dayButton) {
      selected = dayButton.dataset.day;
      draw(`[data-day="${selected}"]`);
      onSelect(selected, eventsByDay.get(selected) || []);
    }
  });
  draw();
  if (selected) onSelect(selected, eventsByDay.get(selected) || []);
}

function displayEvents(key, items) {
  document.querySelector('#calendar-events').innerHTML = `<h3>${dayLabel(key)}</h3>
    ${items.map(item => `<a href="#homework/${item.id}">${esc(item.title)} · ${time.format(item.deadline * 1000)}</a>`).join('') ||
      '<p class="muted">تمرینی برای تحویل در این روز ثبت نشده است.</p>'}`;
}

function bindForm(form, fn) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    const error = form.querySelector('.error');
    const data = new FormData(form);
    error.textContent = '';
    button.disabled = true;
    try { await fn(data); }
    catch (e) { error.textContent = e.message; }
    finally { button.disabled = false; }
  });
}

function openDialog(title, body) {
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialog.innerHTML = `<div class="dialog-top"><h2 id="dialog-title">${title}</h2><button class="icon-button" data-action="close-dialog" type="button" aria-label="بستن">${icon('close')}</button></div>${body}`;
  if (!dialog.open) dialog.showModal();
  return dialog.querySelector('form');
}

const fileField = (label, required = true) =>
  `<label>${label}<input type="file" name="file" accept=".pdf,application/pdf" ${required ? 'required' : ''}></label>`;
const formEnd = label => `<p class="error" role="alert"></p><div class="actions"><button class="button primary" type="submit">${label}</button></div></form>`;

function homeworkDialog(item = null) {
  const local = item ? toCivil(item.deadline) : '';
  const form = openDialog(item ? 'ویرایش تمرین' : 'تمرین تازه', `<form class="form">
    <label>عنوان<input name="title" maxlength="120" value="${esc(item?.title)}" required></label>
    <label>صورت تمرین<textarea name="description" rows="3" maxlength="3000" required>${esc(item?.description)}</textarea></label>
    <div class="date-controls"><div class="deadline-label"><strong>مهلت تحویل</strong><span id="selected-date" class="muted">تاریخ را انتخاب کنید</span></div>
    <label>ساعت تهران<input type="time" name="time" value="${local ? local.slice(11) : '23:59'}" required></label></div>
    <input type="hidden" name="day" value="${local.slice(0,10)}"><div id="deadline-picker" class="date-picker"></div>
    ${fileField(item?.file_name ? 'جایگزینی فایل پیوست (اختیاری)' : 'فایل پیوست PDF (اختیاری)', false)}
    <p class="hint">حداکثر حجم فایل ۲۰ مگابایت است.</p>${formEnd('ذخیرهٔ تمرین')}`);
  mountCalendar(form.querySelector('#deadline-picker'), {
    selected: local.slice(0,10),
    onSelect(day) {
      form.elements.day.value = day;
      form.querySelector('#selected-date').textContent = dayLabel(day);
    }
  });
  bindForm(form, async data => {
    if (!data.get('day')) throw new Error('تاریخ مهلت را در تقویم انتخاب کنید.');
    data.set('deadline', data.get('day') + 'T' + data.get('time'));
    const result = await api('/homework' + (item ? '/' + item.id : ''), data);
    dialog.close();
    banner('تمرین ذخیره شد.');
    go('homework/' + result.id);
  });
}

function resourceDialog() {
  const form = openDialog('بارگذاری منبع', `<form class="form">
    <label>عنوان<input name="title" maxlength="120" required></label>
    <label>توضیحات (اختیاری)<textarea name="description" maxlength="1500" rows="3"></textarea></label>
    ${fileField('فایل PDF')}<p class="hint">حداکثر حجم فایل ۲۰ مگابایت است.</p>${formEnd('بارگذاری فایل')}`);
  bindForm(form, async data => {
    await api('/resources', data);
    dialog.close();
    banner('منبع بارگذاری شد.');
    await render();
  });
}

function accountDialog(item = null) {
  const passwordInput = `<label>گذرواژهٔ موقت<input name="password" type="text" autocomplete="off" dir="ltr" minlength="12" maxlength="128" required></label>
    <p class="hint">گذرواژه باید دست‌کم ۱۲ نویسه داشته باشد.</p>`;
  const form = openDialog(item ? 'بازنشانی گذرواژه' : 'ساخت حساب', `<form class="form">
    ${item ? `<p class="muted">${esc(item.name)} · <bdi dir="ltr">${esc(item.username)}</bdi></p>` : `
      ${user.role === 'site_admin' ? '<label>نقش<select name="role"><option value="student">دانشجو</option><option value="ta">دستیار آموزشی</option></select></label>' : ''}
      <label>نام و نام خانوادگی<input name="name" maxlength="100" required></label>
      <label><span id="username-label">شمارهٔ دانشجویی</span><input name="username" inputmode="numeric" maxlength="40" dir="ltr" required></label>`}
    ${passwordInput}${formEnd(item ? 'ثبت گذرواژهٔ موقت' : 'ساخت حساب')}`);
  form.elements.role?.addEventListener('change', () => {
    const student = form.elements.role.value === 'student';
    form.querySelector('#username-label').textContent = student ? 'شمارهٔ دانشجویی' : 'نام کاربری';
    form.elements.username.inputMode = student ? 'numeric' : 'text';
  });
  bindForm(form, async data => {
    await api(item ? '/accounts/' + item.id + '/reset' : '/accounts', Object.fromEntries(data));
    dialog.close();
    banner(item ? 'گذرواژهٔ موقت ثبت شد.' : 'حساب کاربری ساخته شد.');
    await render();
  });
}

let activeHomework = null;
let activeAccounts = [];
const path = () => location.hash.slice(1);
function go(route) {
  if (path() !== route) location.hash = route;
  else void render();
}

async function render({navigation = false} = {}) {
  const version = ++renderId;
  const route = path() === 'experiment' ? 'journey' : path();
  if (dialog.open) dialog.close();
  if (publicOnly && !publicRoutes.includes(route)) { location.replace(loginHref); return; }
  if (signedIn() && (['', 'login'].includes(route) || (panelOnly && publicRoutes.includes(route)))) { go('dashboard'); return; }
  if (!user && panelOnly && publicRoutes.includes(route)) { go('login'); return; }
  if (!user && !publicRoutes.includes(route) && route !== 'login') { go('login'); return; }
  headerView(route);
  activeHomework = null;
  activeAccounts = [];
  if (navigation && !['journey','about'].includes(route)) window.scrollTo(0, 0);
  try {
    let html;
    let after;
    if (publicRoutes.includes(route)) {
      html = landing();
      after = () => {
        if (route === 'journey') document.querySelector('#journey').scrollIntoView();
        if (route === 'about') document.querySelector('.site-footer').scrollIntoView();
      };
    } else if (route === 'login') {
      html = loginView();
      after = () => bindForm(document.querySelector('#login-form'), async data => {
        const result = await api('/login', Object.fromEntries(data));
        user = result.user;
        go('dashboard');
      });
    } else if (route === 'password') {
      html = passwordView();
      after = mountPassword;
    } else if (route === 'dashboard') {
      html = dashboard();
    } else if (route === 'homework') {
      const rows = await api('/homework');
      html = homeworkView(rows);
      after = () => mountCalendar(document.querySelector('#homework-calendar'), {selected: today(), events: rows, onSelect: displayEvents});
    } else if (/^homework\/\d+$/.test(route)) {
      const item = await api('/' + route);
      html = detailView(item);
      after = () => {
        activeHomework = item;
        const form = document.querySelector('#submit-form');
        if (form) bindForm(form, async data => {
          await api('/homework/' + item.id + '/submit', data);
          banner('پاسخ شما ثبت شد.');
          await render();
        });
      };
    } else if (route === 'resources') {
      html = resourcesView(await api('/resources'));
    } else if (route === 'accounts' && manages()) {
      const accounts = await api('/accounts');
      html = accountsView(accounts);
      after = () => { activeAccounts = accounts; };
    } else if (route === 'tai' || /^tai\/\d+$/.test(route)) {
      const data = await api(route === 'tai' ? '/tai' : '/tai/chats/' + route.split('/')[1]);
      html = taiView(data);
      after = () => mountTai(data);
    } else if (route === 'tai/help') {
      html = taiHelp();
    } else if (route === 'tai/sources' && manages()) {
      html = taiSources(await api('/tai/sources'));
    } else if (route === 'tai/admin' && user?.role === 'site_admin') {
      const data = await api('/tai/admin');
      html = taiAdmin(data);
      after = () => { taiAdminAccounts = data.accounts; void renderTaiMath(main); };
    } else {
      html = `<div class="workspace">${back('dashboard','پیشخوان')}${heading('صفحه پیدا نشد')}</div>`;
    }
    if (version !== renderId) return;
    main.innerHTML = html;
    after?.();
    if (navigation && !['journey','about'].includes(route)) main.focus({preventScroll:true});
  } catch (error) {
    if (version === renderId) main.innerHTML = `<div class="workspace">${back(user ? 'dashboard' : '', user ? 'پیشخوان' : 'صفحهٔ اصلی')}<p role="alert">${esc(error.message)}</p></div>`;
  }
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'theme') {
    const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('civilab-theme', theme); } catch {}
    button.innerHTML = icon(theme === 'light' ? 'moon' : 'sun');
    button.setAttribute('aria-label', theme === 'light' ? 'نمای تیره' : 'نمای روشن');
  } else if (action === 'copy-snippet') {
    const code = button.closest('.tai-code').querySelector('code');
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = 'کپی شد';
      window.setTimeout(() => { button.textContent = 'کپی کد'; }, 1800);
      banner('کد کپی شد.');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      code.parentElement.focus({preventScroll:true});
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      banner('متن کد انتخاب شد.');
    }
  } else if (action === 'password-visibility') {
    const input = document.getElementById(button.getAttribute('aria-controls'));
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    button.setAttribute('aria-pressed', String(visible));
    button.setAttribute('aria-label', (visible ? 'پنهان‌کردن ' : 'نمایش ') + input.labels[0].textContent);
    button.innerHTML = icon(visible ? 'eye-off' : 'eye');
  } else if (action === 'logout') {
    try { await api('/logout', {}); user = null; go('login'); }
    catch (error) { banner(error.message); }
  } else if (action === 'close-dialog') {
    dialog.close();
  } else if (action === 'new-homework') {
    homeworkDialog();
  } else if (action === 'edit-homework' && activeHomework) {
    homeworkDialog(activeHomework);
  } else if (action === 'new-resource') {
    resourceDialog();
  } else if (action === 'new-account') {
    accountDialog();
  } else if (action === 'tai-source') {
    taiSourceDialog();
  } else if (action === 'tai-source-status') {
    button.disabled = true;
    try {
      const active = button.dataset.active === '1';
      await api('/tai/sources/' + button.dataset.id + '/status', {active});
      banner(active ? 'منبع فعال شد.' : 'منبع غیرفعال شد.');
      await render();
    } catch (error) { banner(error.message); }
    finally { button.disabled = false; }
  } else if (action === 'tai-limit') {
    const account = taiAdminAccounts.find(row => row.id === Number(button.dataset.id));
    if (account) taiLimitDialog(account);
  } else if (action === 'reset-account') {
    const account = activeAccounts.find(row => row.id === Number(button.dataset.id));
    if (account) accountDialog(account);
  }
});

document.querySelector('#copyright-year').textContent = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {year:'numeric', timeZone:TZ}).format(Date.now());
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  main.focus();
  main.scrollIntoView();
});
window.addEventListener('hashchange', () => render({navigation:true}));
try { if (!publicOnly) user = (await api('/me')).user; }
catch {}
await render();
