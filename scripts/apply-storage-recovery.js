const fs = require('node:fs');
const path = require('node:path');

const appPath = path.join('www', 'app.js');
if (!fs.existsSync(appPath)) throw new Error('Generated app source is missing: ' + appPath);
let app = fs.readFileSync(appPath, 'utf8');

const stateAnchor = 'let currentUser=null,db=fresh(),saleLines=[],purchaseLines=[];';
if (!app.includes(stateAnchor)) throw new Error('Account state anchor changed; refusing to patch storage recovery.');
if (!app.includes('let dbLoadError=null;')) app = app.replace(stateAnchor, stateAnchor + '\nlet dbLoadError=null;');

const readStart = app.indexOf('function readDB(){');
const readEnd = app.indexOf('\nfunction getAccounts()', readStart);
if (readStart < 0 || readEnd < 0) throw new Error('Local storage reader anchors changed; refusing to patch.');

const storageFunctions = [
  'function readDB(){',
  '  dbLoadError=null;',
  '  try {',
  '    const raw=localStorage.getItem(accountDBKey());',
  '    if(raw===null)return fresh();',
  '    const saved=JSON.parse(raw);',
  "    if(!saved||typeof saved!=='object'||Array.isArray(saved))throw new Error('Stored business data is not a valid object.');",
  "    for(const key of ['sales','products','parties'])if(!Array.isArray(saved[key]))throw new Error('Stored business data is missing '+key+'.');",
  "    if(saved.settings!==undefined&&(!saved.settings||typeof saved.settings!=='object'||Array.isArray(saved.settings)))throw new Error('Stored business settings are invalid.');",
  "    if(saved.seq!==undefined&&(!saved.seq||typeof saved.seq!=='object'||Array.isArray(saved.seq)))throw new Error('Stored invoice sequence is invalid.');",
  "    if(saved.txnSeq!==undefined&&(!saved.txnSeq||typeof saved.txnSeq!=='object'||Array.isArray(saved.txnSeq)))throw new Error('Stored transaction sequence is invalid.');",
  "    for(const key of ['purchases','payments','expenses'])if(saved[key]!==undefined&&!Array.isArray(saved[key]))throw new Error('Stored business data is invalid: '+key+'.');",
  '    const data={...fresh(),...saved,settings:{...fresh().settings,...(saved.settings||{})},seq:{...fresh().seq,...(saved.seq||{})}};',
  "    if(data.settings.name==='Seva Hardware')data.settings.name='My Business';",
  '    return data;',
  '  } catch(e) { dbLoadError=e; return fresh(); }',
  '}',
  'function saveDB(allowCorruptReplace=false){',
  "  if(dbLoadError&&!allowCorruptReplace){toast('Stored data could not be read. No changes were saved. Restore a valid JSON backup or explicitly reset this account.');return false}",
  '  try{localStorage.setItem(accountDBKey(),JSON.stringify(db));dbLoadError=null;renderAll();return true}',
  "  catch(e){toast('Storage full or unavailable. Export a backup and free phone storage.');return false}",
  '}'
].join('\n');
app = app.slice(0, readStart) + storageFunctions + app.slice(readEnd);

function insertGuard(anchor, guard, label) {
  const count = app.split(anchor).length - 1;
  if (count !== 1) throw new Error(label + ' anchor count was ' + count);
  app = app.replace(anchor, anchor + guard);
}
insertGuard(
  'async function backup(){',
  "if(dbLoadError){toast('Backup is blocked because stored data could not be read. Restore a valid backup first.');return}",
  'Backup'
);
insertGuard(
  'function csv(){',
  "if(dbLoadError){toast('CSV export is blocked because stored data could not be read. Restore a valid backup first.');return}",
  'CSV export'
);

const restoreAnchor = 'if(saveDB())location.reload();else db=previous';
if (app.split(restoreAnchor).length - 1 !== 1) throw new Error('Restore save anchor changed.');
app = app.replace(restoreAnchor, 'if(saveDB(true))location.reload();else db=previous');

const resetAnchor = 'db=fresh();saleLines=[];purchaseLines=[];location.reload()';
if (app.split(resetAnchor).length - 1 !== 1) throw new Error('Explicit reset anchor changed.');
app = app.replace(resetAnchor, 'db=fresh();dbLoadError=null;saleLines=[];purchaseLines=[];location.reload()');

const enterStart = app.indexOf('function enterAccount(acc){');
const enterEnd = app.indexOf('\nfunction boot()', enterStart);
if (enterStart < 0 || enterEnd < 0) throw new Error('Account entry anchors changed.');
let enterFunction = app.slice(enterStart, enterEnd);
if (!enterFunction.includes('init()}')) throw new Error('Account entry initialization anchor changed.');
enterFunction = enterFunction.replace(
  'init()}',
  "init();if(dbLoadError)toast('Stored data could not be read. Existing records were not overwritten. Restore a valid JSON backup before saving.')}"
);
app = app.slice(0, enterStart) + enterFunction + app.slice(enterEnd);

if (!app.includes('function saveDB(allowCorruptReplace=false)') ||
    !app.includes('if(saveDB(true))location.reload()') ||
    !app.includes('if(dbLoadError){toast(')) {
  throw new Error('Storage corruption protection was not applied completely.');
}
fs.writeFileSync(appPath, app);
console.log('Added local-storage corruption detection, write/export protection and explicit restore recovery.');
