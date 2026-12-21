'use strict';
(() => {
  const R = Radar;
  const $ = sel => document.querySelector(sel);
  const el = id => document.getElementById(id);
  const dialog = $('#dialog');
  const icons = {
    plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M6 18L18 6',
    arrow: 'M4 12h16m-6-6 6 6-6 6', right: 'M9 5l7 7-7 7',
    up: 'M5 12l7-7 7 7M12 5v14', down: 'M6 9l6 6 6-6',
    overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    renewals: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4M16 3v4',
    savings: 'M3 6l7 7 4-4 7 7M15 16h6v-6',
    files: 'M3 7V5q0-1 1-1h5l3 3h8q1 0 1 1v10q0 2-2 2H5q-2 0-2-2V7h18',
    download:'M4 15v4q0 1 1 1h14q1 0 1-1v-4M12 3v12m-5-5 5 5 5-5',
    upload:'M4 15v4q0 1 1 1h14q1 0 1-1v-4M12 3v12M7 8l5-5 5 5',
    search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
    wallet:'M20 9V7H5a2 2 0 1 1 0-4h13M3 5v13q0 2 2 2h15v-5m1-5h-5a2.5 2.5 0 1 0 0 5h5z',
    account:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 1 1 16 0',
    filter:'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m8 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    check:'M4 13l5 5L20 6', trash:'M3 6h18M5 6l1 15h12l1-15M9 6V3h6v3m-5 4v7m4-7v7',
    lock:'M4 10h16v11H4zM7 10V7a5 5 0 0 1 10 0v3M12 15v2',
    undo:'M3 4v6h6M3 10a9 9 0 1 1 1 8',
    table:'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11'
  };
  const icon = (name, n=18) => `<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
  const esc = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = n => (n / 100).toLocaleString('ru-RU', {minimumFractionDigits:n%100 ? 2 : 0, maximumFractionDigits:2}) + '\u00a0₽';
  const date = (d, year=false) => new Date(d).toLocaleDateString('ru-RU', { day:'numeric', month:'short', ...(year && {year:'numeric'}), timeZone:'UTC' }).replace(/\.$| г\.$/,'');
  const dayLabel = d => d === today ? 'Сегодня' : d === R.shift(today,1) ? 'Завтра' : date(d, d.slice(0,4)!==today.slice(0,4));
  const tag = text => `<span class="count">${text}</span>`;
  const change = (a,b) => a.localeCompare(b,'ru',{ sensitivity:'base', numeric:true });
  const button = (action, label, cls='outline', id='', attrs='') => `<button type="button" class="${cls}" data-action="${action}" data-id="${id}" ${attrs}>${label}</button>`;

  let today=R.localDay(), mode='demo', rows=[], page, query='', category='', sort='', dir=1;
  let plan=new Map(), imported=[], timer, snapshot;
  const unsaved=new Map();
  const sessionWarning='Изменения только в памяти. Скачайте CSV до закрытия страницы.';
  const key = () => 'seat-radar-v1-' + mode;
  const pages = { overview:'Обзор', renewals:'Продления', savings:'Экономия' };
  const alert = message => {
    const shared = mode==='own' && location.hostname.endsWith('.github.io');
    const text=message || (shared?'На GitHub Pages хранилище общее для проектов этого домена. Для рабочих данных откройте приложение локально.':'');
    $('#warning').textContent = text;
    $('#warning').hidden = !text;
  };
  function toast(message) {
    clearTimeout(timer);
    $('#toast').textContent=message;
    $('#toast').hidden=false;
    timer=setTimeout(()=>$('#toast').hidden=true,3500);
  }
  function load() {
    alert('');
    rows=mode==='demo' ? R.demo(today) : [];
    snapshot=null;
    try {
      snapshot=localStorage.getItem(key());
      if (snapshot !== null) rows=R.validateList(JSON.parse(snapshot));
    } catch {
      if (snapshot !== null) {
        rows=[];
        alert('Не удалось прочитать данные. Сохранение отключено. Проверьте копию CSV.');
        snapshot=false;
      } else {
        alert('Браузер ограничил хранение. Скачайте CSV до закрытия страницы.');
      }
    }
    // Saving a UI preference can fail independently of loading a valid inventory.
    try { localStorage.setItem('seat-radar-mode',mode); } catch { /* Optional preference */ }
    // Keep unsaved changes alive across workspace switches if storage is blocked.
    if (unsaved.has(key())) {
      ({rows,snapshot}=unsaved.get(key()));
      alert(sessionWarning);
    }
    reset();
  }
  function reset() {
    plan=new Map();
    query=sort=category='';
    dir=1;
  }
  function commit(next, message) {
    const checked=R.validateList(next);
    if (snapshot===false) throw Error('Хранилище повреждено. Запись отключена.');
    let conflict=false;
    try {
      conflict=localStorage.getItem(key())!==snapshot;
      if (!conflict) {
        const value=JSON.stringify(checked);
        localStorage.setItem(key(),value);
        snapshot=value;
        unsaved.delete(key());
        alert('');
      }
    } catch {
      unsaved.set(key(),{rows:checked,snapshot});
      alert(sessionWarning);
    }
    if (conflict) throw Error('Данные изменились в другой вкладке. Обновите страницу перед записью.');
    rows=checked;
    reset();
    dialog.close();
    render();
    toast(message);
  }
  function logo(name) {
    const letter=esc(Array.from(name)[0].toUpperCase());
    const marks={
      'figma':'<svg width="20" height="28" viewBox="0 0 20 30" aria-hidden="true"><path fill="#f24e1e" d="M10 0H5a5 5 0 0 0 0 10h5z"/><path fill="#ff7262" d="M10 0h5a5 5 0 0 1 0 10h-5z"/><path fill="#a259ff" d="M10 10H5a5 5 0 0 0 0 10h5z"/><circle fill="#1abcfe" cx="15" cy="15" r="5"/><path fill="#0acf83" d="M10 20H5a5 5 0 1 0 5 5z"/></svg>',
      'notion':'<b class="notion">N</b>',
      'claude':'<svg width="27" height="27" viewBox="0 0 30 30" aria-hidden="true">' + Array.from({length:12},(_,i)=>`<path fill="white" transform="rotate(${i*30} 15 15)" d="M14 16l-.6-${12+i%3} 2.8-1L16 16Z"/>`).join('') + '</svg>',
      'linear':'<span class="linear"></span>',
      'zoom':'<svg width="24" height="24" viewBox="0 0 24 24" fill="white" aria-hidden="true"><path d="M2 6h10q3 0 3 3v9H5q-3 0-3-3zm15 4 5-4v12l-5-4z"/></svg>',
      'miro':'<em>Ⅲ</em>'
    };
    const colors={figma:'#191a20',notion:'#fff',claude:'#db7954',linear:'#5658c8',zoom:'#287aff','яндекс 360':'#ff4330','контур.диадок':'#128473',miro:'#ffcf29'};
    const k=name.toLowerCase();
    return `<span class="logo" style="background:${Object.hasOwn(colors,k) ? colors[k] : '#694ed8'}" aria-hidden="true">${Object.hasOwn(marks,k) ? marks[k] : letter}</span>`;
  }
  function identity(r, caption=r.category) {
    return `<span class="identity">${logo(r.name)}<span><strong>${esc(r.name)}</strong><small>${esc(caption)}</small></span></span>`;
  }
  function owner(name) {
    const initials=name.split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase();
    return `<span class="person"><i class="c${Array.from(name).reduce((t,c)=>t+c.charCodeAt(0),0)%5}">${esc(initials)}</i>${esc(name)}</span>`;
  }
  function timing(r) {
    const day=R.deadline(r), left=R.interval(today, day);
    if (r.renewal < today) return '<span class="pill red">Проверить дату</span>';
    if (left<0) return '<span class="pill red">Срок прошёл</span>';
    return `<span class="pill ${left<=3 ? 'orange' : left<=14 ? 'blue' : ''}">${dayLabel(day)}</span>`;
  }

  function hero() {
    const sum=R.summary(rows), free=sum.seats ? sum.spare/sum.seats : 0;
    const due=rows.filter(r=>R.interval(today,R.deadline(r))<=14).sort(R.byDeadline);
    const art=`<svg class="orbit" viewBox="0 0 200 200" aria-hidden="true">
      ${Array.from({length:10},(_,i)=>`<circle cx="100" cy="100" r="${18+i*11}" fill="none" stroke="white" opacity="${.4-i*.023}"/>`).join('')}
      <path d="M100 100L2 68 19 29Z" fill="#ffffff15"/><path d="M100 100L2 68" stroke="white" opacity=".8"/>
      <circle cx="41" cy="81" r="6" fill="#ceff72"/><circle cx="54" cy="157" r="4" fill="white"/>
    </svg>`;
    return `<section class="cards" aria-label="Сводка">
      <article class="card total">
        ${art}<div class="label">${icon('wallet',19)} Расходы в месяц</div>
        <div class="big">${money(R.monthlyPrice(sum.annual))}</div>
        <div class="subtitle">${money(sum.annual)} в год</div>
        <div class="bottom"><span class="logos">${rows.slice(0,5).map(r=>logo(r.name)).join('')}</span>
          ${rows.length>5 ? 'ещё ' + (rows.length-5) : !rows.length ? 'Пока нет подписок' : ''}</div>
      </article>
      <article class="card">
        <div class="between"><div class="label">${icon('savings',19)} Возможная экономия</div><a class="round" href="#savings" aria-label="Рассчитать экономию">${icon('arrow')}</a></div>
        <div class="big">${money(R.monthlyPrice(sum.potential))}<span> / мес.</span></div>
        <div class="subtitle">${money(sum.potential)} в год за свободные места</div>
        <div class="bottom meter">
          <div class="line"><i style="width:${sum.seats ? (1-free)*100 : 0}%"></i></div>
          <div class="between"><span>Свободно <b>${sum.spare} из ${sum.seats}</b></span><a href="#savings">Рассчитать ${icon('arrow',15)}</a></div>
        </div>
      </article>
      <article class="card deadlines">
        <div class="between"><div class="label">${icon('renewals',19)} ${due.length && R.deadline(due[0])<today?'Требуют внимания':'Решить за 14 дней'} ${tag(due.length)}</div><a class="round" href="#renewals" aria-label="Все продления">${icon('arrow')}</a></div>
        ${due.slice(0,3).map(r=>button('edit',logo(r.name)+`<b>${esc(r.name)}</b>${timing(r)}`,'deadline',r.id)).join('') ||
          '<p>Нет срочных решений. Ближайшие даты смотрите в разделе «Продления».</p>'}
      </article>
    </section>`;
  }


  function categories() { return [...new Set(rows.map(r=>r.category))].sort(change); }
  function table() {
    return `<section class="list">
      <div class="toolbar">
        <h2>Подписки <span id="counter"></span></h2>
        <label class="inputIcon">${icon('search')}<input type="search" aria-label="Поиск сервиса или человека" id="search" placeholder="Сервис или ответственный" value="${esc(query)}"></label>
        <label class="inputIcon category">${icon('filter')}<select id="category" aria-label="Категория"><option value="">Все категории</option>
          ${categories().map(c=>`<option ${category===c?'selected':''}>${esc(c)}</option>`).join('')}</select>
        </label>
      </div>
      <div id="results"></div>
    </section>`;
  }
  function refresh() {
    const found=rows.filter(r=>(!category || category===r.category) &&
      (r.name+' '+r.owner).toLowerCase().includes(query.trim().toLowerCase()));
    const cols={name:'Сервис',owner:'Ответственный',used:'Занято мест',cost:'В месяц',renewal:'Продление'};
    const keys={name:r=>r.name,owner:r=>r.owner,used:r=>r.used,cost:R.annualPrice,renewal:r=>r.renewal};
    if (sort) {
      const field=keys[sort];
      found.sort((a,b)=>dir * (typeof field(a)==='number'? field(a)-field(b) : change(field(a),field(b))));
    }
    $('#counter').innerHTML=tag(found.length===rows.length ? found.length : found.length+' из '+rows.length);
    $('#results').innerHTML=found.length ? `<table>
      <thead><tr>${Object.entries(cols).map(([k,v])=>`<th scope="col" aria-sort="${sort===k ? (dir===1 ? 'ascending':'descending') : 'none'}">${button('sort',v + icon(sort===k && dir===1?'up':'down',14),'sort',k)}</th>`).join('')}<th aria-label="Действия"></th></tr></thead>
      <tbody>${found.map(r=>`<tr data-row="${r.id}">
        <td>${button('edit',identity(r),'rowbutton',r.id)}</td>
        <td>${owner(r.owner)}</td>
        <td>${r.seats ? `<span class="usage">${r.used}<span> / ${r.seats}</span></span>
          <div class="line compact"><i style="width:${r.used*100/r.seats}%"></i></div>` : '<span class="muted">Без учёта</span>'}</td>
        <td><strong>${money(R.monthlyPrice(R.annualPrice(r)))}</strong><small>${r.cycle==='year'?'Раз в год':'Ежемесячно'}</small></td>
        <td>${dayLabel(r.renewal)}<small class="${R.deadline(r)<today?'late':''}">${r.renewal<today?'Проверить дату':r.noticeDays ? 'Решить до '+date(R.deadline(r)):'В день оплаты'}</small></td>
        <td>${icon('right',16)}</td>
      </tr>`).join('')}</tbody></table>` :
      nothing('Ничего не найдено',button('reset','Сбросить фильтры'));
  }
  const nothing = (title,action='')=>`<div class="empty">${icon('table',28)}<h2>${title}</h2>${action}</div>`;
  function renewals() {
    let last='';
    return `<p>Сортировка по последнему дню отказа от продления. Сумма указана за полный период оплаты.</p>
      <section class="list schedule">${[...rows].sort(R.byDeadline).map(r=>{
        const diff=R.interval(today,R.deadline(r));
        const title=diff<0?'Проверьте статус':diff<=7?'Ближайшие 7 дней':diff<=30?'В течение месяца':'Позже';
        const group=last!==title?`<h2>${title}</h2>`:'';
        last=title;
        return `${group}<div class="event">
          ${button('edit',identity(r,r.owner),'rowbutton',r.id)}
          <div><small>Решить до</small>${timing(r)}${diff<0?`<small>${date(R.deadline(r),true)}</small>`:''}</div>
          <div><small>Продление</small>${date(r.renewal,true)}</div>
          <div><small>Списание</small><strong>${money(R.periodPrice(r))}</strong></div>
          ${button('renew',icon('check')+' Продлено','outline',r.id)}
        </div>`;
      }).join('')}</section>`;
  }
  function savings() {
    const opportunities=rows.filter(r=>R.spare(r)).sort((a,b)=>R.savings(b)-R.savings(a));
    if(!opportunities.length) return nothing('Свободных платных мест нет', '<a href="#overview">Вернуться к подпискам</a>');
    return `<p>Укажите, сколько свободных мест можно убрать. Фиксированные тарифы и бесплатные места исключены.</p>
      <section class="planner"><div class="list">
      <div class="toolbar"><h2>Сокращение мест</h2>${button('min','Сбросить','text')}${button('max','Убрать все свободные','text')}</div>
      ${opportunities.map(r=>{
        if (!plan.has(r.id)) plan.set(r.id,R.spare(r));
        return `<div class="opportunity">
          ${identity(r,r.used+' из '+r.seats+' занято')}
          <label><span>Убрать <b id="num-${r.id}"></b> из ${R.spare(r)}</span>
            <input aria-label="Сократить число мест в ${esc(r.name)}" type="range" min="0" max="${R.spare(r)}" value="${plan.get(r.id)}" data-slider="${r.id}">
          </label>
          <div><strong id="amount-${r.id}"></strong><small>в год</small></div>
        </div>`;
      }).join('')}
      </div><aside class="card" id="scenario"></aside></section>`;
  }
  function scenario() {
    const original=R.summary(rows), planned=R.summary(R.simulate(rows,plan)), gap=original.annual-planned.annual;
    for(const r of rows.filter(r=>R.spare(r))) {
      el('num-'+r.id).textContent=plan.get(r.id);
      el('amount-'+r.id).textContent=money(R.annualPrice({...r,seats:plan.get(r.id)}));
    }
    $('#scenario').innerHTML=`<div class="label">Экономия за год</div>
      <div class="big">${money(gap)}</div>
      <div class="between"><span>Сейчас в месяц</span><strong>${money(R.monthlyPrice(original.annual))}</strong></div>
      <div class="line"><i style="width:100%"></i></div>
      <div class="between"><span>По плану в месяц</span><strong>${money(R.monthlyPrice(planned.annual))}</strong></div>
      <div class="line"><i style="width:${100*planned.annual/original.annual}%"></i></div>
      <p>План не меняет подписки. Проверьте минимальный объём лицензий и условия договора.</p>
      ${button('report',icon('download')+' План в CSV','primary','','' + (gap?'':'disabled'))}`;
  }
  function render() {
    today=R.localDay();
    page=Object.hasOwn(pages,location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
    const demo=mode==='demo';
    const add=button('add',icon('plus',20)+' Добавить сервис','primary');
    $('#nav').innerHTML=Object.entries(pages).map(([k,title])=>
      `<a href="#${k}" ${k===page?'aria-current="page"':''}>${icon(k)}${title}</a>`).join('');
    $('#workspace').innerHTML=`<span class="dot ${demo?'':'own'}"></span>${demo?'Демо-данные':'Мои данные'}${icon('down',15)}`;
    $('footer').innerHTML=`<span>${icon('lock',15)} Данные хранятся в этом браузере</span>${demo ? button('own','Начать со своими данными '+icon('arrow',15),'text'):button('export','Скачать резервную копию','text')}`;
    const action=page==='renewals' && rows.length ? button('calendar',icon('download')+' Календарь .ics','primary') : add;
    $('#screen').innerHTML=`<div class="title">
      <h1>${pages[page]}</h1><span>${new Date().toLocaleDateString('ru-RU',{day:'numeric', month:'long',year:'numeric'})}</span>
      <div class="actions">${button('files',icon('files')+' Файлы')}${action}</div>
    </div>
    ${!rows.length ? nothing('Добавьте первую подписку',button('import',icon('upload')+' Загрузить CSV')) :
      page==='overview'?hero()+table():page==='renewals'?renewals():savings()}`;
    if ($('#results')) refresh();
    if ($('#scenario')) scenario();
  }


  function modal(title, content) {
    dialog.innerHTML=`<div class="between"><h2 id="modalTitle">${title}</h2>${button('close',icon('close'),'round','','aria-label="Закрыть"')}</div>
      ${content}<p role="alert" id="error" hidden></p>`;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    (dialog.querySelector('[autofocus]') || dialog.querySelector('button')).focus();
  }
  function showError(error) {
    if (dialog.open) {
      $('#error').hidden=false;
      $('#error').textContent=error.message;
      $('#error').scrollIntoView({block:'nearest'});
    } else toast(error.message);
  }
  function workspace() {
    modal('Пространство',`<p>Примеры и ваши подписки хранятся отдельно в этом браузере. Для переноса используйте CSV.</p>
      ${button('own',icon('account')+' Мои данные'+(mode==='own'?icon('check'):''),'choice')}
      ${button('demo',icon('table')+' Демо-данные'+(mode==='demo'?icon('check'):''),'choice')}
      ${mode==='demo' ? button('restore',icon('undo')+' Восстановить примеры','choice') : ''}`);
  }
  function files() {
    modal('Файлы',`<p>Текущее пространство — ${mode==='own'?'мои данные':'демо-данные'}. Файл хранит все подписки без фильтров.</p>
      ${button('export',icon('download')+' Экспорт в CSV','choice')}
      ${button('import',icon('upload')+' Импорт из CSV','choice')}
      ${button('example',icon('table')+' Скачать образец CSV','choice')}
      ${button('calendar',icon('renewals')+' Скачать календарь .ics','choice')}
      <p>Календарь содержит даты, названия сервисов и ответственных. Импортируйте файл в свой календарь для напоминаний.</p>`);
  }
  function edit(r) {
    const id=r?.id || '';
    const values=r || { name:'', category:'', owner:'', billing:'seat', cycle:'month', price:'', seats:1, used:1, renewal:R.shift(today,30), noticeDays:0 };
    const field=(k,label,attrs='')=>`<label>${label}<input name="${k}" required value="${esc(values[k])}" ${attrs}></label>`;
    const select=(k,label,options)=>`<label>${label}<select name="${k}">${Object.entries(options).map(([v,t])=>`<option value="${v}" ${v===values[k]?'selected':''}>${t}</option>`).join('')}</select></label>`;
    modal(r?'Изменить подписку':'Добавить сервис',`<form id="edit" data-id="${id}">
      ${mode==='demo' ? `<p>Вы редактируете демо-данные. ${button('own','Открыть мои данные','text')}</p>` : ''}
      <div class="fields">
        ${field('name','Сервис','maxlength="80" placeholder="Например, Figma" autofocus')}
        ${field('category','Категория','maxlength="80" list="categories" placeholder="Дизайн"')}
        <datalist id="categories">${categories().map(s=>`<option value="${esc(s)}"></option>`).join('')}</datalist>
        ${field('owner','Ответственный','maxlength="80" placeholder="Имя или отдел"')}
        ${select('billing','Тариф',{seat:'За место',flat:'Фиксированный'})}
        ${select('cycle','Период оплаты',{month:'Месяц',year:'Год'})}
        ${field('price','<span id="priceLabel"></span>','inputmode="decimal" placeholder="0,00"')}
        ${field('seats','Места','type="number" min="0" max="10000"')}
        ${field('used','Используется','type="number" min="0" max="10000"')}
        ${field('renewal','Ближайшее продление','type="date" min="2000-01-01" max="2199-12-31"')}
        ${field('noticeDays','Дней на отказ','type="number" min="0" max="365"')}
      </div>
      <small>За сколько дней до оплаты нужно предупредить поставщика об отказе? Укажите 0, если уведомление не требуется.</small>
      <div id="preview"></div>
      <div class="actions">${id?button('delete',icon('trash')+' Удалить','text danger',id):button('close','Отмена','outline')}<button class="primary" type="submit">Сохранить</button></div>
    </form>`);
    preview();
  }
  function raw(form) { return {...Object.fromEntries(new FormData(form)), id:form.dataset.id}; }
  function preview() {
    const value=raw($('#edit'));
    $('#priceLabel').textContent='Цена ' + (value.billing==='seat'?'места ':'') + (value.cycle==='month'?'в месяц':'за год') + ', ₽';
    try {
      const row=R.parseRow({...value,name:'-',category:'-',owner:'-',price:value.price||0});
      $('#preview').textContent='Списание '+money(R.periodPrice(row))+' · Решить до '+date(R.deadline(row),true);
    } catch { $('#preview').textContent='Проверьте цену, места и дату.'; }
  }
  function ask(title, body, action, label, id='') {
    modal(title,`<p>${body}</p><div class="actions">${button('close','Отмена')}${button(action,label,'primary',id)}</div>`);
  }
  function download(name, data, mime='text/csv') {
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([data],{type:mime+';charset=utf-8'}));
    link.download='radar-'+name;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    dialog.close();
  }
  async function importCSV() {
    const file=$('#file').files[0];
    if (!file) return;
    try {
      if (file.size>2*1024*1024) throw Error('Файл должен быть меньше 2 МБ.');
      imported=Exchange.fromCSV(await file.text());
      const sum=R.summary(imported);
      const replace=rows.length ? button('replace','Заменить текущие','outline') : '';
      modal('Импорт подписок',`<p>В файле ${esc(file.name)} найдено записей — ${imported.length}. Расходы в месяц — ${money(R.monthlyPrice(sum.annual))}.</p>
        <p>Пространство — <b>${mode==='demo'?'демо-данные':'мои данные'}</b>. В нём сейчас ${rows.length} записей. При добавлении совпадающие строки сохранятся дважды.</p>
        <div class="actions">${replace}${button('append','Добавить '+imported.length,'primary')}</div>`);
    } catch(e) { modal('Импорт остановлен',`<p>${esc(e.message)}</p>${button('import','Другой файл')}`); }
  }
  function act(action,id) {
    const row=rows.find(item=>item.id===id);
    switch(action) {
      case 'workspace': return workspace();
      case 'own': case 'demo':
        mode=action;
        dialog.close();
        load();
        location.hash='overview';
        render();
        return;
      case 'restore': return ask('Восстановить примеры?','Все изменения в демо-данных будут утеряны.','restoreOK','Восстановить');
      case 'restoreOK': return commit(R.demo(today),'Примеры обновлены');
      case 'add': return edit();
      case 'edit': return edit(row);
      case 'close': return dialog.close();
      case 'delete': return ask('Удалить подписку?',`«${esc(row.name)}» исчезнет из списка. Это не отменяет оплату у поставщика.`,'deleteOK','Удалить',id);
      case 'deleteOK': return commit(rows.filter(r=>r.id!==id),'Подписка удалена');
      case 'renew': return ask('Подтвердить продление?',`«${esc(row.name)}» продлевается с ${date(row.renewal,true)} до ${date(R.nextRenewal(row),true)}. Вы меняете только дату в списке.`,'renewOK','Подтвердить',id);
      case 'renewOK': return commit(rows.map(r=>r.id!==id ? r : {...r,renewal:R.nextRenewal(r)}),'Дата обновлена');
      case 'files': return files();
      case 'export': return download(mode+'-'+today+'.csv',Exchange.toCSV(rows));
      case 'example': return download('example.csv',Exchange.toCSV(R.demo(today).slice(3,6)));
      case 'calendar':
        if (!rows.some(r=>r.renewal>=today)) throw Error('Нет предстоящих продлений.');
        return download('renewals-'+today+'.ics',Exchange.toCalendar(rows,today),'text/calendar');
      case 'import': $('#file').value=''; return $('#file').click();
      case 'append': return commit([...imported,...rows],'Подписки загружены');
      case 'replace': return ask('Заменить все записи?',`Текущие записи (${rows.length}) будут заменены данными из файла. Отменить замену нельзя.`,'replaceOK','Заменить');
      case 'replaceOK': return commit(imported,'Данные заменены');
      case 'sort': dir=sort===id?-dir:1; sort=id; refresh(); return;
      case 'reset': query=category=''; render(); return;
      case 'min': case 'max':
        for(const r of rows) plan.set(r.id,action==='min' ? 0 : R.spare(r));
        render();
        return;
      case 'report': return download('plan-'+today+'.csv',Exchange.toPlanCSV(rows,plan));
    }
  }
  document.addEventListener('click',event=>{
    const control=event.target.closest('button[data-action]');
    const row=event.target.closest('tr[data-row]');
    try {
      if (control) act(control.dataset.action, control.dataset.id);
      else if (row) act('edit',row.dataset.row);
    } catch (e) { showError(e); }
  });
  document.addEventListener('submit',event=>{
    event.preventDefault();
    try {
      const r=R.parseRow(raw(event.target));
      const next=event.target.dataset.id ? rows.map(item=>item.id===r.id?r:item) : [r,...rows];
      commit(next,'Подписка сохранена');
    } catch(e) { showError(e); }
  });
  document.addEventListener('input',({target})=>{
    if (target.id==='search') {query=target.value;refresh();}
    if (target.id==='category') {category=target.value;refresh();}
    if (target.closest('#edit')) preview();
    if (target.dataset.slider) {
      plan.set(target.dataset.slider,Number(target.value));
      scenario();
    }
  });
  $('#file').addEventListener('change',importCSV);
  window.addEventListener('hashchange',()=>{ dialog.close(); render(); window.scrollTo(0,0); });
  window.addEventListener('focus',()=>{if (!dialog.open && today!==R.localDay()) render();});
  try { if (localStorage.getItem('seat-radar-mode')==='own') mode='own'; } catch { /* load shows the warning */ }
  load();
  render();
})();
