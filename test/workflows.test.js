'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Radar = require('../core.js');
const Exchange = require('../exchange.js');

test('Savings report matches the chosen seats, escapes spreadsheet formulas and excludes skipped rows', () => {
  const rows = Radar.demo('2026-12-21');
  rows[0].owner = '=A3';
  const csv = Exchange.toPlanCSV(rows, new Map([['demo-0',2],['demo-2',0]]));
  assert.match(csv, /Figma;'=A3;2026-12-23;14;2;12;"43200,00"/);
  assert.doesNotMatch(csv, /Claude/);
});

// A small adapter for testing the app event handlers without an external DOM dependency.
function workspace(blocked=false) {
  const events = {};
  const elements = new Map();
  const storage = new Map();
  const location = {hash:'#overview',hostname:'localhost'};
  const get = name => {
    if (!elements.has(name)) elements.set(name, {
      addEventListener(type, fn) {events[type]=fn;},
      querySelector:get,
      focus(){}, scrollIntoView(){}, scrollTo(){},
      showModal(){this.open=true;}, close(){this.open=false;},
      innerHTML:'', dataset:{}
    });
    return elements.get(name);
  };
  const doc = get('document');
  doc.getElementById = id => get('#'+id);
  doc.querySelector = selector => {
    if (['#scenario','#results'].includes(selector) &&
      !get('#screen').innerHTML.includes('id="'+selector.slice(1)+'"')) return null;
    return get(selector);
  };
  const localStorage = {
    getItem(key) { if (blocked) throw Error(); return storage.get(key) ?? null; },
    setItem(key,value) { if (blocked) throw Error(); storage.set(key,value); }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8'), {
    document: doc, window: doc, location, localStorage, Radar, Exchange,
    FormData: class { constructor(form) { return Object.entries(form.fields || {}); } },
    clearTimeout(){}, setTimeout(){}
  });
  const click = (action,id) => events.click({target:{
    closest:sel=>sel.startsWith('button') ? {dataset:{action,id}} : null
  }});
  const submit = (item,id='') => events.submit({
    preventDefault(){}, target:{dataset:{id},fields:item}
  });
  const navigate = page => { location.hash='#'+page; events.hashchange(); };
  return {get,storage,click,submit,navigate};
}

test('Register, update, renew and delete in a separate workspace; unsafe names display as plain text', () => {
  const app = workspace();
  const read = () => JSON.parse(app.storage.get('seat-radar-v1-own'));
  assert.match(app.get('#results').innerHTML, /Figma/);
  app.click('own');
  assert.match(app.get('#screen').innerHTML,/первую подписку/);
  app.click('add');
  assert.equal(app.get('#dialog').open,true);
  const item = {...Radar.demo('2026-12-21')[0],name:'<b>Новый сервис</b>'};
  app.submit(item);
  assert.match(app.get('#results').innerHTML,/&lt;b&gt;Новый сервис/);
  const id = read()[0].id;
  app.click('edit',id);
  app.submit({...item,used:7},id);
  assert.equal(read()[0].used,7);
  app.navigate('renewals');
  app.click('renew',id);
  assert.equal(read()[0].renewal,'2026-12-25');
  app.click('renewOK',id);
  assert.equal(read()[0].renewal,'2027-01-25');
  app.click('delete',id);
  app.click('deleteOK',id);
  assert.deepEqual(read(),[]);
  assert.equal(app.storage.has('seat-radar-v1-demo'), false);
});

test('Savings scenario can be reset and does not change subscription data', () => {
  const app = workspace();
  app.navigate('savings');
  assert.match(app.get('#scenario').innerHTML,/237\s600/);
  app.click('min');
  assert.match(app.get('#scenario').innerHTML,/disabled/);
  app.click('max');
  assert.match(app.get('#scenario').innerHTML,/237\s600/);
  assert.equal(app.storage.has('seat-radar-v1-demo'),false);
});

test('Blocked browser storage preserves active records across workspace switches and displays a warning', () => {
  const app = workspace(true);
  app.click('own');
  app.submit({...Radar.demo('2026-12-21')[0],name:'Локальная подписка'});
  app.click('demo');
  app.click('own');
  assert.match(app.get('#results').innerHTML,/Локальная подписка/);
  assert.match(app.get('#warning').textContent,/в памяти/);
});

test('A later edit in another tab prevents silent overwrite', () => {
  const app = workspace();
  app.click('own');
  app.click('add');
  app.storage.set('seat-radar-v1-own','[]');
  app.submit(Radar.demo('2026-12-21')[0]);
  assert.match(app.get('#error').textContent,/другой вкладке/);
  assert.equal(app.storage.get('seat-radar-v1-own'),'[]');
});
