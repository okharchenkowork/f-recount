import {centsMode,showCurrencyCents,setCentsMode,initialState,resetFinancialData,resetMonthAccounting,validate,calculate,month,monthOf,dayOf,localDay,minor,keypadTotal,keypadNext,uid,budgetFor,spentFor,targetFor,setDynamicSpent,setCategoryPlans,closeCategoryBudget,canUndoCategoryClose,undoCategoryClose,setCategorySpent,addTemporaryCategory,incomeGroups,incomeRecipients,recipientNames,recipientInUse,updateIncomeRecipients,distribute,undoAllocation,removeCategoryDetail,moneyIn,savingsTotal,savingsCurrencies,savingsGroups,saveSavingEntry,deleteSavingEntry,daysInMonth,dynamicPeriod,GROUPS,categoryFolders,updateCategoryFolder,removeCategoryFolder,assignCategoryFolder,categoryRootItems,reorderCategoryLevel,setCategoryKind} from './finance.js';
import {MonoClient,applyBankBalances,bankRefreshAllowed,validateBankMapping,storageBankIds,selectableBankSources,duplicateBankSources,setBankMapping,MAX_BANK_SOURCES,monoMenuMode,selectableSavingJars,savingJarId,hasSavingJarLinks,savingJarUses,setSavingJarLink,unlinkSavingJar,clearSavingJarLinks,applySavingJarBalances} from './mono.js';
import {GoogleDrive,makeSnapshot,decideSync,hasLocalEdits,isSameAccount} from './drive.js';
import {ServerAuth} from './auth.js';
const $=s=>document.querySelector(s),app=$('#app'),nav=$('#nav'),overlay=$('#overlay'),modal=overlay.querySelector('.modal'),toastNode=$('#toast');
const tg=window.Telegram?.WebApp;const namespace='finance-v1:'+String(tg?.initDataUnsafe?.user?.id||'local');const key=k=>namespace+':'+k;
const read=(k,fallback)=>{try{if(k==='db'||k==='drive-meta'){const record=JSON.parse(localStorage.getItem(key('record')));if(record&&record[k]!=null)return record[k]}return JSON.parse(localStorage.getItem(key(k)))??fallback}catch{return fallback}};
const persist=(k,v)=>localStorage.setItem(key(k),JSON.stringify(v));
// Theme is a local preference, not a mutation of the financial database.
const APPEARANCE_THEMES={
 purple:{label:'Стандартная фиолетовая',top:'#1b1b42',bottom:'#ebe4f6',browser:'#1d1d45'},
 light:{label:'Классическая светлая',top:'#f2f2f5',bottom:'#f2f2f5',browser:'#f2f2f5'},
 dark:{label:'Классическая тёмная',top:'#313338',bottom:'#313338',browser:'#313338'}
};
const validTheme=v=>typeof v==='string'&&Object.hasOwn(APPEARANCE_THEMES,v);
let appearanceTheme=read('appearance-theme','purple');if(!validTheme(appearanceTheme))appearanceTheme='purple';
document.documentElement.dataset.theme=appearanceTheme;
let state;try{state=validate(read('db',initialState()))}catch{state=initialState()}
const authServer=new ServerAuth(tg);let authPending=null,authUrl='',authBusy=false,authChecking=null;
let meta=read('drive-meta',{accountId:null,accountLabel:'',base:null,dirty:!!read('sync',{}).dirty||hasLocalEdits(state),pending:null,lastSuccess:null}),drive=null,driveExpires=0,mutationVersion=0,screen='balance',balancePage=0,incomePage=0,group=0,sort='date',second=false,editing=false,refreshing=false,syncing=false,syncTimer=null,conflict=null,bankAccounts=[],bankConnected=false,bankMappingOpen=false,monoBusy=false,lastSyncLabel='',toastTimer;
const esc=(s='')=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const iconPaths={wallet:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 9h18M16 13h5"/>',layers:'<path d="m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',gear:'<path d="m10 3-1 3-3 1-3 4 2 2v3l4 3 3-1 3 2 4-3v-3l2-3-3-4-3-1-1-3z"/><circle cx="12" cy="12" r="3"/>',card:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M5 15h4"/>',cash:'<rect x="2" y="5" width="20" height="14" rx="1"/><circle cx="12" cy="12" r="4"/><path d="M5 9v6m14-6v6"/>',edit:'<path d="m4 20 4-1L20 7l-3-3L5 16l-1 4Zm10-13 3 3"/>',compare:'<path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/>',sort:'<path d="M3 5h18M6 12h12m-8 7h4"/>',home:'<path d="m3 11 9-8 9 8v10h-6v-7H9v7H3z"/>',star:'<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/>',saving:'<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 9.5h19M6 15h4M13 15h2.5"/>',done:'<path d="m5 12 4 4L19 6"/>',undo:'<path d="M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2"/>',trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"/>',plus:'<path d="M12 5v14M5 12h14"/>',link:'<g transform="rotate(-45 12 12)"><path d="M9 17H7a5 5 0 0 1 0-10h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8"/></g>',chevron:'<path d="m9 5 7 7-7 7"/>',refresh:'<path d="M18.2 6.8A8 8 0 1 0 19.1 15.7"/><path d="M21 10 15.5 8.8 19.4 4.6Z" fill="currentColor" stroke="none"/>',down:'<path d="m6 9 6 6 6-6"/>'};const ico=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${iconPaths[n]||''}</svg>`;
const currency=()=>second?state.settings.secondary:state.settings.primary;
const symbol=c=>({UAH:'₴',USD:'$',EUR:'€',GBP:'£',PLN:'zł'}[c]||c);
const fmtNum=(n,places=2)=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:places,minimumFractionDigits:0}).format(n);
// Missing setting is the default (no fractional digits); never alter stored minor units.
const showCents=(code=currency())=>showCurrencyCents(state.settings,code);
const fmtMoneyNum=(n,code=currency())=>{const places=showCents(code)?2:0;return fmtNum(Math.abs(n)<.5*10**-places?0:n,places)};
function fmt(value,source='UAH',code=currency(),sign=false){const n=moneyIn(value,source,code,state.rates);if(n===null)return 'нет курса';return `${source!==code&&code!=='USD'?'≈':''}${sign&&n>=(showCents(code) ? .005 : .5)?'+':''}${fmtMoneyNum(n,code)} ${symbol(code)}`}
function plain(v,source='UAH'){const n=moneyIn(v,source,currency(),state.rates);return n===null?'—':fmtMoneyNum(n)}
const valueInput=v=>(v/100).toFixed(2).replace(/\.00$/,'');const mono=new MonoClient();const configReady=()=>!!drive?.token&&Date.now()<driveExpires;
const timeLabel=x=>x?new Intl.DateTimeFormat('ru-RU',{hour:'numeric',minute:'2-digit'}).format(new Date(x)):'—';
function notice(text){toastNode.textContent=text;toastNode.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastNode.hidden=true,3800)}
function closingStatus(){try{if(meta.accountId&&!meta.paused&&(meta.dirty||meta.pending))tg?.enableClosingConfirmation?.();else tg?.disableClosingConfirmation?.()}catch{}}
function scheduleSync(){clearTimeout(syncTimer);syncTimer=setTimeout(()=>syncNow().catch(e=>{lastSyncLabel=e.message;render()}),1100)}
function saveLocal(dirty=true){if(dirty){mutationVersion++;meta.dirty=true}rememberMeta();if(dirty&&!meta.paused&&(meta.accountId||configReady()))scheduleSync()}
function change(fn){try{fn();saveLocal();render();return true}catch(e){notice(e.message);return false}}
// The system keyboard can shrink/pan the visible area without changing the layout
// viewport (iOS/Telegram), or resize the entire webview (Android). Keep the page
// behind the dialog stationary and size the dialog to the actual visible rectangle.
const root=document.documentElement;
// Phones use their native portrait viewport. Desktop keeps the whole app,
// including fixed sheets, within the same phone-shaped frame.
const mobileLayout=['ios','android'].includes(tg?.platform)||
 navigator.userAgentData?.mobile===true||/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||
 (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
root.dataset.appLayout=mobileLayout?'mobile':'desktop';
const orientationNotice=$('#orientation-notice')||Object.assign(document.body.appendChild(document.createElement('div')),{id:'orientation-notice',role:'status',innerHTML:'<div class="orientation-phone" aria-hidden="true"></div><strong>Поверните устройство вертикально</strong><span>Приложение работает в портретном режиме.</span>'});
const landscapeViewport=matchMedia('(orientation: landscape)');
function updatePortraitLayout(){
 // A native keyboard can shrink the viewport without rotating the phone.
 // Prefer the physical orientation when the browser exposes it.
 const angle=window.orientation,physical=window.screen.orientation?.type;
 const landscape=typeof angle==='number'?Math.abs(angle)%180===90:
  /^(portrait|landscape)/.test(physical||'')?physical.startsWith('landscape'):landscapeViewport.matches;
 const blocked=mobileLayout&&landscape;
 root.classList.toggle('portrait-blocked',blocked);
 orientationNotice.hidden=!blocked;
}
updatePortraitLayout();
window.addEventListener('resize',updatePortraitLayout,{passive:true});
window.addEventListener('orientationchange',updatePortraitLayout,{passive:true});
window.screen.orientation?.addEventListener?.('change',updatePortraitLayout);
landscapeViewport.addEventListener?.('change',updatePortraitLayout);
// No shortcut or keypad input should reach the hidden interface.
document.addEventListener('keydown',e=>{if(root.classList.contains('portrait-blocked')){e.preventDefault();e.stopImmediatePropagation()}},true);
let modalPage=null,modalViewportFrame=0;
function visibleRect(){
 const vv=window.visualViewport;
 const height=vv?.height||window.innerHeight;
 const width=vv?.width||window.innerWidth;
 const top=vv?.offsetTop||0,left=vv?.offsetLeft||0;
 if(mobileLayout)return {height,width,top,left};
 const frame=document.body.getBoundingClientRect();
 const frameLeft=Math.max(frame.left,left),frameRight=Math.min(frame.right,left+width);
 return {height,width:Math.max(0,frameRight-frameLeft),top,left:frameLeft};
}
function textFocus(){
 const el=document.activeElement;
 return el&&modal.contains(el)&&el.matches('textarea:not([readonly]),input:not([readonly]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]):not([type=button]):not([type=submit]),[contenteditable="true"]')?el:null;
}
function keepModalFieldVisible(field){
 if(!field||!modal.contains(field))return;
 const scroller=field.closest('.expense-sheet-body')||modal;
 const r=field.getBoundingClientRect(),box=scroller.getBoundingClientRect(),gap=12;
 // Scroll only the modal, never scrollIntoView() on the document itself.
 if(r.bottom>box.bottom-gap)scroller.scrollTop+=r.bottom-box.bottom+gap;
 else if(r.top<box.top+gap)scroller.scrollTop-=box.top+gap-r.top;
}
function updateModalViewport(){
 modalViewportFrame=0;
 if(!modalPage||overlay.hidden)return;
 const rect=visibleRect(),focused=textFocus();
 if(Math.abs(rect.width-modalPage.width)>40&&(window.visualViewport?.scale||1)<=1.05){
  modalPage.width=rect.width;modalPage.height=rect.height;
 }
 const shortened=modalPage.height-rect.height>Math.max(90,modalPage.height*.16);
 const keyboard=shortened&&(!!focused||modalPage.keyboard);
 if(!keyboard&&!focused)modalPage.height=rect.height;
 modalPage.keyboard=keyboard;
 for(const [name,value] of Object.entries(rect))root.style.setProperty('--visible-'+name,value+'px');
 overlay.classList.toggle('keyboard-open',keyboard);
 root.classList.toggle('native-keyboard-open',keyboard);
 if(keyboard||focused)keepModalFieldVisible(focused);
}
function scheduleModalViewport(){
 if(modalPage&&!modalViewportFrame)modalViewportFrame=requestAnimationFrame(updateModalViewport);
}
function lockModalPage(){
 if(modalPage)return;
 const rect=visibleRect(),scrollY=window.scrollY;
 modalPage={scrollY,height:rect.height,width:rect.width,keyboard:false};
 root.style.setProperty('--modal-page-top',-scrollY+'px');
 root.style.setProperty('--modal-page-height',window.innerHeight+'px');
 root.style.setProperty('--modal-scrollbar-gap',Math.max(0,window.innerWidth-root.clientWidth)+'px');
 root.classList.add('modal-page-locked');
}
function unlockModalPage(){
 if(!modalPage)return;
 const scrollY=modalPage.scrollY;modalPage=null;
 if(modalViewportFrame){cancelAnimationFrame(modalViewportFrame);modalViewportFrame=0}
 overlay.classList.remove('keyboard-open');
 root.classList.remove('modal-page-locked','native-keyboard-open');
 for(const name of ['modal-page-top','modal-page-height','modal-scrollbar-gap','visible-height','visible-width','visible-top','visible-left'])root.style.removeProperty('--'+name);
 window.scrollTo(0,scrollY);
}
// The backdrop is a separate, stationary layer. Only its opacity changes;
// the panel moves independently without animating the blur radius or page.
const modalShade=document.createElement('div');
modalShade.className='modal-shade';modalShade.setAttribute('aria-hidden','true');
const modalFullSurface=document.createElement('div');
modalFullSurface.className='modal-full-surface';modalFullSurface.setAttribute('aria-hidden','true');
overlay.prepend(modalShade,modalFullSurface);
let expenseSheetMotion=[],expenseSheetGeneration=0,expenseSheetClosing=false;
const expenseMotionAllowed=()=>typeof modal.animate==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
const sheetMotionActive=()=>expenseSheetMotion.some(a=>a.pending||a.playState==='running');
// Canonical, editable motion profile for every dialog/sheet. See MOTION.md.
const DIALOG_MOTION=Object.freeze({
 preparationFrames:2,
 open:{travelPx:76,durationMs:304,easing:'cubic-bezier(.24,.1,.36,1)',
  revealEnd:.72,revealEasing:'cubic-bezier(.33,0,.55,1)'},
 close:{travelPx:56,durationMs:252,easing:'linear',minInterruptedMs:140,minInterruptedTravelPx:24},
 backdrop:{blurPx:5,openOpacity:1,openTimeRatio:1,closeTimeRatio:1,openEasing:'cubic-bezier(.24,.1,.36,1)',closeEasing:'linear',resumeMs:400},
 fullSurface:{openStart:.45,closeEnd:.55},
 resize:{minMs:400,maxMs:760,msPerPx:.6,bodyFadeMaxMs:280,bodyStartOpacity:.94,bodyEasing:'ease-out'}
});
modalShade.style.setProperty('--dialog-blur-radius',DIALOG_MOTION.backdrop.blurPx+'px');
modalShade.style.setProperty('--dialog-shade-opacity',DIALOG_MOTION.backdrop.openOpacity);
// All panel heights share the measured empty savings-link reference.
const sheetTravel=()=>DIALOG_MOTION.open.travelPx;
const sheetDuration=()=>DIALOG_MOTION.open.durationMs;
const sheetCloseTravel=()=>DIALOG_MOTION.close.travelPx;
const sheetEase=DIALOG_MOTION.open.easing, sheetCloseEase=DIALOG_MOTION.close.easing;
// Start a new overlay after the configured compositing/preparation frames.
function afterDialogFrames(frames,callback){
 if(frames<=0)queueMicrotask(callback);
 else requestAnimationFrame(()=>afterDialogFrames(frames-1,callback));
}
function sheetPanelFade(element,from,duration,opening){
 const frames=opening
  ?[{opacity:from,offset:0,easing:DIALOG_MOTION.open.revealEasing},{opacity:1,offset:DIALOG_MOTION.open.revealEnd},{opacity:1,offset:1}]
  :[{opacity:from,offset:0},{opacity:0,offset:1}];
 return element.animate(frames,{duration,fill:'both'});
}
function sheetSurfaceFade(from,to,duration){
 // Preserve the full-screen safe-area color at rest; reveal the shade on exit.
 const frames=to===1
  ?[{opacity:from,offset:0},{opacity:from,offset:DIALOG_MOTION.fullSurface.openStart,easing:sheetEase},{opacity:1,offset:1}]
  :[{opacity:from,offset:0},{opacity:0,offset:DIALOG_MOTION.fullSurface.closeEnd},{opacity:0,offset:1}];
 return modalFullSurface.animate(frames,{duration,fill:'both'});
}
function stopExpenseSheetMotion(){
 expenseSheetGeneration++;
 for(const animation of expenseSheetMotion)animation.cancel();
 expenseSheetMotion=[];expenseSheetClosing=false;modal.inert=false;textPad.inert=false;modal.style.removeProperty('height');overlay.classList.remove('modal-moving','modal-preparing');
}
function finishModalMotion(animations,generation){
 expenseSheetMotion=animations;if(animations.length)overlay.classList.add('modal-moving');
 Promise.allSettled(animations.map(a=>a.finished)).then(()=>{
  if(expenseSheetGeneration!==generation)return;
  expenseSheetMotion=[];for(const a of animations)a.cancel();
  overlay.classList.remove('modal-moving','modal-preparing');scheduleTextCaret();
 });
}
function finishModalClose(){
 stopExpenseSheetMotion();
 hideTextPad();
 if(modal.contains(document.activeElement))document.activeElement.blur();
 overlay.hidden=true;overlay.classList.remove('category-editor-full','expense-sheet');modal.innerHTML='';unlockModalPage();tg?.BackButton?.hide?.();
}
function closeModal(immediate=false){
 if(expenseSheetClosing&&immediate!==true)return;
 if(immediate===true||overlay.hidden||overlay.classList.contains('modal-preparing')||!expenseMotionAllowed()){
  finishModalClose();return
 }
 const height=modal.getBoundingClientRect().height,computed=getComputedStyle(modal);
 const transform=computed.transform==='none'?'translate3d(0,0,0)':computed.transform;
 const opacity=Number(computed.opacity),shadeOpacity=Number(getComputedStyle(modalShade).opacity),surfaceOpacity=Number(getComputedStyle(modalFullSurface).opacity);
 const separatePad=!textPad.hidden&&textPad.parentElement===overlay,padStyle=separatePad?getComputedStyle(textPad):null;
 const padTransform=padStyle?.transform==='none'?'translate3d(0,0,0)':padStyle?.transform,padOpacity=Number(padStyle?.opacity||1);
 stopExpenseSheetMotion();overlay.classList.add('modal-moving');expenseSheetClosing=true;modal.inert=true;textPad.inert=true;
 // If the list was mid-resize, freeze its current height just once.
 modal.style.height=height+'px';
 textCaret.hidden=true;textHighlight.hidden=true;
 let startY=0;try{startY=new DOMMatrixReadOnly(transform).m42}catch{}
 const closeDistance=Math.max(sheetCloseTravel(),startY+DIALOG_MOTION.close.minInterruptedTravelPx);
 const generation=expenseSheetGeneration,duration=Math.max(DIALOG_MOTION.close.minInterruptedMs,Math.round((closeDistance-startY)*DIALOG_MOTION.close.durationMs/DIALOG_MOTION.close.travelPx));
 const options={duration,easing:sheetCloseEase,fill:'both'};
 const slide=modal.animate([{transform},{transform:`translate3d(0,${closeDistance}px,0)`}],options);
 const panelFade=sheetPanelFade(modal,opacity,duration,false);
 const shade=modalShade.animate([{opacity:shadeOpacity},{opacity:0}],{...options,duration:duration*DIALOG_MOTION.backdrop.closeTimeRatio,easing:DIALOG_MOTION.backdrop.closeEasing});
 expenseSheetMotion=[slide,panelFade,shade];
 if(surfaceOpacity>0)expenseSheetMotion.push(sheetSurfaceFade(surfaceOpacity,0,duration));
 if(separatePad)expenseSheetMotion.push(textPad.animate([{transform:padTransform},{transform:'translate3d(0,'+closeDistance+'px,0)'}],options),sheetPanelFade(textPad,padOpacity,duration,false));
 Promise.allSettled(expenseSheetMotion.map(a=>a.finished)).then(()=>{if(expenseSheetGeneration===generation)finishModalClose()});
}
function openModal(title,body,full=false){
 const visible=!overlay.hidden,wasClosing=expenseSheetClosing,wasPreparing=overlay.classList.contains('modal-preparing');
 const wasSheet=visible&&overlay.classList.contains('expense-sheet'),wasFull=visible&&overlay.classList.contains('category-editor-full');
 const motion=expenseMotionAllowed();
 const resize=full==='expense'&&wasSheet&&!wasClosing&&motion;
 const oldHeight=resize?modal.getBoundingClientRect().height:0;
 const modeChanged=visible&&(wasSheet!==(full==='expense')||wasFull!==(full===true));
 const oldTransform=visible?getComputedStyle(modal).transform:'none',oldOpacity=visible?Number(getComputedStyle(modal).opacity):.96;
 const wasMoving=visible&&sheetMotionActive()&&oldTransform!=='none'&&oldTransform!=='matrix(1, 0, 0, 1, 0, 0)';
 const hadSeparatePad=visible&&!textPad.hidden&&textPad.parentElement===overlay;
 const oldPadTransform=hadSeparatePad?getComputedStyle(textPad).transform:'none';
 const oldPadOpacity=hadSeparatePad?Number(getComputedStyle(textPad).opacity):.96;
 const enter=motion&&(!visible||wasPreparing||wasClosing||modeChanged||wasMoving);
 const prepareEntrance=motion&&(!visible||wasPreparing);
 const shadeFrom=visible?Number(getComputedStyle(modalShade).opacity):0;
 const surfaceFrom=visible?Number(getComputedStyle(modalFullSurface).opacity):0;
 stopPageMotion();
 stopPagerTransitions();
 finishBalanceScroll(true);
 stopExpenseSheetMotion();
 hideTextPad();
 cancelPendingPullRefresh();
 lockModalPage();
 overlay.classList.toggle('category-editor-full',full===true);
 overlay.classList.toggle('expense-sheet',full==='expense');
 if(prepareEntrance)overlay.classList.add('modal-moving','modal-preparing');
 modal.innerHTML=`<button class="close" aria-label="Закрыть" data-action="close">×</button><h2 id="modal-title">${esc(title)}</h2>${body}`;
 if(full==='expense')arrangeExpenseSheet();
 prepareTextFields();overlay.hidden=false;tg?.BackButton?.show?.();modal.scrollTop=0;updateModalViewport();
 if(motion){
  const generation=expenseSheetGeneration;
  // Measure after the caller completes the header, fields and keyboard,
  // before the first paint. No per-frame layout for entering/leaving.
  const startMotion=()=>{
   if(expenseSheetGeneration!==generation||overlay.hidden)return;
   const animations=[];
   const separatePad=!textPad.hidden&&textPad.parentElement===overlay;
   if(enter){
    const duration=sheetDuration(),distance=sheetTravel();
    const resume=visible&&!wasPreparing&&!modeChanged&&(wasClosing||wasMoving);
    const from=resume&&oldTransform!=='none'?oldTransform:'translate3d(0,'+distance+'px,0)';
    const options={duration,easing:sheetEase,fill:'both'};
    animations.push(modal.animate([{transform:from},{transform:'translate3d(0,0,0)'}],options));
    // Fade and lift together over most of the entrance.
    animations.push(sheetPanelFade(modal,resume?oldOpacity:0,duration,true));
    if(separatePad){
     const padFrom=resume&&hadSeparatePad&&oldPadTransform!=='none'?oldPadTransform:from;
     animations.push(textPad.animate([{transform:padFrom},{transform:'translate3d(0,0,0)'}],options));
     animations.push(sheetPanelFade(textPad,resume&&hadSeparatePad?oldPadOpacity:0,duration,true));
    }
    if(shadeFrom<DIALOG_MOTION.backdrop.openOpacity||!visible)animations.push(modalShade.animate([{opacity:shadeFrom},{opacity:DIALOG_MOTION.backdrop.openOpacity}],{...options,duration:duration*DIALOG_MOTION.backdrop.openTimeRatio,easing:DIALOG_MOTION.backdrop.openEasing}));
   }else if(resize){
    // Internal list/form changes use one height transition; the backdrop
    // remains stationary and the entire panel does not replay its entrance.
    const newHeight=modal.getBoundingClientRect().height,difference=Math.abs(oldHeight-newHeight);
    const duration=Math.min(DIALOG_MOTION.resize.maxMs,Math.max(DIALOG_MOTION.resize.minMs,DIALOG_MOTION.resize.minMs+difference*DIALOG_MOTION.resize.msPerPx));
    if(difference>1)animations.push(modal.animate([{height:oldHeight+'px'},{height:newHeight+'px'}],{duration,easing:sheetEase}));
    const body=modal.querySelector('.expense-sheet-body');
    if(body)animations.push(body.animate([{opacity:DIALOG_MOTION.resize.bodyStartOpacity},{opacity:1}],{duration:Math.min(DIALOG_MOTION.resize.bodyFadeMaxMs,duration),easing:DIALOG_MOTION.resize.bodyEasing,fill:'both'}));
   }else if(separatePad&&!hadSeparatePad){
    const duration=sheetDuration();
    animations.push(textPad.animate([{transform:'translate3d(0,'+sheetTravel()+'px,0)'},{transform:'translate3d(0,0,0)'}],{duration,easing:sheetEase,fill:'both'}));
    animations.push(sheetPanelFade(textPad,0,duration,true));
   }
   if(!enter&&shadeFrom<DIALOG_MOTION.backdrop.openOpacity)animations.push(modalShade.animate([{opacity:shadeFrom},{opacity:DIALOG_MOTION.backdrop.openOpacity}],{duration:DIALOG_MOTION.backdrop.resumeMs,easing:DIALOG_MOTION.backdrop.openEasing,fill:'both'}));
   // A full-screen editor keeps its original safe-area surface at rest,
   // but reveals the same blurred backdrop as the savings sheets in motion.
   const surfaceTo=full===true?1:0;
   if(surfaceFrom!==surfaceTo)animations.push(sheetSurfaceFade(surfaceFrom,surfaceTo,sheetDuration()));
   finishModalMotion(animations,generation);
   overlay.classList.remove('modal-preparing');
  };
  // Keep the newly exposed overlay transparent for one painted frame so
  // WebKit has a chance to prepare the separate panel/blur layers. No flash.
  if(prepareEntrance)afterDialogFrames(DIALOG_MOTION.preparationFrames,startMotion);
  else queueMicrotask(startMotion);
 }
}
// Category expense dialogs are bottom sheets. Only their content scrolls;
// Both kinds of keyboard and their actions stay at the bottom.
function arrangeExpenseSheet(){
 const pad=modal.querySelector('.category-edit-keypad');
 const keys=modal.querySelector('.keypad');
 let keyboard=null,actions=null,preview=null;
 if(keys){
  keyboard=keys.closest('.detail-keyboard-frame');
  if(!keyboard){
   keyboard=document.createElement('div');keyboard.className='detail-keyboard-frame';
   const stage=document.createElement('div');stage.className='detail-keyboard-stage';
   stage.append(keys);keyboard.append(stage);
  }
  actions=pad?.querySelector('.button-row')||modal.querySelector('.button-row');
  preview=modal.querySelector('#dynamic-plan-summary');
  keyboard.remove();actions?.remove();preview?.remove();pad?.remove();
 }
 const body=document.createElement('div');body.className='expense-sheet-body';
 body.append(...modal.childNodes);modal.append(body);
 if(keyboard){
  const footer=document.createElement('div');
  // Retain the numeric keypad container for input dispatch; plan-only forms
  // use their own dispatch path rather than the expense editor.
  footer.className=pad?'category-edit-keypad expense-sheet-footer':'expense-sheet-footer';
  if(preview)footer.append(preview);
  if(actions)footer.append(actions);
  footer.append(keyboard);modal.append(footer);
 }
}
function openExpenseModal(title,body){openModal(title,body,'expense')}
window.visualViewport?.addEventListener('resize',scheduleModalViewport,{passive:true});
window.visualViewport?.addEventListener('scroll',scheduleModalViewport,{passive:true});
window.addEventListener('resize',scheduleModalViewport,{passive:true});
modal.addEventListener('focusin',scheduleModalViewport);
modal.addEventListener('focusout',scheduleModalViewport);
const button=(label,action,cls='solid',attrs='')=>`<button class="${cls}" data-action="${action}" ${attrs}>${label}</button>`;
const formField=(label,id,value='',type='text',extra='')=>`<label>${esc(label)}<input id="${id}" type="${type}" value="${esc(value)}" ${type==='text'&&!/inputmode=/.test(extra)?'data-textpad inputmode="none"':''} ${extra}></label>`;
const amountField=(label,id,v=0)=>formField(label,id,valueInput(v),'text','inputmode="decimal" autocomplete="off"');
const get=id=>modal.querySelector('#'+id)?.value??'';const check=id=>!!modal.querySelector('#'+id)?.checked;const required=(x,what)=>{x=x.trim();if(!x)throw Error('Укажите '+what);return x};const nonnegative=(x)=>{const n=minor(x);if(n<0)throw Error('Сумма не может быть отрицательной');return n};
// Text fields use an in-app keyboard; readonly on touch devices prevents iOS
// from bringing up its system keyboard even when inputmode=none is ignored.
const textPad=document.createElement('section');
textPad.className='textpad';textPad.hidden=true;textPad.setAttribute('aria-label','Текстовая клавиатура');overlay.append(textPad);
const textCaret=document.createElement('i');textCaret.className='textpad-caret';textCaret.hidden=true;textCaret.setAttribute('aria-hidden','true');overlay.append(textCaret);
const textHighlight=document.createElement('i');textHighlight.className='textpad-selection';textHighlight.hidden=true;textHighlight.setAttribute('aria-hidden','true');overlay.append(textHighlight);
const textCaretMeasure=document.createElement('canvas').getContext('2d');let textCaretFrame=0;
const textPadTouch=()=>Boolean(tg?.initData)||navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches;
let textPadField=null,textPadLang='ru',textPadSymbols=false,textPadShift=false,textPadNativeFallback=false,nativeTextField=null;
const TEXT_ROWS={ru:['йцукенгшщзх','фывапролджэ','ячсмитьбю'],en:['qwertyuiop','asdfghjkl','zxcvbnm']};
function prepareTextFields(){
 for(const field of modal.querySelectorAll('input[data-textpad]')){
  field.inputMode='none';field.readOnly=textPadTouch();
  field.setAttribute('autocomplete','off');
  field.setAttribute('autocorrect','off');
  field.setAttribute('spellcheck','false');
  field.setAttribute('autocapitalize','none');
 }
}
// The category metadata screen owns a permanently visible custom keyboard.
function pinnedCategoryPad(field=textPadField){
 return !!field&&field.id==='cat-name'&&modal.contains(field)&&!!field.closest('.category-name-form');
}
function finishTextEditing(){
 if(!pinnedCategoryPad()){hideTextPad(true);return}
 const field=textPadField;
 field.classList.remove('textpad-active');
 if(document.activeElement===field)field.blur();
 textCaret.hidden=true;textHighlight.hidden=true;
}
function hideTextPad(blur=false){
 if(textPadField){textPadField.closest('.expense-note-field')?.classList.remove('active');textPadField.classList.remove('textpad-active');if(blur&&document.activeElement===textPadField)textPadField.blur()}
 if(nativeTextField){
  nativeTextField.inputMode='none';nativeTextField.readOnly=textPadTouch();
  nativeTextField=null;
 }
 textCaret.hidden=true;textHighlight.hidden=true;if(textCaretFrame){cancelAnimationFrame(textCaretFrame);textCaretFrame=0}
 textPadField=null;textPad.hidden=true;textPad.innerHTML='';overlay.classList.remove('textpad-open');root.classList.remove('custom-textpad-open');
 // Detailed expense embeds the same text keyboard inside its fixed numeric slot.
 // Return it to the overlay before a modal replaces its contents.
 const detailSlot=textPad.closest('.detail-keyboard-stage');
 if(detailSlot){
  detailSlot.classList.remove('detail-text-mode');
  const amount=modal.querySelector('[data-action="category-edit-select"][data-field="amount"]');
  if(amount){amount.classList.add('active');amount.setAttribute('aria-pressed','true')}
  overlay.append(textPad);
 }
 textPadShift=false;textPadSymbols=false;textPadNativeFallback=false;
}
function textPadButton(label,action,value='',wide=false){
 const names={shift:'Заглавные буквы',delete:'Удалить',language:'Переключить язык',symbols:'Цифры и символы','more-symbols':'Другие символы',done:'Готово',left:'Курсор влево',right:'Курсор вправо','select-all':'Выделить всё',paste:'Вставить'};
 const icon=action==='language'?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5.3 6.8h13.4M5.3 17.2h13.4"/></svg>':action==='shift'?'<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 3 2.5 12.5h5.7V21h7.6v-8.5h5.7z"/></svg>':action==='delete'?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-7-7zM11.5 9l6 6m0-6-6 6"/></svg>':action==='done'?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5h8v7H4m6-6-6 6 6 6"/></svg>':esc(label);
 return `<button type="button" class="textpad-key${wide?' textpad-wide':''} textpad-${esc(action)}" data-text-key="${esc(action)}" data-value="${esc(value)}" aria-label="${esc(names[action]||label)}"${action==='shift'?' aria-pressed="'+textPadShift+'"':''}>${icon}</button>`;
}
function renderTextPad(){
 const key=v=>textPadButton(v,'insert',v);
 const chars=s=>Array.from(textPadShift?s.toUpperCase():s);
 const row=(values,extra='')=>'<div class="textpad-row '+extra+'">'+values.join('')+'</div>';
 const mode=textPadSymbols?Number(textPadSymbols):0;
 const letters=mode===1?[
  Array.from('1234567890'),Array.from('-/:;()$&@"'),['.',',','?','!',"'",'_']
 ]:mode===2?[
  ['[',']','{','}','#','%','^','*','+','='],
  ['_','\\','|','~','<','>','€','£','₴','•'],
  textPadLang==='ru'?['ё','ъ','і','ї','є','ґ']:['.',',','?','!',"'",'`']
 ]:TEXT_ROWS[textPadLang].map(chars);
 const bottomLabel=mode?(textPadLang==='ru'?'АБВ':'ABC'):'123';
 const thirdLeft=mode?textPadButton(mode===1?'#+=':'123','more-symbols','',true):textPadButton('⇧','shift','',true);
 textPad.dataset.layout=mode?'symbols':textPadLang;
 textPad.innerHTML=`<div class="textpad-toolbar">${textPadButton('←','left')}${textPadButton('→','right')}${textPadButton('Всё','select-all','',true)}${textPadButton('Вставить','paste','',true)}</div>
 ${row(letters[0].map(key),'textpad-first')}${row(letters[1].map(key),'textpad-second')}
 ${row([thirdLeft,...letters[2].map(key),textPadButton('⌫','delete','',true)],'textpad-third')}
 ${row([textPadButton(bottomLabel,'symbols','',true),`<button type="button" class="textpad-key textpad-space" data-text-key="insert" data-value=" " aria-label="Пробел">${textPadLang==='ru'?'ру':'EN'}</button>`,textPadButton('↵','done','',true)],'textpad-bottom')}
 <div class="textpad-footer">${textPadButton('','language','',true)}</div>
 ${textPadNativeFallback?'<div class="textpad-fallback">'+textPadButton('Системный ввод для вставки','native','',true)+'</div>':''}`;
}

function showTextPad(field){
 if(!field?.matches('input[data-textpad]')||!modal.contains(field)||field.disabled||field===nativeTextField)return;
 if(textPadField===field&&!textPad.hidden){if(pinnedCategoryPad(field))field.classList.add('textpad-active');scheduleTextCaret();return;}
 if(textPadField)textPadField.classList.remove('textpad-active');
 if(nativeTextField){nativeTextField.inputMode='none';nativeTextField.readOnly=textPadTouch();nativeTextField=null}
 textPadField=field;textPadField.classList.add('textpad-active');field.closest('.expense-note-field')?.classList.add('active');
 if(['mono-token','saving-currency'].includes(field.id))textPadLang='en';
 textPadShift=false;textPadSymbols=false;textPadNativeFallback=false;
 const detailSlot=(field.id==='detail-note'||(field.id==='tag'&&modal.querySelector('input.income-amount'))||(field.id==='saving-name'&&modal.querySelector('#saving-amount.income-amount'))||(field.id==='temporary-name'&&modal.querySelector('#temporary-amount.income-amount')))?modal.querySelector('.detail-keyboard-stage'):null;
 if(detailSlot){
  detailSlot.append(textPad);detailSlot.classList.add('detail-text-mode');
  const amount=modal.querySelector('[data-action="category-edit-select"][data-field="amount"]');
  if(amount){amount.classList.remove('active');amount.setAttribute('aria-pressed','false')}
 }else overlay.classList.add('textpad-open');
 textPad.hidden=false;root.classList.add('custom-textpad-open');renderTextPad();
 requestAnimationFrame(()=>{if(textPadField===field){keepModalFieldVisible(field);scheduleTextCaret()}});
}
function textSelection(field){
 const n=field.value.length;return [field.selectionStart??n,field.selectionEnd??n];
}
function measureTextField(field){
 const c=getComputedStyle(field),r=field.getBoundingClientRect();
 const left=r.left+parseFloat(c.borderLeftWidth)+parseFloat(c.paddingLeft);
 const right=r.right-parseFloat(c.borderRightWidth)-parseFloat(c.paddingRight);
 textCaretMeasure.font=c.font||[c.fontWeight,c.fontSize,c.fontFamily].join(' ');
 if('letterSpacing' in textCaretMeasure)textCaretMeasure.letterSpacing=c.letterSpacing==='normal'?'0px':c.letterSpacing;
 const width=n=>textCaretMeasure.measureText(field.value.slice(0,n)).width;
 const spare=Math.max(0,right-left-width(field.value.length));
 const align=c.textAlign;
 const textOffset=align==='right'||(align==='end'&&c.direction!=='rtl')?spare:align==='center'?spare/2:0;
 return {c,r,left,right,width,textOffset};
}
function scheduleTextCaret(){
 if(!textCaretFrame)textCaretFrame=requestAnimationFrame(updateTextCaret);
}
function updateTextCaret(){
 textCaretFrame=0;
 const f=textPadField;
 textHighlight.hidden=true;
 if(!f?.readOnly||!modal.contains(f)||textPad.hidden||(pinnedCategoryPad(f)&&!f.classList.contains('textpad-active'))){textCaret.hidden=true;return}
 // The custom caret lives outside the panel. Avoid measuring layout at
 // every frame while the panel moves; the completion measures its final position.
 if(sheetMotionActive()||expenseSheetClosing||overlay.classList.contains('modal-preparing')){textCaret.hidden=true;return}
 const [start,end]=textSelection(f);
 const {c,r,left,right,width,textOffset}=measureTextField(f),m=modal.getBoundingClientRect(),o=overlay.getBoundingClientRect();
 if(r.bottom<=m.top||r.top>=m.bottom){textCaret.hidden=true;return}
 if(start!==end){
  textCaret.hidden=true;
  const height=parseFloat(c.fontSize)*1.28,y=r.top+(r.height-height)/2;
  const x1=Math.max(left,left+textOffset+width(start)-f.scrollLeft),x2=Math.min(right,left+textOffset+width(end)-f.scrollLeft);
  // iOS readonly inputs can carry the selected range without drawing it.
  // Paint only its visible part, clipped to both the input and the modal.
  if(x2>x1&&y>=m.top&&y+height<=m.bottom){
   textHighlight.style.left=(x1-o.left)+'px';textHighlight.style.top=(y-o.top)+'px';
   textHighlight.style.width=(x2-x1)+'px';textHighlight.style.height=height+'px';
   textHighlight.hidden=false;
  }
  return;
 }
 const advance=textOffset+width(start),available=right-left;
 if(advance-f.scrollLeft>available)f.scrollLeft=advance-available+1;
 else if(advance-f.scrollLeft<0)f.scrollLeft=advance;
 const x=Math.max(left,Math.min(right,left+advance-f.scrollLeft));
 const height=parseFloat(c.fontSize)*1.2,y=r.top+(r.height-height)/2;
 if(y<m.top||y+height>m.bottom){textCaret.hidden=true;return}
 textCaret.style.left=(x-o.left)+'px';textCaret.style.top=(y-o.top)+'px';textCaret.style.height=height+'px';
 textCaret.hidden=false;
 // Reset the blink on typing/moving, immediately making the insertion point visible.
 textCaret.classList.remove('textpad-caret-blink');void textCaret.offsetWidth;textCaret.classList.add('textpad-caret-blink');
}
function setTextSelection(field,start,end=start){
 try{field.setSelectionRange(start,end)}catch{}
 scheduleTextCaret();
}
function placeTextCaret(field,x){
 if(!field.readOnly||!Number.isFinite(x)||x===0)return;
 const {left,width,textOffset}=measureTextField(field),target=x-left-textOffset+field.scrollLeft;
 let pos=0,best=Infinity;
 for(let i=0;i<=field.value.length;i++){const d=Math.abs(width(i)-target);if(d<best){best=d;pos=i}}
 setTextSelection(field,pos);
}
// Measure once after the final animation frame too, including interrupted opens.
for(const event of ['animationend','animationcancel'])modal.addEventListener(event,e=>{
 if(e.target===modal&&textPadField&&!textPad.hidden)scheduleTextCaret();
});
modal.addEventListener('scroll',scheduleTextCaret,{passive:true,capture:true});
window.visualViewport?.addEventListener('resize',scheduleTextCaret,{passive:true});
window.addEventListener('resize',scheduleTextCaret,{passive:true});
document.addEventListener('selectionchange',()=>{if(textPadField)scheduleTextCaret()});
function insertTextPad(value='',backspace=false){
 const field=textPadField;if(!field||!modal.contains(field))return;
 if(pinnedCategoryPad(field))field.classList.add('textpad-active');
 let [start,end]=textSelection(field);
 if(backspace&&start===end&&start>0){const last=Array.from(field.value.slice(0,start)).at(-1);start-=last?.length||1}
 const max=field.maxLength>=0?Math.max(0,field.maxLength-(field.value.length-(end-start))):Infinity;
 value=value.replace(/[\r\n]/g,'').slice(0,max);
 field.value=field.value.slice(0,start)+value+field.value.slice(end);
 setTextSelection(field,start+value.length);
 field.dispatchEvent(new Event('input',{bubbles:true}));
 if(textPadShift&&!backspace){textPadShift=false;renderTextPad()}
}
async function textPadAction(action,value){
 const field=textPadField;if(!field||!modal.contains(field))return;
 if(pinnedCategoryPad(field)&&['insert','delete','left','right','select-all','paste'].includes(action)){
  field.classList.add('textpad-active');
  if(!textPadTouch())field.focus({preventScroll:true});
 }
 switch(action){
  case'insert':insertTextPad(value);break;
  case'delete':insertTextPad('',true);break;
  case'left':{const [start,end]=textSelection(field);setTextSelection(field,start===end?Math.max(0,start-1):start);break}
  case'right':{const [start,end]=textSelection(field);setTextSelection(field,start===end?Math.min(field.value.length,end+1):end);break}
  case'select-all':setTextSelection(field,0,field.value.length);break;
  case'language':textPadLang=textPadLang==='ru'?'en':'ru';textPadSymbols=false;textPadShift=false;renderTextPad();break;
  case'symbols':textPadSymbols=textPadSymbols?false:1;textPadShift=false;renderTextPad();break;
  case'more-symbols':textPadSymbols=textPadSymbols===1?2:1;renderTextPad();break;
  case'shift':textPadShift=!textPadShift;renderTextPad();break;
  case'done':finishTextEditing();break;
  case'paste':
   // Clipboard access happens only on the explicit Paste button.
   try{const content=await navigator.clipboard.readText();if(field===textPadField&&modal.contains(field))insertTextPad(content)}
   catch{if(field===textPadField&&modal.contains(field)){if(pinnedCategoryPad(field))notice('Вставка недоступна');else{textPadNativeFallback=true;renderTextPad();notice('Вставка недоступна. При необходимости выберите системный ввод.')}}}break;
  case'native':
   // Explicit fallback for embedded browsers that do not support clipboard reads.
   hideTextPad(true);nativeTextField=field;field.readOnly=false;field.inputMode='text';field.focus({preventScroll:true});break;
 }
}
// Like the Russian iPhone layout, ё and ъ are available by holding е or ь.
const TEXT_ALTERNATES={'е':'ё','Е':'Ё','ь':'ъ','Ь':'Ъ'};
let textPadHoldTimer=0,textPadHeldKey=null,textPadHeldValue='';
function cancelTextPadHold(){
 clearTimeout(textPadHoldTimer);
 if(textPadHeldKey){textPadHeldKey.textContent=textPadHeldKey.dataset.value;textPadHeldKey=null;textPadHeldValue=''}
}
textPad.addEventListener('pointerdown',e=>{
 const key=e.target.closest('[data-text-key]');if(!key)return;
 e.preventDefault();cancelTextPadHold();
 const alt=!textPadSymbols&&textPadLang==='ru'&&TEXT_ALTERNATES[key.dataset.value];
 if(alt)textPadHoldTimer=setTimeout(()=>{if(key.isConnected){textPadHeldKey=key;textPadHeldValue=alt;key.textContent=alt}},420);
});
textPad.addEventListener('pointerup',()=>clearTimeout(textPadHoldTimer));
textPad.addEventListener('pointercancel',cancelTextPadHold);
textPad.addEventListener('click',e=>{
 const key=e.target.closest('[data-text-key]');if(!key)return;
 const value=key===textPadHeldKey?textPadHeldValue:key.dataset.value;
 cancelTextPadHold();textPadAction(key.dataset.textKey,value).catch(()=>notice('Не удалось выполнить ввод'));
});
// Wait for the committed click before changing dialog geometry, so a touch
// cannot move a field away from the finger between focus and click.
let textPadPointerActive=false,textPadPointerTimer=0;
function incomeCustomField(target){
 const field=target.closest?.('.income-entry-field')?.querySelector('input.income-amount,input.income-tag');
 return field&&field!==nativeTextField?field:null;
}
modal.addEventListener('pointerdown',e=>{
 clearTimeout(textPadPointerTimer);textPadPointerActive=true;
 // On iOS a readonly field/label can still invoke native selection/focus
 // scrolling. Keep the existing sheet and keypad intact until the tap commits.
 const field=incomeCustomField(e.target);
 if(field?.readOnly&&textPadTouch())e.preventDefault();
});
modal.addEventListener('pointerup',()=>{textPadPointerTimer=setTimeout(()=>{textPadPointerActive=false},500)});
modal.addEventListener('pointercancel',()=>{clearTimeout(textPadPointerTimer);textPadPointerActive=false});
modal.addEventListener('focusin',e=>{
 if(textPadPointerActive||e.target.matches('.income-sheet-body #source,.income-sheet-body #saving-currency,.income-sheet-body input[type=checkbox],.category-name-form select'))return;
 if(e.target.matches('input[data-textpad]'))showTextPad(e.target);
 else if(e.target.matches('input,select,textarea'))hideTextPad();
});
modal.addEventListener('click',e=>{
 clearTimeout(textPadPointerTimer);textPadPointerActive=false;
 if(e.target.closest('[data-text-key],[data-action=close],[data-action=detail-back],.income-sheet-body #source,.income-sheet-body #saving-currency,.income-sheet-body label:has(#saving-currency),.category-name-form select,.category-name-form label:has(select),.category-name-form .expense-mode-switch'))return;
 const incomeField=incomeCustomField(e.target);
 if(incomeField){
  if(incomeField.id==='saving-amount'&&savingDraft?.linked){e.preventDefault();notice('Сумма обновляется автоматически из Monobank');return}
  // Handle the label and its value as a single tap, without a second
  // synthesized click/focus on the input or a native viewport adjustment.
  e.preventDefault();
  if(incomeField.matches('.income-tag')){
   if(!textPadTouch())incomeField.focus({preventScroll:true});
   else if(document.activeElement!==incomeField&&modal.contains(document.activeElement))document.activeElement.blur();
   if(e.target===incomeField)placeTextCaret(incomeField,e.clientX);
   showTextPad(incomeField);
  }else{
   if(textPadField)hideTextPad(true);
   if(!textPadTouch())incomeField.focus({preventScroll:true});
  }
  return;
 }
 // The recipient, checkboxes, and save button do not toggle the embedded pad.
 if(modal.querySelector('.income-sheet-body')&&e.target.closest('.income-sheet-body,.expense-sheet-footer')&&!e.target.matches('#date'))return;
 const field=e.target.closest('input[data-textpad]');
 if(field){placeTextCaret(field,e.clientX);showTextPad(field);return}
 if(pinnedCategoryPad())return;
 if(e.target.closest('button,select,input:not([data-textpad]),textarea'))hideTextPad(!!modal.querySelector('.detail-keyboard-stage'));
});
modal.addEventListener('paste',e=>{
 if(!textPadField||e.target!==textPadField||!e.clipboardData)return;
 e.preventDefault();insertTextPad(e.clipboardData.getData('text/plain'));
});
modal.addEventListener('keydown',e=>{
 const field=textPadField;if(!field||e.target!==field||!field.readOnly)return;
 if(e.ctrlKey||e.metaKey){if(e.key.toLowerCase()==='a'){e.preventDefault();setTextSelection(field,0,field.value.length)}return}
 if(e.altKey)return;
 if(e.key==='Backspace'){e.preventDefault();insertTextPad('',true)}
 else if(e.key==='Enter'){e.preventDefault();finishTextEditing()}
 else if(e.key.length===1){e.preventDefault();insertTextPad(e.key)}
});
const refreshStatus=document.querySelector('#refresh-status');
const REFRESH_SHIFT=44,REFRESH_MIN_VISIBLE=480,REFRESH_SETTLE_MS=220;
let refreshOrigin=null,refreshMode='idle',refreshPull=0,refreshDragging=false,refreshSettleTimer=0,refreshLabelTimer=0,refreshFadeTimer=0;
function updateRefreshVisual(){
 const visible=screen===refreshOrigin?refreshMode:'idle';
 const aligned=visible==='loading'||visible==='settling';
 const shift=aligned?REFRESH_SHIFT:refreshPull;
 app.classList.toggle('refresh-pulling',refreshDragging&&!aligned);
 app.style.setProperty('--refresh-shift',shift+'px');
 refreshStatus.dataset.state=visible==='loading'?'loading':visible==='success'||visible==='fading'?visible:'idle';
 refreshStatus.setAttribute('aria-hidden',String(refreshStatus.dataset.state==='idle'));
 refreshStatus.setAttribute('aria-label',visible==='loading'?'Обновляем данные':visible==='success'||visible==='fading'?'Обновлено':'');
}
function setRefreshPull(distance,dragging=false){
 if(refreshDragging&&!dragging)app.getBoundingClientRect();
 refreshPull=Math.min(REFRESH_SHIFT,Math.max(0,distance));refreshDragging=dragging;updateRefreshVisual();
}
function cancelPendingPullRefresh(){
 clearTimeout(refreshSettleTimer);refreshSettleTimer=0;
 if(refreshMode==='settling'){refreshMode='idle';refreshOrigin=null}
 setRefreshPull(0);
}
function queuePullRefresh(){
 if(refreshing||refreshSettleTimer)return;
 clearTimeout(refreshLabelTimer);clearTimeout(refreshFadeTimer);
 // Ease from the exact finger position to the loading position first.
 // No native overscroll remains to snap back beneath this animation.
 app.getBoundingClientRect();
 refreshOrigin=screen;refreshMode='settling';refreshPull=0;refreshDragging=false;updateRefreshVisual();
 refreshSettleTimer=setTimeout(()=>{
  refreshSettleTimer=0;
  if(screen!==refreshOrigin||!overlay.hidden){cancelPendingPullRefresh();return}
  refreshAll().catch(x=>notice(x.message));
 },window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:REFRESH_SETTLE_MS);
}
function startRefreshFeedback(){
 clearTimeout(refreshSettleTimer);refreshSettleTimer=0;
 clearTimeout(refreshLabelTimer);clearTimeout(refreshFadeTimer);
 refreshOrigin=screen;refreshMode='loading';refreshPull=0;refreshDragging=false;updateRefreshVisual();
}
function finishRefreshFeedback(success){
 refreshPull=0;refreshDragging=false;refreshMode=success?'success':'idle';updateRefreshVisual();
 if(success){
  refreshLabelTimer=setTimeout(()=>{refreshMode='fading';updateRefreshVisual();
   refreshFadeTimer=setTimeout(()=>{refreshMode='idle';refreshOrigin=null;updateRefreshVisual()},260);
  },1000);
 }else refreshOrigin=null;
}
function refreshHeader(){return refreshing?'Обновляем…':state.lastRefresh?'Обновлено '+timeLabel(state.lastRefresh):'Не обновлялось'}
function balanceRefreshHeader(){
 const date=dayOf(state);
 return esc(refreshHeader())+(date===localDay()?'':` <span class="working-date-indicator">· Дата ${esc(date.split('-').reverse().join('.'))}</span>`);
}
function header(title,deferred=false){
 const balance=title==='Баланс';
 const refresh=`<button class="icon-btn" data-action="refresh" aria-label="Обновить" ${refreshing?'disabled':''}>${ico('refresh')}</button>`;
 return `<header class="head${deferred?' saving-head':!balance?' no-header-action':''}"><div><h1>${esc(title)}</h1>${balance?`<div class="subtle">${balanceRefreshHeader()}</div>`:''}</div>${deferred?`<div class="head-actions">${button(ico('plus'),'saving-add','icon-btn','aria-label="Добавить накопление"')}${button(ico('link'),'saving-link-menu','icon-btn','aria-label="Связать с Monobank"')}${refresh}</div>`:balance?refresh:''}</header>`;
}
// Use display precision for the status only; keep the actual difference for accounting.
function differenceDisplaysZero(d,code=currency()){
 const n=moneyIn(d,'UAH',code,state.rates);
 return n===null?d===0:Math.abs(n)<.5*10**-(showCents(code)?2:0);
}
function diff(c){const d=c.difference;
 if(differenceDisplaysZero(d))return '<button class="difference zero" data-action="difference" aria-label="Баланс сходится. Подробнее о разнице"><strong>Баланс сходится</strong></button>';
 return `<button class="difference ${d>0?'green':''}" data-action="difference"><span>Разница</span><strong>${fmt(d,'UAH',currency(),true)}</strong></button>`}
// Shared pager motion for the balance and income dots, and future dot pagers.
const PAGER_MOTION=Object.freeze({
 dotsMs:240,dotsEase:'cubic-bezier(.4,0,.2,1)',
 outMs:85,outEase:'ease-in',inMs:155,inEase:'ease-out',
 heightMs:300,heightEase:'cubic-bezier(.25,.65,.35,1)',
 returnTopMs:300,returnTopProgress:t=>t*t*(3-2*t)
});
const pagerTransitions=new Map(),pagerIndicatorAnimations=new WeakMap();
const pagerMotionAllowed=()=>typeof app.animate==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
function dots(page,prefix,dark=''){
 return '<div class="dots '+dark+'" data-pager="'+prefix+'" role="group" aria-label="Переключатель страниц">'+[0,1].map(i=>'<button class="'+(page===i?'active':'')+'" aria-label="'+(i===0?'Первая страница':'Вторая страница')+'" aria-pressed="'+(page===i)+'" data-action="'+prefix+'" data-page="'+i+'"></button>').join('')+'</div>'
}
function setPagerDots(pager,next,animate=pagerMotionAllowed()){
 if(!pager)return;
 const buttons=[...pager.querySelectorAll('button[data-page]')];
 const from=buttons.map(btn=>{const c=getComputedStyle(btn);return {width:c.width,backgroundColor:c.backgroundColor}});
 for(const btn of buttons){pagerIndicatorAnimations.get(btn)?.cancel();pagerIndicatorAnimations.delete(btn);const active=Number(btn.dataset.page)===next;btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active))}
 if(!animate)return;
 // Both widths interpolate concurrently in fixed grid slots; the centers
 // and the gap remain constant.
 buttons.forEach((btn,i)=>{
  const c=getComputedStyle(btn),to={width:c.width,backgroundColor:c.backgroundColor};
  if(from[i].width===to.width&&from[i].backgroundColor===to.backgroundColor)return;
  const animation=btn.animate([from[i],to],{duration:PAGER_MOTION.dotsMs,easing:PAGER_MOTION.dotsEase,fill:'both'});
  pagerIndicatorAnimations.set(btn,animation);
  animation.finished.then(()=>{if(pagerIndicatorAnimations.get(btn)===animation){pagerIndicatorAnimations.delete(btn);animation.cancel()}},()=>{});
 });
}
// A new pager registers a state adapter and uses the same switchDotPage helper.
const PAGER_STATE={
 'balance-page':{read:()=>balancePage,set:next=>{balancePage=next}},
 'income-page':{read:()=>incomePage,set:next=>{incomePage=next}}
};
function currentPagerPage(key){return PAGER_STATE[key]?.read()}
function cancelPagerTransition(key,restore=false){
 const job=pagerTransitions.get(key);
 if(!job)return;
 pagerTransitions.delete(key);
 for(const el of job.parts)el.classList.remove('pager-fading-out');
 for(const animation of job.animations)animation.cancel();
 if(restore)setPagerDots(app.querySelector('[data-pager="'+key+'"]'),currentPagerPage(key),false);
}
function stopPagerTransitions(keep=null,settle=false){
 for(const [key,job] of [...pagerTransitions]){
  if(key===keep)continue;
  // An unrelated data refresh must not lose a page choice made just before it.
  if(settle&&!job.committed&&screen==='balance'){
   PAGER_STATE[key]?.set(job.next);
  }
  cancelPagerTransition(key,!settle);
 }
}
function switchDotPage(key,next,parts,commit){
 const current=currentPagerPage(key),existing=pagerTransitions.get(key),pager=app.querySelector('[data-pager="'+key+'"]');
 if(!pager||existing?.next===next||(!existing&&next===current))return;
 const oldParts=parts(),oldOpacity=oldParts.map(el=>Number(getComputedStyle(el).opacity));
 cancelPagerTransition(key);
 const allowed=pagerMotionAllowed();
 setPagerDots(pager,next,allowed);
 if(!allowed){if(next!==current)commit();return}
 const job={next,committed:next===current,parts:oldParts,animations:[]};
 pagerTransitions.set(key,job);
 const finish=()=>{if(pagerTransitions.get(key)===job)cancelPagerTransition(key)};
 const fadeIn=(elements,initial)=>{
  job.parts=elements;
  job.animations=elements.map((el,i)=>el.animate([{opacity:initial[i]??0},{opacity:1}],{duration:PAGER_MOTION.inMs,easing:PAGER_MOTION.inEase,fill:'both'}));
  Promise.allSettled(job.animations.map(a=>a.finished)).then(finish);
 };
 if(next===current){fadeIn(oldParts,oldOpacity);return}
 for(const el of oldParts)el.classList.add('pager-fading-out');
 job.animations=oldParts.map((el,i)=>el.animate([{opacity:oldOpacity[i]},{opacity:0}],{duration:PAGER_MOTION.outMs,easing:PAGER_MOTION.outEase,fill:'both'}));
 Promise.allSettled(job.animations.map(a=>a.finished)).then(()=>{
  if(pagerTransitions.get(key)!==job)return;
  job.committed=true;
  for(const el of oldParts)el.classList.remove('pager-fading-out');
  for(const animation of job.animations)animation.cancel();
  // Swap the content only while it is invisible, then fade the new content.
  // The dot indicator is separate and never translates or fades.
  try{commit();if(pagerTransitions.get(key)===job)fadeIn(parts(),[])}catch(error){cancelPagerTransition(key,true);notice(error.message||'Не удалось переключить страницу')}
 });
}
const NAV_ITEMS=[['balance','Баланс','wallet'],['categories','Категории','layers'],['more','Ещё','more']];
let navMotion=null,pageMotion=null;
function stopPageMotion(){
 if(pageMotion){const animation=pageMotion;pageMotion=null;animation.cancel()}
 root.classList.remove('nav-page-motion');
}
function renderNav(){
 // Keep the buttons in the DOM across renders and bank refreshes.
 const selected=screen;
 if(!nav.querySelector('.nav-pills')){
  nav.innerHTML=`<div class="nav-wrapper"><div class="nav-pills">${NAV_ITEMS.map(([p,n,i])=>`<button class="nav-item" data-action="nav" data-page="${p}">${ico(i)}<span>${n}</span></button>`).join('')}</div><button class="currency" data-action="currency" aria-label="Переключить валюту"><span></span><small></small></button></div>`;
 }
 for(const item of nav.querySelectorAll('.nav-item')){
  const active=item.dataset.page===selected;
  item.classList.toggle('active',active);
  if(active)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');
 }
 const currencyButton=nav.querySelector('.currency');
 currencyButton.querySelector('span').textContent=symbol(currency());
 currencyButton.querySelector('small').textContent=currency();
}
function navigate(next){
 if(!NAV_ITEMS.some(([p])=>p===next))return;
 const changed=next!==screen;
 const direction=Math.sign(NAV_ITEMS.findIndex(([p])=>p===next)-NAV_ITEMS.findIndex(([p])=>p===screen));
 stopPageMotion();stopPagerTransitions();finishBalanceScroll(true);cancelPendingPullRefresh();
 if(navMotion){navMotion.cancel();navMotion=null}
 screen=next;
 if(screen==='balance'){balancePage=0;incomePage=0}
 closeModal(true);render();window.scrollTo(0,0);setEdgeBacking('top');
 // A short entrance, rather than sliding a full page width, makes the
 // navigation feel continuous without changing the scrollable geometry.
 if(changed&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
  if(app.animate){
   root.classList.add('nav-page-motion');
   const animation=app.animate([{transform:`translate3d(${direction*16}px,0,0)`,opacity:.5},{transform:'translate3d(0,0,0)',opacity:1}],{duration:240,easing:'cubic-bezier(.22,.72,.24,1)',fill:'both'});
   pageMotion=animation;
   animation.finished.then(()=>{if(pageMotion===animation)stopPageMotion()},()=>{});
  }
  const item=nav.querySelector('.nav-item.active');
  if(item?.animate){
   const animation=item.animate([{transform:'scale(1)'},{transform:'scale(1.055)',offset:.4},{transform:'scale(1)'}],{duration:220,easing:'ease-in-out'});
   navMotion=animation;
   animation.finished.then(()=>{if(navMotion===animation)navMotion=null},()=>{});
  }
 }
}
function incomeContent(c){const m=c.m;const incomes=incomeGroups(m.income,incomePage===0?'source':'tag');if(incomePage===0){for(const n of incomeRecipients(state))if(!incomes.find(x=>x.name===n))incomes.push({name:n,total:0,received:0,left:0,rows:[]})}
 return `<div class="income-top"><h2>${incomePage===0?'Доход':'Хэштеги'}</h2><strong>${fmt(c.planned)}</strong></div><div class="income-note"><span>Получено ${fmt(c.received)}</span><span>Осталось ${fmt(c.remainingIncome)}</span></div>${incomes.map(x=>`<button class="income-row" data-action="${incomePage===1?'tag-detail':'source-detail'}" data-name="${esc(x.name)}"><div class="income-line"><strong>${incomePage===1?'#':''}${esc(x.name)}</strong><strong>${fmt(x.total)}</strong></div><div class="income-line"><small>Получено ${plain(x.received)}</small><small>Осталось ${plain(x.left)}</small></div></button>`).join('')||'<div class="empty">Нет хэштегов</div>'}`;
}
function incomeCard(c){return `<section class="card income-card" data-swipe="income"><div class="income-inner">${dots(incomePage,'income-page','dark')}<div class="income-content">${incomeContent(c)}</div></div></section>`}
let incomeHeightAnimation=null;
function stopIncomeAnimation(card,keepHeight=false){
 if(incomeHeightAnimation){const animation=incomeHeightAnimation;incomeHeightAnimation=null;animation.cancel()}
 if(card&&!keepHeight){card.style.removeProperty('height');card.classList.remove('income-resizing')}
}
function setIncomePage(next){
 if(screen!=='balance'||balancePage!==0||(next!==0&&next!==1))return;
 switchDotPage('income-page',next,()=>[...app.querySelectorAll('.income-card .income-content')],()=>commitIncomePage(next));
}
function commitIncomePage(next){
 const card=app.querySelector('.income-card');
 if(!card)return;
 // Lock the rendered height before changing any rows. At the bottom of a
 // long page, briefly measuring the shorter auto height would clamp scrollY.
 const before=card.getBoundingClientRect().height;
 card.style.height=before+'px';
 card.classList.add('income-resizing');
 stopIncomeAnimation(card,true);
 incomePage=next;
 card.querySelector('.income-content').innerHTML=incomeContent(calculate(state));
 // The shared pager indicator already points to the selected page.
 const box=getComputedStyle(card);
 const after=card.querySelector('.income-inner').getBoundingClientRect().height+
  parseFloat(box.paddingTop)+parseFloat(box.paddingBottom)+parseFloat(box.borderTopWidth)+parseFloat(box.borderBottomWidth);
 if(Math.abs(before-after)<.5||!card.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches){stopIncomeAnimation(card);return}
 // Animate from the locked height without an intervening document reflow.
 const animation=card.animate([{height:before+'px'},{height:after+'px'}],{duration:PAGER_MOTION.heightMs,easing:PAGER_MOTION.heightEase,fill:'both'});
 incomeHeightAnimation=animation;
 const finish=()=>{if(incomeHeightAnimation===animation){
  incomeHeightAnimation=null;
  card.style.height=after+'px';
  animation.cancel();
  card.style.removeProperty('height');
  card.classList.remove('income-resizing')
 }};
 animation.finished.then(finish,finish)
}
// Balance and deferred funds share exactly the same summary geometry.
function fundsSummary(page,label,amount,detail){
 return `<section class="funds-summary" data-swipe="balance">${dots(page,'balance-page')}<div class="subtle funds-label">${label}</div><div class="fact">${amount}</div><div class="subtle funds-detail">${detail||'&nbsp;'}</div></section>`;
}
function balancePagerParts(){
 // Keep the Balance header, refresh control and pagination dots fixed.
 return [...app.querySelectorAll('.funds-summary > :not(.dots),.balance-storages,.difference,.income-card,.operations-card,.savings-grid,.head-actions > :not([data-action="refresh"])')];
}
// Preserve the outgoing scroll range until the header has glided back to
// its resting top position. A much shorter savings page must not clamp Y
// in the same frame that its DOM replaces Balance.
let balanceScrollJob=null;
function finishBalanceScroll(toTop=false){
 const job=balanceScrollJob;
 if(!job)return;
 balanceScrollJob=null;cancelAnimationFrame(job.frame);
 if(toTop)window.scrollTo(0,0);
 app.style.minHeight=job.originalMinHeight;
 root.classList.remove('pager-scroll-settling');
 if(toTop)setEdgeBacking('top');
}
function commitBalancePage(next){
 const y=scrollPosition(),animated=y>0&&pagerMotionAllowed();
 if(!animated){
  finishBalanceScroll(true);
  balancePage=next;render('balance-page');window.scrollTo(0,0);setEdgeBacking('top');return;
 }
 // A fast reverse swipe can reuse the reserved space without unlocking it
 // (which would otherwise momentarily clamp the shorter page).
 const previous=balanceScrollJob;
 if(previous)cancelAnimationFrame(previous.frame);
 const originalMinHeight=previous?.originalMinHeight??app.style.minHeight;
 const job={frame:0,originalMinHeight};
 balanceScrollJob=job;
 root.classList.add('pager-scroll-settling');
 app.style.minHeight=Math.ceil(Math.max(app.scrollHeight,innerHeight+y+2))+'px';
 try{
  balancePage=next;render('balance-page');
  window.scrollTo(0,y);
 }catch(error){finishBalanceScroll(true);throw error}
 let started=null;
 const step=now=>{
  if(balanceScrollJob!==job)return;
  if(started===null)started=now;
  const progress=Math.min(1,(now-started)/PAGER_MOTION.returnTopMs);
  window.scrollTo(0,y*(1-PAGER_MOTION.returnTopProgress(progress)));
  if(progress<1)job.frame=requestAnimationFrame(step);
  else finishBalanceScroll(true);
 };
 job.frame=requestAnimationFrame(step);
}
function setBalancePage(next){
 if(screen!=='balance'||(next!==0&&next!==1))return;
 stopPageMotion();cancelPendingPullRefresh();
 // Settle an income transition before its entire card goes away.
 if(pagerTransitions.has('income-page')){const job=pagerTransitions.get('income-page');if(!job.committed)commitIncomePage(job.next);cancelPagerTransition('income-page')}
 switchDotPage('balance-page',next,balancePagerParts,()=>commitBalancePage(next));
}
function balanceHtml(c){if(balancePage===1)return savingsHtml();const m=c.m;
 const sorted=[...m.income].sort((a,b)=>sort==='amount'?b.amount-a.amount:sort==='source'?a.source.localeCompare(b.source,'ru')||a.date.localeCompare(b.date):sort==='tag'?a.tag.localeCompare(b.tag,'ru')||a.date.localeCompare(b.date):a.date.localeCompare(b.date));
 return `${header('Баланс')}<section class="hero balance-hero">${fundsSummary(0,'Всего в наличии',fmt(c.fact),`<button class="balance-buffer ${state.buffer.separate?'separate':''}" data-action="buffer" aria-label="Настроить буфер">${state.buffer.separate?'✓ ':''}Буфер ${fmt(state.buffer.amount,'UAH','UAH')}</button>`)}<div class="storages balance-storages">${state.storages.map(x=>`<button class="store" data-action="storage" data-id="${esc(x.id)}"><small>${esc(x.name)}</small><strong>${fmt(m.balances[x.id]||0)}</strong></button>`).join('')}</div></section>${diff(c)}${incomeCard(c)}<section class="card operations-card"><div class="section-head"><h2>Поступления</h2><div class="actions">${button(ico('edit'),'income-editor','icon-btn light-btn','aria-label="Редактор поступлений"')}${button(ico('sort'),'sort','icon-btn light-btn','aria-label="Сортировка"')}</div></div>${sorted.map(operationHtml).join('')||'<div class="empty">Добавьте первое поступление в редакторе.</div>'}</section>`;
}
function operationHtml(x){let d=new Date(x.date+'T12:00:00');return `<button class="op" data-action="income" data-id="${esc(x.id)}"><span class="date">${esc(x.date.slice(-2))}<small>${esc(new Intl.DateTimeFormat('ru',{month:'short'}).format(d).replace('.',''))}</small></span><span class="who"><b>${esc(x.source)}</b><small>#${esc(x.tag||'Прочее')}</small></span><span class="sum${x.received?' received':''}">${fmt(x.amount,'UAH',currency(),true)}</span><span class="check ${x.received?'':'pending'}">${x.received?'✓':'○'}</span></button>`}
let savingsFilter={currency:'',order:'name'};
const savingsFilterActive=()=>!!savingsFilter.currency||savingsFilter.order!=='name';
function savingRow(currencyCode,{blockId,entry}){
 const attrs=`data-id="${esc(blockId)}" data-entry="${esc(entry.id)}"`;
 return `<div class="category-swipe saving-swipe" data-category-swipe data-saving-swipe><button class="category-edit-action category-swipe-action saving-trash-action" data-action="saving-delete" ${attrs} aria-label="Удалить накопление: ${esc(entry.name)}" aria-hidden="true" tabindex="-1">${ico('trash')}</button><button class="menu-row category-row saving-entry" data-action="saving-edit" ${attrs}><span class="saving-name">${savingJarId(entry)?`<span class="saving-linked-icon" title="Связано с Monobank" aria-label="Связано с Monobank">${ico('link')}</span>`:''}<span>${esc(entry.name)}</span></span><strong>${fmt(entry.amount,currencyCode,currencyCode)}</strong></button></div>`;
}
function savingsHtml(){
 const total=savingsTotal(state,currency()),other=!second?savingsTotal(state,state.settings.secondary):null;
 const groups=savingsGroups(state,savingsFilter),filtered=savingsFilterActive();
 return `<div class="savings">${header('Баланс',true)}${fundsSummary(1,'Всего отложено',total===null?'Нет курса':`${fmtMoneyNum(total)} ${symbol(currency())}`,!second&&other!==null?`${state.settings.secondary==='USD'?'':'≈ '}${fmtMoneyNum(other,state.settings.secondary)} ${symbol(state.settings.secondary)}`:'')}<div class="savings-grid">${groups.map(g=>`<section class="card savings-block"><div class="savings-block-head"><h2>${esc(g.currency)} ${fmt(g.total,g.currency,g.currency)}</h2>${button(ico('sort'),'saving-filter','icon-btn light-btn plan-mode-button'+(filtered?' plan-mode-active':''),`aria-label="Фильтр накоплений" aria-pressed="${filtered}"`)}</div>${g.entries.map(e=>savingRow(g.currency,e)).join('')}</section>`).join('')||(filtered?`<div class="empty">Нет записей по фильтру.</div>${button('Сбросить фильтр','saving-filter-reset','secondary')}`:'<div class="empty">Добавьте первое накопление кнопкой +.</div>')}</div></div>`;
}
const expandedCategories=new Set();
let categoryPlanMode=false;
function categoryAmounts(name,spent,budget,target,dynamic=false,period=null,temporary=false){
 const dateLabel=period?'до '+period.end.slice(8,10)+'.'+period.end.slice(5,7):'';
 const tempLabel=temporary?' · Временная':'';
 const actualSmall=`${plain(spent)} / ${plain(budget)}${dynamic?' ('+plain(budget-spent)+')':''}${tempLabel}`,planSmall=`${plain(budget)} / ${plain(target)}${tempLabel}`;
 const actualAmount=fmt(period?period.remaining:budget-spent),planAmount=fmt(target-budget,'UAH',currency(),true);
 const color=categoryPlanMode?(budget<=target?' plan-covered':' plan-shortfall'):'';
 // Both presentations reserve the larger intrinsic width/height. Switching the
 // mode never rewraps a category title or collapses its card at the page bottom.
 const amount=`<strong class="category-amount${color}"><span>${categoryPlanMode?planAmount:actualAmount}</span><span class="category-measure" aria-hidden="true">${categoryPlanMode?actualAmount:planAmount}</span></strong>`;
 const right=period?`<span class="category-period-copy">${amount}<small class="category-period-norm${categoryPlanMode?' category-measure':''}" ${categoryPlanMode?'aria-hidden="true"':'title="Дата и норма на период" aria-label="'+esc(dateLabel+' · Норма на период: '+plain(period.norm))+'"'}>${dateLabel} · ${plain(period.norm)}</small></span>`:amount;
 return `<span class="category-copy"><b>${esc(name)}</b><small ${categoryPlanMode?'title="План на месяц / Общий план"':''}><span>${categoryPlanMode?planSmall:actualSmall}</span><span class="category-measure" aria-hidden="true">${categoryPlanMode?actualSmall:planSmall}</span></small></span>${right}`;
}
function categoryEntry(x,key,standalone=false){
 const spent=spentFor(x),budget=budgetFor(x,key),undo=!categoryPlanMode&&canUndoCategoryClose(x,key),eligible=!categoryPlanMode&&(undo||budget>spent);
 const period=dynamicPeriod(x,dayOf(state)),zeroRemainder=!categoryPlanMode&&(period?period.remaining:budget-spent)===0;
 return `<div class="category-swipe" ${!categoryPlanMode?'data-category-swipe':''}>${eligible?`<button class="category-close-action category-swipe-action" data-action="category-close-budget" data-id="${esc(x.id)}" aria-label="${undo?'Отменить закрытие расхода':'Закрыть расход'}: ${esc(x.name)}" aria-hidden="true" tabindex="-1">${ico(undo?'undo':'done')}</button>`:''}${!categoryPlanMode?`<button class="category-edit-action category-swipe-action" data-action="category-full-edit" data-id="${esc(x.id)}" aria-label="Редактировать: ${esc(x.name)}" aria-hidden="true" tabindex="-1">${ico('edit')}</button>`:''}<button class="category-row${standalone?' category-single':''}${zeroRemainder?' category-zero-remainder':''}" data-action="category" data-id="${esc(x.id)}">${categoryAmounts(x.name,spent,budget,targetFor(x,key),!!x.food,period,x.temporary===true)}</button></div>`;
}
const CATEGORY_SHORTCUT_WIDTH=56;
let categorySwipe=null,swipeSuppress=null;
function categorySwipeAction(row,side){return row.querySelector(side==='close'?'.category-close-action':'.category-edit-action')}
function setCategorySwipeOpen(row,side=''){
 if(!row)return;
 if(side&&!categorySwipeAction(row,side))side='';
 row.dataset.swipeSide=side;
 row.classList.toggle('swipe-open',!!side);
 row.classList.remove('swipe-dragging');
 row.style.removeProperty('--category-shift');
 for(const action of row.querySelectorAll('.category-swipe-action')){
  const open=side&&action===categorySwipeAction(row,side);
  action.tabIndex=open?0:-1;action.setAttribute('aria-hidden',String(!open));
 }
}
function closeOtherCategorySwipes(except=null){
 for(const row of app.querySelectorAll('.category-swipe.swipe-open'))if(row!==except)setCategorySwipeOpen(row);
}
function stopCategorySwipes(){
 categorySwipe=null;swipeSuppress=null;closeOtherCategorySwipes();
}
function applyCategoryClose(id,el){
 if(categoryPlanMode||el.closest('.category-swipe')?.dataset.swipeSide!=='close')return;
 const c=calculate(state),x=c.m.cats.find(x=>x.id===id);
 if(!x)return;
 if(canUndoCategoryClose(x,c.key)){if(change(()=>undoCategoryClose(x,c.key)))notice('Закрытие отменено');return}
 if(budgetFor(x,c.key)<=spentFor(x))return;
 if(change(()=>closeCategoryBudget(x,c.key)))notice('Категория закрыта');
}
function applyCategoryEdit(id,el){
 const row=el.closest('.category-swipe');
 if(categoryPlanMode||row?.dataset.swipeSide!=='edit')return;
 setCategorySwipeOpen(row);showCategory(id);
}
app.addEventListener('pointerdown',e=>{
 if(!overlay.hidden||!e.isPrimary||e.button!==0)return;
 const row=e.target.closest('[data-category-swipe]');
 if(categoryPlanMode&&row&&!row.hasAttribute('data-saving-swipe'))return;
 closeOtherCategorySwipes(row);swipeSuppress=null;
 if(!row||!e.target.closest('.category-row'))return;
 const wasOpen=row.dataset.swipeSide||'';
 const start=wasOpen==='close'?CATEGORY_SHORTCUT_WIDTH:wasOpen==='edit'?-CATEGORY_SHORTCUT_WIDTH:0;
 categorySwipe={row,pointer:e.pointerId,x:e.clientX,y:e.clientY,wasOpen,start,shift:start,locked:false};
});
app.addEventListener('pointermove',e=>{
 const g=categorySwipe;if(!g||e.pointerId!==g.pointer||!g.row.isConnected)return;
 const dx=e.clientX-g.x,dy=e.clientY-g.y,max=categorySwipeAction(g.row,'close')?CATEGORY_SHORTCUT_WIDTH:0;
 if(!g.locked){
  if(Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)){categorySwipe=null;return}
  if(Math.abs(dx)<9||Math.abs(dx)<Math.abs(dy)*1.3)return;
  if(dx>0&&g.start===0&&!max){categorySwipe=null;return}
  g.locked=true;g.row.classList.add('swipe-dragging');
  try{g.row.setPointerCapture(e.pointerId)}catch{}
 }
 if(e.cancelable)e.preventDefault();
 g.shift=Math.max(categorySwipeAction(g.row,'edit')?-CATEGORY_SHORTCUT_WIDTH:0,Math.min(max,g.start+dx));
 g.row.dataset.swipeSide=g.shift>0?'close':g.shift<0?'edit':'';
 g.row.style.setProperty('--category-shift',g.shift+'px');
});
function endCategorySwipe(e,cancelled=false){
 const g=categorySwipe;if(!g||e.pointerId!==g.pointer)return;
 categorySwipe=null;
 if(!g.locked||!g.row.isConnected)return;
 const side=cancelled?g.wasOpen:g.shift>CATEGORY_SHORTCUT_WIDTH/2?'close':g.shift<-CATEGORY_SHORTCUT_WIDTH/2?'edit':'';
 if(!cancelled)swipeSuppress={row:g.row,until:performance.now()+400};
 setCategorySwipeOpen(g.row,side);
 try{if(g.row.hasPointerCapture(e.pointerId))g.row.releasePointerCapture(e.pointerId)}catch{}
}
app.addEventListener('pointerup',e=>endCategorySwipe(e));
app.addEventListener('pointercancel',e=>endCategorySwipe(e,true));
app.addEventListener('click',e=>{
 if(swipeSuppress&&performance.now()<swipeSuppress.until&&e.target.closest('.category-swipe')===swipeSuppress.row&&!e.target.closest('.category-swipe-action')){
  e.preventDefault();e.stopPropagation();swipeSuppress=null;
 }
},true);
app.addEventListener('keydown',e=>{
 const row=e.target.closest('[data-category-swipe]')||e.target.closest('summary.folder-toggle')?.querySelector('[data-category-swipe]');if(!row)return;
 const side=e.key==='ArrowRight'?'close':e.key==='ArrowLeft'?'edit':'';
 if(side){e.preventDefault();closeOtherCategorySwipes(row);setCategorySwipeOpen(row,side);categorySwipeAction(row,side)?.focus()}
 else if(e.key==='Escape'){e.preventDefault();setCategorySwipeOpen(row);(row.closest('summary')||row.querySelector('.category-row'))?.focus()}
});
function categoryCards(rows,m,key){
 const entries=categoryRootItems(m,group).flatMap(id=>{
  if(id.startsWith('c:')){const cat=rows.find(x=>x.id===id.slice(2));return cat?[{cat}]:[]}
  const name=id.slice(2);return [{name}];
 });
 return entries.map(entry=>{
  if(entry.cat)return `<section class="card category-card standalone-category">${categoryEntry(entry.cat,key,true)}</section>`;
  const n=entry.name,rs=rows.filter(x=>x.section===n);
  const spent=rs.reduce((a,x)=>a+spentFor(x),0),budget=rs.reduce((a,x)=>a+budgetFor(x,key),0),target=rs.reduce((a,x)=>a+targetFor(x,key),0);
  const identity=JSON.stringify([group,n]);
  return `<details class="card category-card grouped-category" data-category-group="${esc(identity)}" ${expandedCategories.has(identity)?'open':''}><summary class="category-toggle folder-toggle" aria-expanded="${expandedCategories.has(identity)}"><div class="category-swipe folder-swipe" ${!categoryPlanMode?'data-category-swipe':''}>${!categoryPlanMode?`<button class="category-edit-action category-swipe-action" data-action="temporary-add" data-id="${esc(n)}" aria-label="Добавить временную категорию: ${esc(n)}" aria-hidden="true" tabindex="-1">${ico('plus')}</button>`:''}<div class="category-row folder-row">${categoryAmounts(n,spent,budget,target)}<span class="category-arrow">${ico('down')}</span></div></div></summary><div class="category-children">${rs.map(x=>categoryEntry(x,key)).join('')}</div></details>`;
 }).join('')||(group===2?'':'<div class="empty">Нет категорий.</div>');
}
function freeRemainderCard(amount){
 return `<section class="card category-card standalone-category free-remainder-card"><div class="category-row category-single"><span class="category-copy"><b>Свободный остаток</b><small>Рассчитано автоматически</small></span><strong class="category-amount">${fmt(amount)}</strong></div></section>`;
}
// Keep the current card height until the transition begins. This avoids a
// transient collapse of the document (and a scroll jump at its lower edge).
const categoryAnimations=new Map();
function stopCategoryAnimations(){
 for(const [card,animation] of categoryAnimations){
  animation.cancel();
  card.open=expandedCategories.has(card.dataset.categoryGroup);
  card.style.removeProperty('height');
  card.classList.remove('category-resizing');
 }
 categoryAnimations.clear();
}
function toggleCategory(card){
 const identity=card.dataset.categoryGroup,opening=!expandedCategories.has(identity);
 const summary=card.querySelector('summary'),children=card.querySelector('.category-children');
 if(opening)expandedCategories.add(identity);else expandedCategories.delete(identity);
 const before=card.getBoundingClientRect().height;
 card.style.height=before+'px';
 card.classList.add('category-resizing');
 const old=categoryAnimations.get(card);
 if(old){categoryAnimations.delete(card);old.cancel()}
 // Keep the contents in layout until the closing animation completes.
 card.open=true;
 card.classList.toggle('category-closing',!opening);
 summary.setAttribute('aria-expanded',String(opening));
 children.inert=!opening;
 const box=getComputedStyle(card);
 const target=summary.getBoundingClientRect().height+(opening?children.getBoundingClientRect().height:0)+
  parseFloat(box.paddingTop)+parseFloat(box.paddingBottom)+parseFloat(box.borderTopWidth)+parseFloat(box.borderBottomWidth);
 const finish=()=>{
  card.open=opening;
  card.classList.remove('category-resizing','category-closing');
  card.style.removeProperty('height');
  children.inert=!opening;
 };
 if(Math.abs(before-target)<.5||!card.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}
 const animation=card.animate([{height:before+'px'},{height:target+'px'}],{duration:340,easing:'cubic-bezier(.4,0,.6,1)',fill:'both'});
 categoryAnimations.set(card,animation);
 animation.finished.then(()=>{
  if(categoryAnimations.get(card)!==animation)return;
  categoryAnimations.delete(card);
  card.style.height=target+'px';
  animation.cancel();
  finish();
 },()=>{});
}
app.addEventListener('click',e=>{
 const summary=e.target.closest('.grouped-category > summary');
 if(!summary)return;
 e.preventDefault();
 if(e.target.closest('.category-swipe-action'))return;
 toggleCategory(summary.parentElement);
});
function categoryPlanSummary(rows,key){
 const budget=rows.reduce((a,x)=>a+budgetFor(x,key),0),target=rows.reduce((a,x)=>a+targetFor(x,key),0);
 const tone=budget<=target?'plan-covered':'plan-shortfall';
 return `<div class="category-plan-summary" aria-label="Итого по разделу: план на месяц, общий план, разница"><span title="План на месяц / Общий план">${fmt(budget)} / ${fmt(target)}</span><strong class="${tone}" title="Разница">${fmt(target-budget,'UAH',currency(),true)}</strong></div>`;
}
function categoryHtml(c){const key=c.key;const rows=c.m.cats.filter(x=>x.group===group);return `${header(GROUPS[group])}<div class="summary-grid">${c.groups.map(g=>`<button class="summary ${g.id===group?'active':''}${g.total<0||g.percent<0?' summary-negative':''}" data-action="group" data-group="${g.id}" aria-label="${g.name}">${ico(['home','star','saving'][g.id])}<div class="percent${g.percent===null?' percent-unavailable':''}">${g.percent===null?'—':fmtNum(Math.abs(g.percent)<.5?0:g.percent,0)+'%'}</div><div class="stats"><div class="stats-total" aria-label="Всего: ${esc(fmt(g.total))}"><strong>${fmt(g.total)}</strong></div><div><span>Потрачено</span><strong>${fmt(g.spent)}</strong></div><div><span>Осталось</span><strong>${fmt(g.left)}</strong></div></div></button>`).join('')}</div>${diff(c)}<div class="section-head dark-label"><h2>Категории</h2><div class="actions">${button(ico('compare'),'category-plan-toggle','icon-btn light-btn plan-mode-button'+(categoryPlanMode?' plan-mode-active':''),`aria-label="Сравнение планов" aria-pressed="${categoryPlanMode}" title="Сравнение планов"`)}${button(ico('edit'),'category-editor-group','icon-btn light-btn',`aria-label="Редактор категорий" data-group="${group}"`)}</div></div><div class="category-cards">${categoryCards(rows,c.m,key)}${group===2?freeRemainderCard(c.groups[2].total-rows.reduce((a,x)=>a+budgetFor(x,key),0)):''}</div>${categoryPlanMode?categoryPlanSummary(rows,key):''}`}
const CENTS_LABELS={none:"Нигде",all:"Везде",primary:"В основной",secondary:"В дополнительной"};
function moreHtml(c){return `<div class="more">${header('Ещё')}<section class="card"><h2>Глобальные</h2><button class="menu-row" data-action="reset-month"><span>Сбросить учёт за месяц</span><span>${ico('chevron')}</span></button><button class="menu-row" data-action="date-currency"><span>Рабочая дата</span><span>${esc(dayOf(state))}</span></button><button class="menu-row" data-action="global-currency" data-kind="primary"><span>Основная валюта</span><span>${esc(state.settings.primary)}</span></button><button class="menu-row" data-action="global-currency" data-kind="secondary"><span>Дополнительная валюта</span><span>${esc(state.settings.secondary)}</span></button><button class="menu-row" data-action="storage-settings"><span>Хранилища</span><span>${ico('chevron')}</span></button><button class="menu-row" data-action="income-recipients"><span>Получатели</span><span>${recipientNames(state).length}</span></button></section><section class="card"><h2>Внешний вид</h2><button class="menu-row" data-action="appearance-theme"><span>Цветовая тема</span><span>${esc(APPEARANCE_THEMES[appearanceTheme].label)}</span></button><label class="menu-row appearance-row"><span>Показывать копейки</span><select data-setting="show-cents" aria-label="Показывать копейки">${Object.entries(CENTS_LABELS).map(([mode,label])=>`<option value="${mode}" ${mode===centsMode(state.settings)?'selected':''}>${esc(label)}</option>`).join('')}</select></label></section><section class="card"><h2>Подключения</h2><button class="menu-row" data-action="google"><span>Google Drive</span><span>${configReady()?'Подключено':'Не подключено'}</span></button><button class="menu-row" data-action="mono"><span>Monobank</span><span>${(state.storages.some(x=>storageBankIds(x).length)||hasSavingJarLinks(state.savings))?'Подключено':'Не подключено'}</span></button>${tg?.initData?`<button class="menu-row" data-action="open-web-app"><span>Открыть веб-приложение</span><span>${ico('chevron')}</span></button>`:''}<button class="menu-row" data-action="refresh"><span>Обновить данные</span><span>${esc(refreshHeader())}</span></button><button class="menu-row" data-action="export"><span>Экспорт резервной копии</span><span>JSON</span></button><button class="menu-row" data-action="import"><span>Восстановить резервную копию</span><span>JSON</span></button><button class="menu-row" data-action="daily-backups"><span>Резервные копии</span><span>${ico('chevron')}</span></button></section><section class="card reset-card"><button class="menu-row reset-menu-row" data-action="reset-data"><span>Сбросить все данные</span><span>${ico('chevron')}</span></button></section><p class="small-note" style="color:var(--theme-footer-note,#594871)">V1.2.1</p></div>`}
function render(keepPager=null){
 stopPagerTransitions(keepPager,true);
 const retainedDots=keepPager==='balance-page'?app.querySelector('[data-pager="balance-page"]'):null;
 stopCategorySwipes();stopCategoryAnimations();stopIncomeAnimation(app.querySelector('.income-card'));closingStatus();const c=calculate(state);
 app.innerHTML=screen==='balance'?balanceHtml(c):screen==='categories'?categoryHtml(c):moreHtml(c);
 // Reuse the active dots rather than replacing them halfway through their morph.
 if(retainedDots)app.querySelector('[data-pager="balance-page"]')?.replaceWith(retainedDots);
 if(conflict)app.insertAdjacentHTML('afterbegin',`<div class="mini-banner">Изменения на двух устройствах ${button('Разобрать','conflict','secondary')}</div>`);renderNav();updateRefreshVisual();}
// Editing: clicking a category edits its actual amount and allocated budget, not its hidden formula.
let categoryEditPad=null;
function createCategoryEditPad(c,x,mode,fields){
 categoryEditPad={id:x.id,key:c.key,mode,fields,active:fields[0][0],overallEdited:false,values:Object.fromEntries(fields.map(([k,label,value,integer])=>[k,integer?String(value):valueInput(value)]))};
}
function categoryEditFields(extra='',beforeManual=''){
 const pad=categoryEditPad;
 const field=(k,label,compact=false)=>`<button class="plan-key-field${compact?' dynamic-rate-value':''}" data-action="category-edit-select" data-field="${k}" aria-label="${esc(label)}" aria-pressed="false">${compact?'':`<span>${esc(label)}</span>`}<strong></strong></button>`;
 const rows=pad.fields.map(([k,label])=>{
  if(pad.dynamic&&k==='people')return '';
  if(pad.dynamic&&k==='daily')return `<div class="dynamic-rate-line"><span>В день на человека</span>${field(k,label,true)}<span class="dynamic-times">×</span>${field('people','Количество человек',true)}</div>`;
  return (k==='spent'?beforeManual:'')+field(k,label)
 });
 const locked=pad.manualLocked?'<div class="plan-key-field category-manual-locked" aria-disabled="true"><span>Потрачено без детализации</span><strong>—</strong></div>':'';
 return `<div class="plan-key-fields category-edit-fields">${rows.join('')}${locked?beforeManual+locked:''}${extra}</div>`;
}
function renderCategoryEditPad(){
 const pad=categoryEditPad;if(!pad)return;
 for(const item of modal.querySelectorAll('[data-action="category-edit-select"]')){
  const field=item.dataset.field,active=field===pad.active,integer=pad.fields.find(f=>f[0]===field)?.[3];
  item.classList.toggle('active',active);item.setAttribute('aria-pressed',String(active));
  item.querySelector('strong').textContent=keypadDisplay(pad.values[field])+(integer?'':' ₴');
 }
 const value=modal.querySelector('#category-expense-value');
 if(value)value.textContent=keypadDisplay(pad.values.spent)+' ₴';
 keypadSaveLabel(pad.values[pad.active],!!pad.fields.find(f=>f[0]===pad.active)?.[3]);
 const remaining=modal.querySelector('#category-full-remaining');
 if(remaining){
  try{
   const {x}=categoryEditTarget(pad.id,'full');
   const manual=pad.manualLocked?x.spent:keypadNonnegative(pad.values.spent);
   const total=x.details.reduce((a,d)=>a+d.amount,0);
   remaining.textContent=fmt(keypadNonnegative(pad.values.budget)-manual-total);
   const totalEl=modal.querySelector('#category-full-detailed-total');if(totalEl)totalEl.textContent=fmt(total);
  }catch{remaining.textContent='—'}
 }
 const summary=modal.querySelector('#dynamic-plan-summary');
 if(summary){
  try{
   const daily=keypadNonnegative(pad.values.daily),people=keypadInteger(pad.values.people),extra=keypadNonnegative(pad.values.extra);
   const base=daily*people*daysInMonth(pad.key),total=base+extra;
   if(!Number.isSafeInteger(total)||!Number.isInteger(people)||people<0||people>30)throw Error('Некорректная сумма');
   summary.querySelector('strong').textContent=fmt(total,'UAH','UAH');
   summary.querySelector('small').textContent='('+fmtMoneyNum(base/100,'UAH')+' + '+fmtMoneyNum(extra/100,'UAH')+')';
  }catch{summary.querySelector('strong').textContent='—';summary.querySelector('small').textContent=''}
 }
}
function editCategoryPad(d){
 const pad=categoryEditPad;if(!pad||!modal.querySelector('.category-edit-keypad'))return;
 // A tap is already committed; dismiss the native text keyboard after it, not on pointerdown.
 textFocus()?.blur();
 if(pad.active==='target')pad.overallEdited=true;
 pad.values[pad.active]=keypadNext(pad.values[pad.active],d);
 renderCategoryEditPad();
}
function categoryEditKeys(saveAction,id,label='Сохранить',shared=false){
 const keys=keypadHtml('category-edit-key');
 return `<div class="category-edit-keypad">${shared?`<div class="detail-keyboard-frame"><div class="detail-keyboard-stage">${keys}</div></div>`:keys}<div class="button-row">${button('Очистить','category-edit-clear','secondary')}${button(label,saveAction,'solid',`data-id="${esc(id)}" data-keypad-save-label="${esc(label)}"`)}</div></div>`;
}
function categoryExpenseTotal(value,editable=false){
 return `<div class="income-detail-total category-expense-total${editable?'':' category-expense-total-divided'}"><span>Всего потрачено</span><strong${editable?' id="category-expense-value"':''}>${value}</strong></div>`;
}
function showCategoryExpense(id){
 const c=calculate(state),x=c.m.cats.find(x=>x.id===id);if(!x)return;
 closeOtherCategorySwipes();
 if(!x.food&&x.expenseMode==='detailed'){showDetailedExpenses(id);return}
 const label='Всего потрачено';
 createCategoryEditPad(c,x,'expense',[['spent',label,x.food?spentFor(x):x.spent]]);
 const detail=x.food?0:x.details.reduce((a,y)=>a+y.amount,0);
 openExpenseModal(x.name,`${categoryExpenseTotal('',true)}${detail?`<p class="small-note">Подробные расходы: ${fmt(detail,'UAH','UAH')} (сохраняются отдельно).</p>`:''}${categoryEditKeys('category-expense-save',id,'OK')}`);
 renderCategoryEditPad();
}
function fullCategoryDetailRows(x){
 return x.details.map(d=>`<div class="list-row category-full-detail"><span>${esc(d.note||'Расход')}<small> · ${esc(d.date)}</small></span><b>${fmt(d.amount)}</b>${button(ico('trash'),'category-full-detail-delete','danger category-detail-trash',`data-id="${esc(x.id)}" data-entry="${esc(d.id)}" aria-label="Удалить расход" title="Удалить расход"`)}</div>`).join('');
}
function showCategory(id){
 const c=calculate(state),x=c.m.cats.find(x=>x.id===id);if(!x)return;
 const locked=!x.food&&x.expenseMode==='detailed';
 const fields=x.food?[['spent','Всего потрачено',spentFor(x)],['daily','В день на человека',x.food.daily],['people','Количество человек',x.food.people,true],['extra','Дополнительно к месяцу',x.food.extra],['period','Период прогноза, дней',x.food.period,true]]:[['budget','План на месяц',x.budget],['target','Общий план',x.target??0],...(locked?[]:[['spent','Потрачено без детализации',x.spent]])];
 createCategoryEditPad(c,x,'full',fields);
 categoryEditPad.dynamic=!!x.food;categoryEditPad.manualLocked=locked;
 const remaining=x.food?'':'<div class="category-full-remaining"><span>Осталось</span><strong id="category-full-remaining"></strong></div>';
 const footer=x.temporary===true&&!x.details.length?'':x.food?`<div class="dynamic-plan-summary" id="dynamic-plan-summary"><span>План месяца</span><div class="dynamic-plan-line"><small></small><strong></strong></div></div>`:`<div class="summary-box"><p><span>Детализировано</span><b id="category-full-detailed-total"></b></p></div><div class="category-full-details">${fullCategoryDetailRows(x)}</div>`;
 openExpenseModal(x.name,`${categoryEditFields('',remaining)}${footer}${categoryEditKeys('category-save',id)}`);
 renderCategoryEditPad();
}
function deleteFullCategoryDetail(id,entry){
 const {x}=categoryEditTarget(id,'full');
 if(x.food)throw Error('Категория не поддерживает подробные расходы');
 const d=x.details.find(row=>row.id===entry);
 if(!d)throw Error('Расход не найден');
 if(!confirm(d.allocationId?'Удалить этот расход из распределения разницы? Остальные записи сохранятся.':'Удалить этот расход?'))return;
 const m=calculate(state).m;
 if(change(()=>removeCategoryDetail(m,id,entry))){
  const list=modal.querySelector('.category-full-details');
  if(list)list.innerHTML=fullCategoryDetailRows(x);
  renderCategoryEditPad();
 }
}
function categoryEditTarget(id,mode){
 const c=calculate(state),x=c.m.cats.find(x=>x.id===id),pad=categoryEditPad;
 if(!x||!pad||pad.id!==id||pad.key!==c.key||pad.mode!==mode)throw Error('Откройте категорию снова');
 return {c,x,pad};
}
function saveCategoryExpense(id){
 const {x,pad}=categoryEditTarget(id,'expense'),spent=keypadNonnegative(pad.values.spent);
 if(change(()=>{if(x.food)setDynamicSpent(x,spent);else setCategorySpent(x,spent)})){categoryEditPad=null;closeModal()}
}
function showDetailedExpenses(id){
 const c=calculate(state),x=c.m.cats.find(x=>x.id===id);if(!x)return;if(x.food||x.temporary===true){showCategoryExpense(id);return}
 openExpenseModal(x.name,`${categoryExpenseTotal(fmt(spentFor(x)))}<div class="detailed-expense-list">${x.spent? `<button class="list-row" data-action="detail-manual" data-id="${esc(id)}"><span>Общий расход</span><b>${fmt(x.spent)}</b></button>`:''}${x.details.map(d=>`<${d.allocationId?'div':'button'} class="list-row" ${d.allocationId?'':`data-action="detail-edit" data-id="${esc(id)}" data-entry="${esc(d.id)}"`}><span>${esc(d.note||'Расход')}<small> · ${esc(d.date)}</small></span><b>${fmt(d.amount)}</b></${d.allocationId?'div':'button'}>`).join('')||(!x.spent?'<div class="empty">Нет расходов.</div>':'')}</div>${button('+ Добавить расход','detail-add','solid',`data-id="${esc(id)}" data-return="details"`)}`);
}
function showDetailedManual(id){
 const c=calculate(state),x=c.m.cats.find(x=>x.id===id);if(!x)return;if(x.food||x.temporary===true){showCategoryExpense(id);return}
 createCategoryEditPad(c,x,'expense',[['spent','Потрачено',x.spent]]);
 openExpenseModal(x.name,`${categoryEditFields()}${categoryEditKeys('detail-manual-save',id,'OK')}${button('Назад','details-open','secondary',`data-id="${esc(id)}"`)}`);renderCategoryEditPad();
}
function showCategoryDetail(id,entry='',returnTo='full'){
 const c=calculate(state),x=c.m.cats.find(x=>x.id===id);if(!x)return;if(x.food||x.temporary===true){showCategoryExpense(id);return}
 const d=entry?x.details.find(y=>y.id===entry&&!y.allocationId):null;
 if(entry&&!d)throw Error('Расход не найден');
 createCategoryEditPad(c,x,'detail',[['amount','Потрачено',d?.amount||0]]);
 categoryEditPad.entry=entry;categoryEditPad.returnTo=returnTo;
 openExpenseModal(d?'Изменить расход':'Подробный расход',`${categoryEditFields(`<label class="plan-key-field expense-note-field"><span>Описание</span><input id="detail-note" type="text" value="${esc(d?.note||'')}" data-textpad inputmode="none"></label>`)}${categoryEditKeys('detail-save',id,d?'Сохранить':'Добавить',true)}${d?button('Удалить','detail-delete','danger',`data-id="${esc(id)}" data-entry="${esc(entry)}"`):''}`);
 const header=document.createElement('div');header.className='detail-dialog-header';
 header.innerHTML=button('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>','detail-back','detail-dialog-back',`data-id="${esc(id)}" aria-label="Назад"`);
 header.append(modal.querySelector('#modal-title'),modal.querySelector('.close'));modal.querySelector('.expense-sheet-body').prepend(header);
 renderCategoryEditPad();
}
function saveCategoryDetail(id){
 const {x,pad}=categoryEditTarget(id,'detail'),amount=keypadNonnegative(pad.values.amount);
 if(x.food||x.temporary===true)throw Error('Категория не поддерживает подробные расходы');
 if(amount<=0)throw Error('Введите сумму');
 const note=get('detail-note').trim(),d=pad.entry?x.details.find(y=>y.id===pad.entry&&!y.allocationId):null;
 if(pad.entry&&!d)throw Error('Расход не найден');
 if(change(()=>{delete x.swipeClose;if(d)Object.assign(d,{amount,note});else x.details.push({id:uid(),date:dayOf(state),amount,note})})){
  if(pad.returnTo==='details')showDetailedExpenses(id);else showCategory(id)
 }
}
let planKeypad=null;
function renderPlanKeypad(){
 if(!planKeypad)return;
 for(const item of modal.querySelectorAll('[data-action="plan-key-select"]')){
  const field=item.dataset.field,active=field===planKeypad.active;
  item.classList.toggle('active',active);item.setAttribute('aria-pressed',String(active));
  item.querySelector('strong').textContent=keypadDisplay(planKeypad.values[field])+' ₴';
 }
 keypadSaveLabel(planKeypad.values[planKeypad.active]);
}
function showCategoryPlans(id){
 const c=calculate(state),x=c.m.cats.find(x=>x.id===id);
 if(!x)return;
 if(x.food){showCategory(id);return}
 planKeypad={id,key:c.key,active:'monthly',overallEdited:false,values:{monthly:valueInput(budgetFor(x,c.key)),overall:valueInput(x.target??0)}};
 openExpenseModal(x.name,`<div class="plan-key-fields">${[['monthly','План на месяц'],['overall','Общий план']].map(([field,label])=>`<button class="plan-key-field" data-action="plan-key-select" data-field="${field}" aria-pressed="false"><span>${label}</span><strong></strong></button>`).join('')}</div>${keypadHtml('plan-keypad')}<div class="button-row">${button('Очистить','plan-keypad-clear','secondary')}${button('Сохранить','category-plans-save','solid',`data-id="${esc(id)}" data-keypad-save-label="Сохранить"`)}</div>`);
 renderPlanKeypad();
}
function editPlanKeypad(d){
 if(!planKeypad||!modal.querySelector('.plan-key-fields'))return;
 const field=planKeypad.active;
 if(field==='overall')planKeypad.overallEdited=true;
 planKeypad.values[field]=keypadNext(planKeypad.values[field],d);
 renderPlanKeypad();
}
function saveCategoryPlans(id){
 const c=calculate(state),x=c.m.cats.find(x=>x.id===id);
 if(!x||x.food||!planKeypad||planKeypad.id!==id||planKeypad.key!==c.key)throw Error('Откройте редактор планов снова');
 const monthly=keypadNonnegative(planKeypad.values.monthly),target=x.target==null&&!planKeypad.overallEdited?null:keypadNonnegative(planKeypad.values.overall);
 if(change(()=>setCategoryPlans(x,monthly,target,c.key))){planKeypad=null;closeModal()}
}
function saveCategory(id){
 const {x,pad}=categoryEditTarget(id,'full'),v=pad.values;
 if(x.food){
  const total=keypadNonnegative(v.spent);
  const people=keypadInteger(v.people),period=keypadInteger(v.period),daily=keypadNonnegative(v.daily),extra=keypadNonnegative(v.extra);
  if(!Number.isInteger(people)||people<0||people>30||!Number.isInteger(period)||period<0||period>31)throw Error('Проверьте количество человек и период');
  if(!Number.isSafeInteger(daily*people*daysInMonth(pad.key)+extra))throw Error('Проверьте сумму плана');
  if(change(()=>{setDynamicSpent(x,total);if(daily*people*daysInMonth(pad.key)+extra!==budgetFor(x,pad.key))delete x.swipeClose;x.food={...x.food,daily,people,extra,period};delete x.expenseMode})){categoryEditPad=null;closeModal()}
 }else{
  if(pad.manualLocked!==(x.expenseMode==='detailed'))throw Error('Режим категории изменился. Откройте редактор снова');
  const target=x.target==null&&!pad.overallEdited?null:keypadNonnegative(v.target),budget=keypadNonnegative(v.budget);
  // A detailed category may contain older aggregate spending. Never clear or
  // modify that stored amount from this read-only field.
  const spent=pad.manualLocked?x.spent:keypadNonnegative(v.spent);
  if(change(()=>{setCategoryPlans(x,budget,target,pad.key);setCategorySpent(x,spent)})){categoryEditPad=null;closeModal()}
 }
}
function incomeEntryField(label,id,value,type='text',extra=''){
 return `<label class="plan-key-field income-entry-field"><span>${esc(label)}</span><input id="${id}" type="${type}" value="${esc(value)}" ${type==='text'&&!/inputmode=/.test(extra)?'data-textpad inputmode="none"':''} ${extra}></label>`;
}
let incomePadValue='0';
function showIncome(id=null,toggleOnly=false){
 const x=calculate(state).m.income.find(x=>x.id===id),i=x||{date:dayOf(state),amount:0,source:incomeRecipients(state)[0]||'Я',tag:'',received:false,recurring:true};
 if(toggleOnly&&x){
  openExpenseModal('Операция дохода',`<div class="amount-display">${fmt(i.amount)}</div><p>${esc(i.source)} · #${esc(i.tag)} · ${esc(i.date)}</p><label class="inline">Получено полностью <input type="checkbox" id="received" ${i.received?'checked':''}></label><div class="button-row">${button('Сохранить','income-toggle-save','solid',`data-id="${esc(id||'')}"`)}</div>`);
  return;
 }
 incomePadValue=valueInput(i.amount);
 openExpenseModal(x?'Редактировать доход':'Новый доход',`${incomeEntryField('Дата','date',i.date,'date')}${incomeEntryField('Сумма в грн','amount',incomePadValue,'text','readonly inputmode="none" class="income-amount"')}
 <label class="plan-key-field income-entry-field"><span>Получатель</span><select id="source">${recipientNames(state).map(name=>`<option value="${esc(name)}" ${name===(i.source||'Прочее')?'selected':''}>${esc(name)}</option>`).join('')}</select></label>
 ${incomeEntryField('Хэштег','tag',i.tag,'text','class="income-tag"')}
 <label class="inline">Повторять ежемесячно <input type="checkbox" id="recurring" ${i.recurring?'checked':''}></label>
 ${keypadHtml('income-amount-key')}<div class="button-row income-entry-actions">${button('Сохранить','income-save','solid',`data-id="${esc(id||'')}" data-keypad-save-label="Сохранить"`)}</div>`);
 const body=modal.querySelector('.expense-sheet-body');
 body.classList.add('income-sheet-body');
 const header=document.createElement('div');header.className='detail-dialog-header';
 header.innerHTML=button('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>','income-editor','detail-dialog-back','aria-label="Назад"');
 modal.querySelector('.close')?.remove();header.append(modal.querySelector('#modal-title'));body.prepend(header);
 const field=modal.querySelector('#amount.income-amount');
 if(field){field.focus({preventScroll:true});renderIncomeKeypad()}
}
function renderIncomeKeypad(){
 const field=modal.querySelector('#amount.income-amount');if(!field)return;
 field.value=keypadDisplay(incomePadValue);keypadSaveLabel(incomePadValue);
}
function editIncomeKeypad(digit){
 if(!modal.querySelector('#amount.income-amount')||modal.querySelector('.detail-text-mode'))return;
 incomePadValue=keypadNext(incomePadValue,digit);renderIncomeKeypad();
}
function showEditor(){const list=calculate(state).m.income;openExpenseModal('Редактор поступлений',`${list.map(x=>`<div class="list-row income-editor-row"><button class="income-editor-edit" data-action="income-edit" data-id="${esc(x.id)}"><span>${esc(x.date)} · ${esc(x.source)}<br><small>#${esc(x.tag)}</small></span><b>${fmt(x.amount)}</b></button>${button(ico('trash'),'income-delete','danger category-detail-trash',`data-id="${esc(x.id)}" aria-label="Удалить поступление" title="Удалить поступление"`)}</div>`).join('')}${button('+ Добавить поступление','income-add')}<div class="income-editor-bottom-space" aria-hidden="true"></div>`)}
let recipientDraft=null;
function showIncomeRecipients(){
 const original=recipientNames(state);
 recipientDraft={owner:state,original,rows:original.map(name=>({original:name,name}))};
 renderIncomeRecipients();
}
function captureRecipientDraft(){
 if(!recipientDraft||recipientDraft.owner!==state||JSON.stringify(recipientNames(state))!==JSON.stringify(recipientDraft.original))throw Error('Список получателей изменился. Откройте настройки заново');
 for(const [i,row] of recipientDraft.rows.entries())row.name=get('recipient-'+i);
 return recipientDraft.rows;
}
function renderIncomeRecipients(){
 const rows=recipientDraft.rows;
 openModal('Получатели',`<p class="small-note">Количество: ${rows.length}</p><div class="recipient-editor-list">${rows.map((r,i)=>`<div class="recipient-edit-row">${formField('Получатель '+(i+1),'recipient-'+i,r.name,'text','class="recipient-name-field"')}${button(ico('trash'),'income-recipient-delete','danger recipient-delete',`data-index="${i}" aria-label="Удалить получателя ${i+1}"`)}</div>`).join('')}</div>${button('+ Добавить получателя','income-recipient-add','secondary recipient-add')}<p class="small-note">Переименование изменит название в существующих поступлениях. Получателя с поступлениями можно удалить после их переноса к другому получателю.</p>${button('Сохранить','income-recipients-save')}`);
}
function addIncomeRecipient(){
 const rows=captureRecipientDraft(),used=new Set(rows.map(r=>r.name.trim()));
 let n=1;while(used.has('Получатель '+n))n++;
 rows.push({original:null,name:'Получатель '+n});renderIncomeRecipients();
}
function deleteIncomeRecipient(index){
 const rows=captureRecipientDraft(),r=rows[index];if(!r)return;
 if(rows.length===1)throw Error('Должен остаться хотя бы один получатель');
 if(r.original!==null&&recipientInUse(state,r.original))throw Error('У этого получателя есть поступления. Сначала измените получателя в этих операциях');
 rows.splice(index,1);renderIncomeRecipients();
}
function saveIncomeRecipients(){
 const rows=captureRecipientDraft();
 if(change(()=>updateIncomeRecipients(state,rows))){recipientDraft=null;closeModal()}
}
function showGroupRows(name,by){
 const list=calculate(state).m.income.filter(x=>(x[by]||'Прочее')===name);
 const grouped=incomeGroups(list,'source');
 openExpenseModal((by==='tag'?'#':'')+name,`<div class="income-detail"><div class="income-detail-total"><span>Всего</span><strong>${fmt(list.reduce((a,x)=>a+x.amount,0))}</strong></div>${grouped.map(g=>`<section class="income-detail-group"><div class="income-detail-group-head"><h3>${esc(g.name)}</h3><strong>${fmt(g.total)}</strong><small>${g.rows.length} оп.</small></div>${g.rows.map(operationHtml).join('')}</section>`).join('')||'<p class="empty">Операций нет.</p>'}</div>`)
}
const GLOBAL_CURRENCIES=['UAH','USD','EUR','PLN','GBP','CHF','CAD','JPY','CZK','SEK','NOK','AUD'];
const currencyOptions=selected=>GLOBAL_CURRENCIES.map(c=>`<option ${c===selected?'selected':''}>${c}</option>`).join('');
function showAppearanceThemes(){
 openModal('Цветовая тема',Object.entries(APPEARANCE_THEMES).map(([theme,palette])=>button(esc(palette.label)+(theme===appearanceTheme?' ✓':''),'appearance-theme-select','list-row',`data-theme-name="${theme}" aria-pressed="${theme===appearanceTheme}"`)).join(''));
}
function chooseAppearanceTheme(theme){
 if(!validTheme(theme))return;
 // Storage errors must not interfere with the ledger or leave a mixed palette.
 try{persist('appearance-theme',theme)}catch{notice('Не удалось сохранить тему на устройстве')}
 applyAppearanceTheme(theme);
 const name=app.querySelector('[data-action="appearance-theme"] span:last-child');
 if(name)name.textContent=APPEARANCE_THEMES[appearanceTheme].label;
 closeModal();
}
function showDate(){
 openModal('Рабочая дата',`${formField('Выбрать любую дату','working',dayOf(state),'date')}${button('Сохранить','date-save')}${button('Вернуться к сегодняшней дате','date-today','secondary date-today')}`);
}
function saveWorkingDate(today=false){
 const date=today?null:get('working');
 if(!today&&!date)throw Error('Выберите дату');
 if(change(()=>{state.settings.workingDate=date;month(state)})){closeModal();updateRates()}
}
function showGlobalCurrency(kind){
 if(!['primary','secondary'].includes(kind))return;
 const title=kind==='primary'?'Основная валюта':'Дополнительная валюта';
 openModal(title,`<label>Валюта<select id="global-currency">${currencyOptions(state.settings[kind])}</select></label><p class="small-note">Ввод в базовой валюте учёта UAH. Выбор валюты меняет только представление.</p>${button('Сохранить','global-currency-save','solid',`data-kind="${kind}"`)}`);
}
function saveGlobalCurrency(kind){
 if(!['primary','secondary'].includes(kind))return;
 const value=get('global-currency');if(!GLOBAL_CURRENCIES.includes(value))throw Error('Выберите валюту');
 const other=kind==='primary'?'secondary':'primary';
 // Selecting the other active currency can swap the pair only with explicit confirmation.
 if(value===state.settings[other]&&!confirm('Поменять основную и дополнительную валюты местами?'))return;
 if(change(()=>{const previous=state.settings[kind];if(value===state.settings[other])state.settings[other]=previous;state.settings[kind]=value})){closeModal();updateRates()}
}
function showStorages(){
 openModal('Три хранилища',`${state.storages.map((s,i)=>formField('Хранилище '+(i+1),'store-'+i,s.name,'text','class="storage-name-field"')).join('')}${button('Сохранить','storage-names-save')}`);
 const first=modal.querySelector('#store-0');
 if(first){
  // Use the already prepared readonly/inputmode=none field on touch devices.
  // Open the custom keyboard even when the embedded browser defers focus.
  first.focus({preventScroll:true});showTextPad(first);setTextSelection(first,first.value.length);
 }
}
let bufferPadValue='0';
function showBuffer(){
 bufferPadValue=valueInput(state.buffer.amount);
 openModal('Буфер',`${formField('Размер буфера','buffer',bufferPadValue,'text','inputmode="none" readonly class="buffer-amount"')}<label class="inline">Буфер физически отложен <input type="checkbox" id="separate" ${state.buffer.separate?'checked':''}></label><p class="small-note">Если снят, сумма уже находится в трёх рабочих хранилищах. При возврате измените реальные остатки, чтобы деньги не были учтены дважды.</p><div class="buffer-keypad-footer">${button('Сохранить','buffer-save','solid','data-keypad-save-label="Сохранить"')}${keypadHtml('buffer-key')}</div>`);
 // Retain the normal centered dialog and its form. On short screens only the
 // form scrolls; the custom keypad and confirmation remain visible.
 const footer=modal.querySelector('.buffer-keypad-footer'),body=document.createElement('div');
 body.className='buffer-editor-body';body.append(...[...modal.childNodes].filter(n=>n!==footer));modal.prepend(body);
 const field=modal.querySelector('#buffer');field.focus({preventScroll:true});renderBufferKeypad();
}
function renderBufferKeypad(){
 const field=modal.querySelector('#buffer.buffer-amount');if(!field)return;
 field.value=keypadDisplay(bufferPadValue);keypadSaveLabel(bufferPadValue);
}
function editBufferKeypad(digit){
 if(!modal.querySelector('.buffer-keypad-footer'))return;
 bufferPadValue=keypadNext(bufferPadValue,digit);renderBufferKeypad();
}
function saveBuffer(){
 if(!modal.querySelector('#buffer.buffer-amount'))return;
 const amount=keypadNonnegative(bufferPadValue),separate=check('separate');
 if(change(()=>{state.buffer.amount=amount;state.buffer.separate=separate}))closeModal();
}
let keypadValue='',keypadId='';
function keypadHtml(action){
 return `<div class="keypad">${['1','2','3','4','5','6','7','8','9','+','0','⌫'].map(n=>button(n,action,'secondary',`data-digit="${n}"`)).join('')}</div>`;
}
function keypadDisplay(v){return String(v).replace(/\+/g,' + ')}
function keypadNonnegative(v){const n=keypadTotal(v);if(n<0)throw Error('Сумма не может быть отрицательной');return n}
function keypadInteger(v){const n=keypadNonnegative(v)/100;if(!Number.isInteger(n))throw Error('Введите целое число');return n}
function keypadSaveLabel(value,integer=false){
 const save=modal.querySelector('[data-keypad-save-label]');if(!save)return;
 if(!String(value).includes('+')){save.textContent=save.dataset.keypadSaveLabel;return}
 try{const sum=keypadTotal(value)/100;save.textContent='✓ '+fmtNum(sum,integer?0:2)+(integer?'':' ₴')}
 catch{save.textContent=save.dataset.keypadSaveLabel}
}
function renderStorageKeypad(){
 const result=modal.querySelector('#keypad-value');if(!result)return;
 result.textContent=keypadDisplay(keypadValue)+' ₴';keypadSaveLabel(keypadValue);
}
function editStorageKeypad(d){
 keypadValue=keypadNext(keypadValue,d);renderStorageKeypad();
}
function blockedManualStorage(x){
 if(!storageBankIds(x).length)return false;
 openModal('Ручной ввод недоступен',`<p>Остаток в хранилище «${esc(x.name)}» обновляется автоматически через Monobank.</p><p class="small-note">Для ручного ввода сначала снимите привязку этого хранилища в настройках Monobank.</p>${button('OK','close')}`);
 return true
}
function showKeypad(id){const x=state.storages.find(x=>x.id===id);if(!x||blockedManualStorage(x))return;keypadId=id;keypadValue=valueInput(calculate(state).m.balances[id]||0);openModal(x.name,`<div class="amount-display" id="keypad-value">${esc(keypadValue)} ₴</div>${keypadHtml('keypad')}<div class="button-row">${button('Очистить','keypad-clear','secondary')}${button('OK','keypad-save','solid','data-keypad-save-label="OK"')}</div>`)}
// Reveal the exact amount inside an actionable form when the badge rounded it to zero.
function differenceFormAmount(d){const code=currency();
 if(d!==0&&(differenceDisplaysZero(d,code)||moneyIn(d,'UAH',code,state.rates)===null))return (d>0?'+':'')+fmtNum(d/100,2)+' ₴';
 return fmt(d,'UAH',code,true);
}
let baseDiff=0;function showDifference(){const c=calculate(state);baseDiff=c.difference;if(c.difference>=0){openModal('Разница',`<div class="amount-display">${differenceFormAmount(c.difference)}</div><p class="small-note">${c.difference===0?'Баланс сошёлся.':'Положительная разница не является автоматическим доходом. Проверьте остатки, расходы и подтверждение поступлений.'}</p>${c.m.allocations.length?button('Отменить последнее распределение','undo-allocation','secondary'):''}${button('Закрыть','close')}`);return}openModal('Распределить расход',`<div class="amount-display">${differenceFormAmount(c.difference)}</div><div id="splits"></div>${button('+ Ещё категория','split-add','secondary')}<p class="small-note">Суммы в гривнах. Можно распределить часть, оставив остаток разницы.</p>${button('Записать расход','split-save')}${c.m.allocations.length?button('Отменить прошлое распределение','undo-allocation','link-btn'):''}`);addSplit(Math.abs(c.difference))}
function addSplit(v=0){const holder=modal.querySelector('#splits');if(!holder)return;const cats=calculate(state).m.cats;holder.insertAdjacentHTML('beforeend',`<div class="split-row"><select aria-label="Категория">${cats.map(x=>`<option value="${esc(x.id)}">${esc(GROUPS[x.group]+' / '+x.name)}</option>`).join('')}</select><input aria-label="Сумма" inputmode="decimal" value="${esc(valueInput(v))}"></div>`)}
let editorGroup=0,editorTab='edit',editorFolder=null,editorDrag=null;
function showCategoryEditorMenu(){showCategoryEditor()}
function folderOptions(m,selected=''){
 return `<option value="">Без папки</option>`+categoryFolders(m,editorGroup).map(name=>`<option value="${esc(name)}" ${name===selected?'selected':''}>${esc(name)}</option>`).join('')
}
function editorGrip(name){
 return `<button type="button" class="category-editor-grip" aria-label="Переместить: ${esc(name)}" title="Перетащить или нажать стрелку вверх/вниз"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h8M8 10h8M8 15h8M8 20h8"/></svg></button>`
}
function showCategoryEditor(scroll=0){
 const m=calculate(state).m,cats=m.cats.filter(x=>x.group===editorGroup),folders=categoryFolders(m,editorGroup);
 if(editorFolder!==null&&!folders.includes(editorFolder))editorFolder=null;
 const edit=editorTab==='edit',inside=!edit&&editorFolder!==null;
 const tabs=`<div class="category-editor-tabs" role="tablist" aria-label="Редактор">${[['edit','Изменить'],['move','Переместить']].map(([tab,name])=>`<button role="tab" aria-selected="${editorTab===tab}" data-action="category-editor-tab" data-tab="${tab}" class="${editorTab===tab?'active':''}">${name}</button>`).join('')}</div>`;
 const categoryRow=(x,child=false)=>{
  const desc=x.temporary===true?'Временная · Общий расход':x.food?'Динамическая':x.expenseMode==='detailed'?'Обычная · Подробные':'Обычная · Общий расход';
  if(edit)return `<div class="category-editor-row ${child?'editor-child':''}"><div class="category-editor-copy"><button class="category-editor-name" data-action="category-name" data-id="${esc(x.id)}"><span><b>${esc(x.name)}</b><small>${desc}</small></span>${ico('edit')}</button><span class="category-folder-picker"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h14m-5-5 5 5-5 5M21 5v14"/></svg><select aria-label="Папка: ${esc(x.name)}" title="Выбрать папку" data-category-folder="${esc(x.id)}">${folderOptions(m,x.section||'')}</select></span></div></div>`;
  return `<div class="category-editor-row" data-editor-item="${esc(inside?x.id:'c:'+x.id)}">${editorGrip(x.name)}<div class="category-editor-name editor-move-label"><span><b>${esc(x.name)}</b></span></div></div>`;
 };
 const folderRow=name=>{
  const members=cats.filter(x=>x.section===name);
  const label=`<span><b>${esc(name)}</b><small>Папка · Категорий: ${members.length}</small></span>`;
  if(edit)return `<div class="category-editor-row editor-folder"><button class="category-editor-name" data-action="category-folder-edit" data-id="${esc(name)}">${label}${ico('edit')}</button></div>${members.map(x=>categoryRow(x,true)).join('')}`;
  return `<div class="category-editor-row editor-folder" data-editor-item="${esc('f:'+name)}">${editorGrip(name)}<button class="category-editor-name" data-action="category-editor-folder-open" data-id="${esc(name)}">${label}${ico('chevron')}</button></div>`;
 };
 const rows=inside?cats.filter(x=>x.section===editorFolder).map(x=>categoryRow(x)).join(''):categoryRootItems(m,editorGroup).map(id=>id.startsWith('f:')?folderRow(id.slice(2)):categoryRow(cats.find(x=>x.id===id.slice(2)))).join('');
 const folderTitle=inside?`<h3 class="editor-folder-title">${esc(editorFolder)}</h3>`:'';
 const addActions=edit?`<div class="category-editor-add-actions">${button(ico('plus')+'<span>Категория</span>','category-name','secondary category-editor-add','aria-label="Добавить категорию"')}${button(ico('plus')+'<span>Папка</span>','category-folder-edit','secondary category-editor-add','aria-label="Добавить папку"')}</div>`:'';
 openModal(GROUPS[editorGroup],`${tabs}${addActions}${folderTitle}<div class="category-editor-list" ${edit?'':'data-editor-kind="level"'}>${rows||'<div class="empty">Список пуст.</div>'}</div>`,true);
 // Match the simple purple back arrow used in detailed expenses. Its
 // destination follows the current level: folder -> root, root -> categories.
 const header=document.createElement('div');header.className='category-editor-header';
 header.innerHTML=button('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>',inside?'category-editor-folder-back':'close','detail-dialog-back category-editor-back','aria-label="Назад"');
 modal.querySelector('.close')?.remove();header.append(modal.querySelector('#modal-title'));modal.prepend(header);
 modal.scrollTop=scroll;
}
function showCategoryName(id){
 const m=calculate(state).m,x=m.cats.find(x=>x.id===id);
 const dynamic=!!x?.food,mode=x?.expenseMode==='detailed'?'detailed':'general';
 openModal(x?'Изменить категорию':'Новая категория',`<div class="category-name-form"><label class="plan-key-field category-name-field"><span>Название</span><input id="cat-name" type="text" value="${esc(x?.name||'')}" data-textpad inputmode="none"></label><div class="plan-key-field category-name-field category-name-expense-field category-name-type-field"><span>Тип категории</span>${x?.temporary===true?'<strong class="category-readonly-value">Временная</strong><input id="cat-kind" type="hidden" value="ordinary">':`<div class="category-editor-tabs expense-mode-switch category-type-switch" role="group" aria-label="Тип категории">${[['ordinary','Обычная'],['dynamic','Динамическая']].map(([kind,label])=>`<button data-action="category-type-mode" data-kind="${kind}" aria-pressed="${(kind==='dynamic')===dynamic}" class="${(kind==='dynamic')===dynamic?'active':''}">${label}</button>`).join('')}</div><input id="cat-kind" type="hidden" value="${dynamic?'dynamic':'ordinary'}">`}</div><div id="cat-expense-options" class="plan-key-field category-name-field category-name-expense-field" ${dynamic?'hidden':''}><span>Учёт расходов</span>${x?.temporary===true?'<strong class="category-readonly-value">Общий</strong><input id="cat-expense-mode" type="hidden" value="general">':`<div class="category-editor-tabs expense-mode-switch" role="group" aria-label="Учёт расходов"><button data-action="category-expense-mode" data-mode="general" aria-pressed="${mode==='general'}" class="${mode==='general'?'active':''}">Общий</button><button data-action="category-expense-mode" data-mode="detailed" aria-pressed="${mode==='detailed'}" class="${mode==='detailed'?'active':''}">Подробные</button></div><input id="cat-expense-mode" type="hidden" value="${mode}">`}</div><label class="plan-key-field category-name-field"><span>Папка</span><select id="cat-section">${folderOptions(m,x?.section||'')}</select></label></div><div class="category-editor-footer">${button('Сохранить','category-name-save','solid',`data-id="${esc(id||'')}"`)}${x?button('Удалить','category-delete','danger',`data-id="${esc(x.id)}"`):''}</div>`,true);
 const header=document.createElement('div');header.className='category-editor-header';
 header.innerHTML=button('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>','category-editor-group','detail-dialog-back category-editor-back',`data-group="${editorGroup}" aria-label="Назад"`);
 modal.querySelector('.close')?.remove();header.append(modal.querySelector('#modal-title'));modal.prepend(header);
 showTextPad(modal.querySelector('#cat-name'));finishTextEditing();
}
function showCategoryFolder(name=''){
 openModal(name?'Изменить папку':'Новая папка',`${formField('Название','folder-name',name)}<div class="category-editor-footer">${button('Сохранить','category-folder-save','solid',`data-id="${esc(name)}"`)}${name?button('Удалить папку','category-folder-delete','danger',`data-id="${esc(name)}"`):''}${button('Назад','category-editor-group','secondary',`data-group="${editorGroup}"`)}</div>`,true);
}
function commitEditorOrder(list){
 const order=[...list.querySelectorAll('[data-editor-item]')].map(x=>x.dataset.editorItem),scroll=modal.scrollTop;
 if(change(()=>reorderCategoryLevel(calculate(state).m,editorGroup,editorFolder,order)))showCategoryEditor(scroll)
}
modal.addEventListener('pointerdown',e=>{
 const handle=e.target.closest('.category-editor-grip');if(!handle||e.button!==0||editorDrag)return;
 const row=handle.closest('[data-editor-item]'),list=row.parentElement;
 editorDrag={pointer:e.pointerId,handle,row,list,order:[...list.children].map(x=>x.dataset.editorItem),start:e.clientY,moved:false};
 handle.setPointerCapture(e.pointerId);row.classList.add('dragging');e.preventDefault();
});
modal.addEventListener('pointermove',e=>{
 const d=editorDrag;if(!d||d.pointer!==e.pointerId)return;
 if(Math.abs(e.clientY-d.start)>4)d.moved=true;if(!d.moved)return;
 const rect=modal.getBoundingClientRect();
 if(e.clientY<rect.top+45)modal.scrollTop-=16;else if(e.clientY>rect.bottom-45)modal.scrollTop+=16;
 for(const row of d.list.querySelectorAll('[data-editor-item]')){
  if(row===d.row)continue;
  const box=row.getBoundingClientRect();
  if(e.clientY>=box.top&&e.clientY<=box.bottom){
   if(e.clientY<box.top+box.height/2){if(d.row.nextElementSibling!==row)d.list.insertBefore(d.row,row)}
   else if(row.nextElementSibling!==d.row)d.list.insertBefore(d.row,row.nextElementSibling);
   if(!d.handle.hasPointerCapture(e.pointerId))try{d.handle.setPointerCapture(e.pointerId)}catch{}
   break
  }
 }
 e.preventDefault()
});
function finishEditorDrag(e,cancel=false){
 const d=editorDrag;if(!d||d.pointer!==e.pointerId)return;editorDrag=null;d.row.classList.remove('dragging');
 if(cancel){showCategoryEditor(modal.scrollTop);return}
 const order=[...d.list.children].map(x=>x.dataset.editorItem);
 if(d.moved&&order.some((id,i)=>id!==d.order[i]))commitEditorOrder(d.list);
}
modal.addEventListener('pointerup',e=>finishEditorDrag(e));
modal.addEventListener('pointercancel',e=>finishEditorDrag(e,true));
modal.addEventListener('keydown',e=>{
 if(!e.target.matches('.category-editor-grip')||!['ArrowUp','ArrowDown'].includes(e.key))return;
 e.preventDefault();const row=e.target.closest('[data-editor-item]'),list=row.parentElement,other=e.key==='ArrowUp'?row.previousElementSibling:row.nextElementSibling;
 if(!other)return;const id=row.dataset.editorItem;list.insertBefore(e.key==='ArrowUp'?row:other,e.key==='ArrowUp'?other:row);commitEditorOrder(list);
 [...modal.querySelectorAll('[data-editor-item]')].find(x=>x.dataset.editorItem===id)?.querySelector('.category-editor-grip')?.focus()
});
modal.addEventListener('change',e=>{
 const input=e.target;
 if(input.matches('[data-category-folder]')){
  const m=calculate(state).m,x=m.cats.find(x=>x.id===input.dataset.categoryFolder);
  if(x&&change(()=>assignCategoryFolder(m,x,input.value)))showCategoryEditor(modal.scrollTop)
 }
});
let temporaryDraft=null,temporaryPadValue='0';
function showTemporaryCategory(folder,el){
 const row=el.closest('.category-swipe');
 if(categoryPlanMode||row?.dataset.swipeSide!=='edit')return;
 const c=calculate(state);
 if(!categoryFolders(c.m,group).includes(folder))throw Error('Папка не найдена');
 setCategorySwipeOpen(row);
 temporaryDraft={owner:state,key:c.key,group,folder};temporaryPadValue='0';
 openExpenseModal('Временная категория',`${incomeEntryField('Название','temporary-name','','text','class="income-tag"')}${incomeEntryField('План на месяц','temporary-amount','0','text','readonly inputmode="none" class="income-amount"')}${keypadHtml('temporary-amount-key')}<div class="button-row">${button('Добавить','temporary-save','solid','data-keypad-save-label="Добавить"')}</div>`);
 modal.querySelector('.expense-sheet-body').classList.add('income-sheet-body','temporary-sheet-body');
 const field=modal.querySelector('#temporary-name');
 if(!textPadTouch())field.focus({preventScroll:true});
 showTextPad(field);
}
function editTemporaryPad(digit){
 const field=modal.querySelector('#temporary-amount');
 if(!field||modal.querySelector('.detail-text-mode'))return;
 temporaryPadValue=keypadNext(temporaryPadValue,digit);field.value=keypadDisplay(temporaryPadValue);keypadSaveLabel(temporaryPadValue);
}
function saveTemporaryCategory(){
 const draft=temporaryDraft,c=calculate(state);
 if(!draft||draft.owner!==state||draft.key!==c.key||!modal.querySelector('#temporary-name'))throw Error('Данные изменились. Откройте папку заново.');
 const name=required(get('temporary-name'),'название'),budget=keypadNonnegative(temporaryPadValue);
 if(change(()=>{addTemporaryCategory(c.m,{group:draft.group,folder:draft.folder,name,budget});expandedCategories.add(JSON.stringify([draft.group,draft.folder]))})){temporaryDraft=null;closeModal()}
}
let savingDraft=null,savingPadValue='0';
function showSaving(blockId='',entryId=''){
 const existing=entryId?state.savings.find(b=>b.id===blockId):null;
 const entry=existing?.entries.find(e=>e.id===entryId);
 if(entryId&&!entry)throw Error('Накопление не найдено. Откройте список заново.');
 const allowed=savingsCurrencies(state),linked=!!savingJarId(entry);
 const selected=existing?.currency||(allowed.includes(currency())?currency():allowed[0]);
 const codes=[...new Set([...allowed,...(existing?[existing.currency]:[])])];
 savingDraft={owner:state,blockId,entryId,originalCurrency:existing?.currency,original:entry?JSON.stringify(entry):null,linked};
 savingPadValue=valueInput(entry?.amount||0);
 openExpenseModal(entry?'Изменить накопление':'Новое накопление',`${incomeEntryField('Название','saving-name',entry?.name||'','text','class="income-tag"')}<label class="plan-key-field income-entry-field"><span>Валюта</span><select id="saving-currency" ${linked?'disabled':''}>${codes.map(code=>`<option value="${esc(code)}" ${selected===code?'selected':''}>${esc(code)}</option>`).join('')}</select></label>${incomeEntryField('Сумма','saving-amount',savingPadValue,'text','readonly inputmode="none" class="income-amount"'+(linked?' aria-disabled="true"':''))}${linked?'<p class="small-note">Сумма обновляется из Monobank. Для ручного ввода сначала отвяжите банку.</p>':''}<p class="small-note saving-currency-note" hidden>При смене валюты сумма не конвертируется.</p>${keypadHtml('saving-amount-key')}<div class="button-row">${button('Сохранить','saving-save','solid','data-keypad-save-label="Сохранить"')}</div>`);
 modal.querySelector('.expense-sheet-body').classList.add('income-sheet-body','saving-form');
 renderSavingKeypad();
 const field=modal.querySelector(entry&&!linked?'#saving-amount':'#saving-name');
 if(entry&&!linked)field.focus({preventScroll:true});
 else{if(!textPadTouch())field.focus({preventScroll:true});showTextPad(field)}
}
function renderSavingKeypad(){
 const field=modal.querySelector('#saving-amount'),save=modal.querySelector('[data-action="saving-save"]');
 if(!field||!save)return;
 field.value=keypadDisplay(savingPadValue);
 const code=get('saving-currency');
 for(const key of modal.querySelectorAll('[data-action=saving-amount-key]'))key.disabled=!!savingDraft?.linked;
 field.closest('label').querySelector('span').textContent='Сумма в '+code;
 const note=modal.querySelector('.saving-currency-note');
 if(note)note.hidden=!savingDraft?.originalCurrency||savingDraft.originalCurrency===code;
 save.textContent='Сохранить';
 if(savingPadValue.includes('+'))try{save.textContent='✓ '+fmtNum(keypadTotal(savingPadValue)/100,2)+' '+symbol(code)}catch{}
}
function editSavingKeypad(digit){
 if(!modal.querySelector('#saving-amount')||modal.querySelector('.detail-text-mode')||savingDraft?.linked)return;
 savingPadValue=keypadNext(savingPadValue,digit);renderSavingKeypad();
}
modal.addEventListener('change',e=>{if(e.target.id==='saving-currency')renderSavingKeypad()});
function saveSaving(){
 const draft=savingDraft;
 if(!draft||!modal.querySelector('#saving-amount')||draft.owner!==state)throw Error('Данные изменились. Откройте накопление заново.');
 if(draft.entryId){
  const block=state.savings.find(b=>b.id===draft.blockId),entry=block?.entries.find(e=>e.id===draft.entryId);
  if(block?.currency!==draft.originalCurrency||JSON.stringify(entry)!==draft.original)throw Error('Накопление изменилось. Откройте его заново.');
 }
 const name=get('saving-name'),currency=get('saving-currency'),amount=keypadNonnegative(savingPadValue);
 if(change(()=>{
  saveSavingEntry(state,{blockId:draft.blockId,entryId:draft.entryId,name,currency,amount});
  // A newly created or moved entry must not be hidden by a previous filter.
  savingsFilter={...savingsFilter,currency:''};
 })){savingDraft=null;closeModal()}
}
function removeSaving(blockId,entryId,el){
 if(el.closest('[data-saving-swipe]')?.dataset.swipeSide!=='edit')return;
 if(change(()=>deleteSavingEntry(state,blockId,entryId)))notice('Накопление удалено');
}
function showSavingsFilter(){
 const groups=savingsGroups(state);
 const codes=[...new Set([...savingsCurrencies(state),...groups.map(g=>g.currency)])];
 const options=(values,selected,all)=>`<option value="">${esc(all)}</option>${values.map(v=>`<option value="${esc(v)}" ${v===selected?'selected':''}>${esc(v)}</option>`).join('')}`;
 openExpenseModal('Фильтр накоплений',`<label>Название<select id="saving-filter-order">${[['name','От А до Я'],['name-desc','От Я до А']].map(([v,label])=>`<option value="${v}" ${v===savingsFilter.order?'selected':''}>${label}</option>`).join('')}</select></label><label>Валюта<select id="saving-filter-currency">${options(codes,savingsFilter.currency,'Все валюты')}</select></label><div class="button-row">${button('Сбросить','saving-filter-reset','secondary')}${button('Применить','saving-filter-apply')}</div>`);
}
function applySavingsFilter(reset=false){
 if(reset)savingsFilter={currency:'',order:'name'};
 else savingsFilter={currency:get('saving-filter-currency'),order:get('saving-filter-order')==='name-desc'?'name-desc':'name'};
 render();if(!overlay.hidden)closeModal();
}
let savingLinkDraft=null;
function linkOpen(draft,title,body){
 openExpenseModal(title,body);
 if(draft)draft.view=expenseSheetGeneration;
}
function showSavingsLinks(){
 savingLinkDraft=null;
 const groups=savingsGroups(state);
 linkOpen(null,'Связать с Monobank',groups.length?`<p class="small-note">Выберите накопление. Сумма связанной записи будет обновляться из банки той же валюты.</p>${groups.map(g=>`<h3 class="saving-link-currency">${esc(g.currency)}</h3>${g.entries.map(({blockId,entry})=>`<button class="list-row saving-link-choice" data-action="saving-link-select" data-id="${esc(blockId)}" data-entry="${esc(entry.id)}"><span>${esc(entry.name)}${savingJarId(entry)?'<small>Связано</small>':''}</span><b>${fmt(entry.amount,g.currency,g.currency)}</b></button>`).join('')}`).join('')}`:'<p class="small-note">Сначала добавьте накопление кнопкой +.</p>');
}
function savingLinkTarget(draft){
 const block=state.savings.find(b=>b.id===draft?.blockId),entry=block?.entries.find(e=>e.id===draft?.entryId);
 if(!draft||savingLinkDraft!==draft||overlay.hidden||expenseSheetClosing||draft.view!==expenseSheetGeneration||draft.owner!==state||draft.version!==mutationVersion||block?.currency!==draft.currency||JSON.stringify(entry)!==draft.original)throw Error('Данные изменились. Откройте список заново.');
 return {block,entry};
}
function savingLinkViewOpen(draft){
 return savingLinkDraft===draft&&!overlay.hidden&&!expenseSheetClosing&&draft.view===expenseSheetGeneration;
}
function savingLinkStillOpen(draft){
 if(!savingLinkViewOpen(draft))return false;
 savingLinkTarget(draft);return true;
}
function linkControls(draft){
 return `<div class="mono-controls mono-map-controls">${draft.linked?button('Отвязать банку','saving-unlink','danger'):''}${button('Назад','saving-link-menu','secondary')}</div>`;
}
function savingJarMenu(draft,accounts=[],cached=false,error=''){
 savingLinkTarget(draft);
 draft.accounts=accounts;draft.cached=cached;draft.error=error;draft.proposal=null;
 const rows=selectableSavingJars(accounts,draft.currency);
 linkOpen(draft,'Выберите банку',`<p class="small-note">${esc(draft.name)} · ${esc(draft.currency)}</p>${error?`<p class="error">${esc(error)}</p>`:cached?'<p class="small-note">Последние полученные остатки; запрос к банку доступен раз в минуту.</p>':''}${draft.linked?'<p class="small-note">Это накопление уже связано. Можно выбрать другую банку или отвязать.</p>':''}${rows.map(a=>`<button class="list-row saving-link-choice" data-action="saving-jar-select" data-jar="${esc(a.id)}"><span>${esc(a.name)}${a.id===draft.linked?'<small>Текущая привязка ✓</small>':''}</span><b>${fmt(a.amount,draft.currency,draft.currency)}</b></button>`).join('')||(!error?'<div class="empty">Банки в этой валюте не найдены.</div>':'')}${error&&(!configReady()||!bankConnected)?button('Подключить Monobank','mono','secondary'):''}${linkControls(draft)}`);
}
async function chooseSavingLink(blockId,entryId){
 if(monoBusy||refreshing||syncing||conflict){notice('Дождитесь завершения синхронизации или обновления');return}
 const block=state.savings.find(b=>b.id===blockId),entry=block?.entries.find(e=>e.id===entryId);
 if(!entry)throw Error('Накопление не найдено');
 const startedDay=localDay();
 const draft={owner:state,version:mutationVersion,blockId,entryId,currency:block.currency,name:entry.name,original:JSON.stringify(entry),linked:savingJarId(entry),startedDay,account:null,accounts:[],cached:false,error:'',proposal:null};
 savingLinkDraft=draft;
 linkOpen(draft,'Выберите банку',`<p class="small-note" id="saving-link-wait">Загружаем банки в ${esc(block.currency)}…</p>${linkControls(draft)}`);
 if(!bankRefreshAllowed(dayOf(state),localDay(),startedDay)){savingJarMenu(draft,[],false,'Для привязки вернитесь к сегодняшней дате.');return}
 monoBusy=true;
 try{
  if(!await ensureAuth()){bankConnected=false;throw Error('Подключите Google и Monobank в настройках.')}
  if(!savingLinkStillOpen(draft))return;
  draft.account=meta.accountId;const bankDrive=drive;
  const token=await bankDrive.readBankToken();bankConnected=!!token;
  if(!token)throw Error('Подключите персональный токен Monobank.');
  if(!savingLinkStillOpen(draft))return;
  if(draft.account!==meta.accountId||drive!==bankDrive)throw Error('Подключение Google изменилось. Откройте список заново.');
  const result=await mono.balance(token);
  if(!savingLinkStillOpen(draft))return;
  if(draft.account!==meta.accountId||drive!==bankDrive)throw Error('Подключение Google изменилось. Откройте список заново.');
  if(!bankRefreshAllowed(dayOf(state),localDay(),startedDay))throw Error('Рабочая дата изменилась. Откройте список заново.');
  bankAccounts=result.accounts;savingJarMenu(draft,result.accounts,result.cached);
 }catch(e){
  if(savingLinkViewOpen(draft)){
   try{savingLinkTarget(draft);savingJarMenu(draft,[],false,e.message)}
   catch{savingLinkDraft=null;linkOpen(null,'Связать с Monobank',`<p class="error">Данные изменились. Откройте список заново.</p>${button('К списку','saving-link-menu','secondary')}`)}
  }
 }
 finally{monoBusy=false}
}
const exactSavingAmount=(value,code)=>fmtNum(value/100,2)+' '+symbol(code);
function chooseSavingJar(jarId){
 const draft=savingLinkDraft,{entry}=savingLinkTarget(draft);
 if(monoBusy||refreshing||syncing||conflict||!bankRefreshAllowed(dayOf(state),localDay(),draft.startedDay)||!configReady()||draft.account!==meta.accountId)throw Error('Данные изменились. Откройте список заново.');
 const jar=selectableSavingJars(draft.accounts,draft.currency).find(a=>a.id===jarId);
 if(!jar)throw Error('Банка недоступна в этой валюте');
 const duplicate=savingJarUses(state,jarId,draft.blockId,draft.entryId);
 const proposal={jarId,expectedAmount:entry.amount,expectedBankAmount:jar.amount,needsAmount:entry.amount!==jar.amount,needsDuplicate:duplicate.length>0};
 draft.proposal=proposal;
 if(!proposal.needsAmount&&!proposal.needsDuplicate){confirmSavingJar(false);return}
 linkOpen(draft,'Подтвердить привязку',`<p>${esc(entry.name)} → ${esc(jar.name)}</p>${proposal.needsAmount?`<p class="reset-warning">Сумма накопления будет заменена балансом банки.</p><div class="summary-box"><p><span>Сейчас</span><b>${esc(exactSavingAmount(entry.amount,draft.currency))}</b></p><p><span>После привязки</span><b>${esc(exactSavingAmount(jar.amount,draft.currency))}</b></p></div>`:''}${proposal.needsDuplicate?`<p class="reset-warning">Эта банка уже используется: ${esc(duplicate.map(x=>x.name).join(', '))}. Сумма может учитываться повторно.</p>`:''}<div class="button-row">${button('Отмена','saving-jar-back','secondary')}${button('Связать','saving-jar-confirm')}</div>`);
}
function confirmSavingJar(confirmed){
 const draft=savingLinkDraft;
 savingLinkTarget(draft);
 if(!draft.proposal||(!confirmed&&(draft.proposal.needsAmount||draft.proposal.needsDuplicate)))return;
 if(monoBusy||refreshing||syncing||conflict||!bankRefreshAllowed(dayOf(state),localDay(),draft.startedDay)||!configReady()||draft.account!==meta.accountId)throw Error('Данные изменились. Откройте список заново.');
 const {jarId,expectedAmount,expectedBankAmount}=draft.proposal;
 if(change(()=>setSavingJarLink(state,draft.blockId,draft.entryId,jarId,draft.accounts,{expectedAmount,expectedBankAmount,confirmed,duplicateConfirmed:confirmed}))){savingLinkDraft=null;closeModal();notice('Накопление связано с Monobank')}
}
function removeSavingJarLink(){
 const draft=savingLinkDraft;
 savingLinkTarget(draft);
 if(refreshing||syncing||conflict)throw Error('Дождитесь завершения синхронизации или обновления');
 if(change(()=>unlinkSavingJar(state,draft.blockId,draft.entryId))){savingLinkDraft=null;closeModal();notice('Банка отвязана. Сумма сохранена.')}
}
function showGoogle(){
 const pending=authPending;
 const controls=pending?'<p>Подключить '+esc(pending.label)+' к этому аккаунту Telegram?</p>'+button('Подтвердить аккаунт','google-confirm')+button('Отмена','google-cancel','secondary'):authUrl?'<p>Откройте Google в обычном браузере. Затем вернитесь сюда и подтвердите аккаунт.</p>'+button('Продолжить в браузере','google-open')+button('Проверить вход','google-check','secondary')+button('Отмена','google-cancel','secondary'):configReady()?button('Синхронизировать сейчас','sync')+button(tg?.initData?'Отключить Google от Telegram':'Отключить Google в браузере','google-disconnect','secondary'):button('Подключить Google','google-connect')+(meta.accountId?button('Проверить подключение','google-check','secondary'):'');
 openModal('Синхронизация Google Drive',`<p class="small-note">Личная база хранится в скрытом хранилище F.Recount на Google Drive. Вход не предоставляет доступ к остальным файлам.</p>${meta.accountLabel?'<p>Аккаунт: '+esc(meta.accountLabel)+'</p>':''}<p class="small-note">${esc(meta.dirty&&meta.accountId&&!meta.paused?'Ожидает синхронизации':lastSyncLabel||(meta.accountId?'Проверяем подключение':'Не подключено'))}</p>${meta.lastSuccess?'<p class="small-note">Последняя успешная синхронизация: '+esc(timeLabel(meta.lastSuccess))+'</p>':''}${controls}${conflict?button('Разрешить конфликт','conflict','secondary'):''}<hr><p class="small-note">В Telegram вход запоминается для аккаунта. В обычном браузере действует сохранённая сессия. При отсутствии интернета изменения остаются на устройстве.</p>`)
}
function showMono(){
 const mode=monoMenuMode(configReady(),bankConnected,bankMappingOpen);
 const controls=mode==='google'?button('Подключить Google','google','secondary'):mode==='connect'?formField('Персональный токен Monobank','mono-token','','text','autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" data-1p-ignore data-lpignore="true" data-bwignore="true"')+button('Подключить токен','mono-connect'):mode==='mapping'?bankMappingHtml():('<div class="mono-controls">'+button('Обновить список счетов','mono-list')+button('Отключить токен','mono-disconnect','danger')+'</div>');
 openModal('Monobank',`<p class="small-note">${bankConnected?'Токен подключён к Google Drive':'Токен не подключён'}${meta.accountLabel?' · '+esc(meta.accountLabel):''}</p>${controls}<p class="small-note">Персональный токен хранится в закрытом файле на вашем Google Drive. Без дополнительного шифрования. Приложение запрашивает только текущие остатки напрямую у банка; платежи и выписки не запрашиваются.</p>`)
}
async function openMono(){
 bankMappingOpen=false;
 if(!await ensureAuth()){bankConnected=false;bankAccounts=[];showMono();return}
 try{const token=await drive.readBankToken();bankConnected=!!token;if(!token||token!==mono.token){bankAccounts=[];mono.clear()}}catch(e){bankConnected=true;bankAccounts=[];mono.clear();showMono();throw e}showMono()
}
function bankMappingHtml(){
 const existing=state.storages.flatMap(storageBankIds),available=selectableBankSources(bankAccounts,existing);
 return `<h3>Привязки хранилищ</h3><p class="small-note">Выберите до пяти источников для каждого места. Белая и чёрная карты и гривневые банки с балансом больше 1 грн. Без привязок — ручной ввод. Запрос не чаще раза в минуту.</p>${!available.length?'<p class="small-note">Подходящие гривневые счета и банки не найдены.</p>':''}${state.storages.map((s,i)=>{
  const selected=storageBankIds(s),options=[...available.filter(a=>a.type!=='jar'||a.balance>100||selected.includes(a.id)),...selected.filter(id=>!available.some(a=>a.id===id)).map(id=>({id,name:'Ранее привязанный источник',balance:null,creditLimit:0}))];
  return `<details class="bank-group" ${i===0?'open':''}><summary><span>${esc(s.name)}</span><small class="bank-count">${selected.length}/${MAX_BANK_SOURCES}</small></summary><div class="bank-options" data-bank-group="${i}">${options.length?options.map(a=>`<label class="bank-option"><input type="checkbox" data-bank-source value="${esc(a.id)}" ${selected.includes(a.id)?'checked':''}><span>${esc(a.name)}<small>${a.balance===null?'Временно недоступен':fmt(a.balance,'UAH','UAH')}${a.creditLimit?' · без кредитного лимита':''}</small></span></label>`).join(''):'<p class="small-note">Ручной ввод</p>'}</div></details>`;
 }).join('')}<div class="mono-controls mono-map-controls">${button('Сохранить привязки','mono-map')}${button('Назад','mono-back','secondary')}</div>`;
}
function selectedBankIds(){
 return state.storages.map((s,i)=>[...modal.querySelectorAll(`[data-bank-group="${i}"] input:checked`)].map(x=>x.value));
}
function showConflict(){if(!conflict)return;openModal('Конфликт синхронизации',`<p>Есть независимые изменения на другом устройстве. Автоматическая запись остановлена, чтобы не потерять расходы. Все облачные версии сохранены.</p><p class="small-note">Выберите свою локальную версию или последнюю облачную. Перед этим можно скачать резервную копию. Выбранная версия будет записана как новая, не удаляя прежние.</p>${button('Скачать локальную копию','export','secondary')} ${button('Оставить последнюю версию Google','conflict-remote','secondary')} ${button('Применить мою версию','conflict-local','danger')}`)}
function rememberMeta(){persist('record',{'db':state,'drive-meta':meta});closingStatus()}
const stable=s=>JSON.stringify(Object.fromEntries(Object.entries(s).filter(([k])=>!['rates','lastRefresh'].includes(k))));
const headsKey=graph=>graph.heads.map(x=>x.revision).sort().join(',');
async function setConflict(graph){const h=graph.heads[0];if(!h)throw Error('Облачная база отсутствует. Локальная копия не изменена.');const doc=await drive.read(h);conflict={heads:headsKey(graph),state:doc.state};lastSyncLabel='Конфликт: нужен выбор';render();return false}
async function acceptAuth(a){
 if(a.pending){authPending=a.pending;authUrl='';return false}
 if(a.mismatch)throw Error('Выбран другой Google-аккаунт. Локальная база сохранена; подключите '+meta.accountLabel+'.');
 if(!a.connected){drive?.close();drive=null;driveExpires=0;bankConnected=false;bankAccounts=[];mono.clear();return false}
 if(!isSameAccount(meta.accountId,a.account.id))throw Error('Выбран другой Google-аккаунт. Локальная база сохранена.');
 authPending=null;authUrl='';meta.paused=false;const changed=meta.accountId!==a.account.id;meta.accountId=a.account.id;meta.accountLabel=a.account.label;rememberMeta();drive?.close();drive=new GoogleDrive(a.token);driveExpires=a.expiresAt;
 if(changed)conflict=null;return true
}
async function ensureAuth(force=false){
 if(meta.paused&&!force)return false;if(!force&&configReady())return true;
 if(authChecking)return authChecking;
 authChecking=(async()=>{const a=await authServer.session(meta.accountId);return acceptAuth(a)})().finally(()=>authChecking=null);
 return authChecking
}
async function connectDrive(){
 if(syncing||authBusy)throw Error('Синхронизация уже выполняется.');authBusy=true;
 try{const x=await authServer.connect();meta.paused=false;rememberMeta();authUrl=x.url;
  if(!tg?.initData){location.assign(authUrl);return false}
  showGoogle();return false
 }finally{authBusy=false}
}
async function checkDrive(){
 if(authBusy||meta.paused)return false;authBusy=true;
 try{const ok=await ensureAuth(true);if(authPending){showGoogle();return false}if(ok&&!conflict){await syncNow();if(!overlay.hidden&&!expenseSheetClosing&&modal.querySelector('#modal-title')?.textContent==='Синхронизация Google Drive')showGoogle();return true}
 if(!ok&&meta.accountId)lastSyncLabel='Google не подключён; локальная база сохранена';render();return false
 }catch(e){lastSyncLabel=e.message;render();return false}finally{authBusy=false}
}
async function finishPending(graph){
 const pending=meta.pending;if(!pending)return graph;
 if(!graph.byRev.has(pending.revision)){
  if(headsKey(graph)!==pending.parents.slice().sort().join(',')){
   meta.pending=null;meta.dirty=true;rememberMeta();return graph;
  }
  await drive.write(pending);graph=await drive.list();
  if(!graph.byRev.has(pending.revision))throw Error('Копия отправлена. Подтверждение Google ещё не получено; повторите синхронизацию.');
 }
 meta.base=pending.revision;meta.pending=null;meta.dirty=stable(state)!==stable(pending.state);rememberMeta();return graph;
}
async function syncNow(){
 if(syncing||conflict)return false;syncing=true;lastSyncLabel='Синхронизация…';
 try{
  if(!await ensureAuth()){lastSyncLabel=authPending?'Подтвердите Google':meta.accountId?'Google не подключён; изменения сохранены':'Google не подключён';return false;}
  let graph=await finishPending(await drive.list());
  const decision=decideSync(graph,meta.base,meta.dirty);
  if(decision==='missing')throw Error('Облачная база отсутствует. Локальная копия сохранена; восстановите её вручную.');
  if(decision==='conflict')return await setConflict(graph);
  if(decision==='pull'){
   const before=mutationVersion;const doc=await drive.read(graph.heads[0]);if(before!==mutationVersion||meta.dirty)return await setConflict(graph);persist('pull-backup',state);state=validate(doc.state);
   meta.base=doc.revision;meta.dirty=false;saveLocal(false);rememberMeta();
  }
  if(decision==='push'){
   meta.pending=makeSnapshot(state,graph.heads.map(x=>x.revision));rememberMeta();
   graph=await finishPending(graph);
   if(graph.heads.length>1)return await setConflict(graph);
   if(graph.heads.length&&graph.heads[0].revision!==meta.base){meta.dirty=true;rememberMeta();return await setConflict(graph)}
  }
  meta.lastSuccess=new Date().toISOString();rememberMeta();lastSyncLabel='Синхронизировано '+timeLabel(meta.lastSuccess);
  if(meta.dirty){clearTimeout(syncTimer);syncTimer=setTimeout(()=>syncNow().catch(e=>notice(e.message)),1500)}return true;
 }catch(e){lastSyncLabel=e.message;if(e.code==='GOOGLE_EXPIRED')drive=null;throw e}finally{syncing=false;render()}
}
async function resolveConflict(useLocal){
 if(!conflict||syncing||!await ensureAuth())throw Error('Подключите Google и проверьте конфликт снова.');
 syncing=true;const before=mutationVersion;
 try{let graph=await drive.list();if(before!==mutationVersion)throw Error('Локальная база изменилась. Подтвердите выбор заново.');if(headsKey(graph)!==conflict.heads){await setConflict(graph);showConflict();return false}
  const chosen=useLocal?state:validate(conflict.state);
  persist('conflict-local-backup',state);persist('conflict-remote-backup',conflict.state);
  if(!useLocal){state=chosen;saveLocal(false)}
  meta.pending=makeSnapshot(chosen,graph.heads.map(x=>x.revision));meta.dirty=true;rememberMeta();conflict=null;
  graph=await finishPending(graph);
  if(graph.heads.length!==1||graph.heads[0].revision!==meta.base){await setConflict(graph);showConflict();return false}
  meta.lastSuccess=new Date().toISOString();rememberMeta();lastSyncLabel='Синхронизировано '+timeLabel(meta.lastSuccess);closeModal();render();notice('Версия сохранена');return true;
 }finally{syncing=false;render()}
}
async function updateRates(){const requested=dayOf(state).replaceAll('-','');if(state.rates.date===dayOf(state))return;const latest=dayOf(state)>localDay()?localDay().replaceAll('-',''):requested;const url='https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?date='+latest+'&json';try{let r=await fetch(url,{signal:AbortSignal.timeout?.(12000)});let a=await r.json();if(!Array.isArray(a)||!a.length)throw Error('Курс недоступен');state.rates={date:a[0].exchangedate.split('.').reverse().join('-'),values:{UAH:1,...Object.fromEntries(a.filter(x=>x.rate>0).map(x=>[x.cc,x.rate]))}};saveLocal(false);render()}catch{if(!state.rates.date)notice('Курс НБУ пока недоступен')}}
async function refreshAll(){if(refreshing)return;const startedDay=localDay(),startedWorkingDay=dayOf(state),startedAnimation=performance.now();let success=false;refreshing=true;startRefreshFeedback();render();const errors=[];try{
 if(configReady()||meta.accountId){try{if(!await syncNow())errors.push('Google: проверьте синхронизацию')}catch(e){errors.push('Google: '+e.message)}}
 const hasBank=state.storages.some(x=>storageBankIds(x).length)||hasSavingJarLinks(state.savings);
 if(hasBank){
  if(startedWorkingDay!==startedDay||!bankRefreshAllowed(dayOf(state),localDay(),startedDay)){await updateRates();notice('Чтобы обновить остатки Monobank, вернитесь на Сегодня');return}
  if(errors.length)throw Error(errors.join(' · '));
  if(!configReady())errors.push('Monobank: подключите Google');
  else try{const bankVersion=mutationVersion,bankOwner=state,bankDrive=drive,bankAccount=meta.accountId;const token=await bankDrive.readBankToken();bankConnected=!!token;if(!token)throw Error('Подключите персональный токен');const sameBank=()=>bankVersion===mutationVersion&&bankOwner===state&&bankDrive===drive&&bankAccount===meta.accountId&&bankRefreshAllowed(dayOf(state),localDay(),startedDay);if(!sameBank())throw Error('Рабочие данные изменились; вернитесь на Сегодня и обновите заново');const b=await mono.balance(token);if(!sameBank())throw Error('Рабочие данные изменились; вернитесь на Сегодня и обновите заново');if(b.cached)errors.push('Monobank: ещё действует минутный интервал');else{
   bankAccounts=b.accounts;const m=calculate(state).m;const result=applyBankBalances(state.storages,m.balances,bankAccounts),savings=applySavingJarBalances(state.savings,bankAccounts);const changed=result.changed||savings.changed;errors.push(...result.errors,...savings.errors);
   if(changed)saveLocal();
  }}catch(e){errors.push('Monobank: '+e.message)}
 }
 await updateRates();if(errors.length){notice(errors.join(' · '));return}
 state.lastRefresh=new Date().toISOString();saveLocal(hasBank);if(hasBank&&configReady()&&!conflict&&!await syncNow())notice('Баланс обновлён; Google ожидает синхронизации');else success=true
 }finally{
  // Always show a short, visible loading state, even when data is already cached.
  const remaining=REFRESH_MIN_VISIBLE-(performance.now()-startedAnimation);
  if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));
  refreshing=false;finishRefreshFeedback(success);render();
 }}
let dailyBackups=[],dailyBackupAccount=null,backupView=0,restoringBackup=false;
const backupsOpen=()=>!overlay.hidden&&!expenseSheetClosing&&modal.querySelector('#modal-title')?.textContent==='Резервные копии';
function backupDateLabel(date){return date.split('-').reverse().join('.')}
async function showDailyBackups(){
 const view=++backupView;
 dailyBackups=[];dailyBackupAccount=null;
 openModal('Резервные копии', '<p class="small-note">Загружаем список…</p>');
 try{
  if(!await ensureAuth()){
   if(view===backupView&&backupsOpen())openModal('Резервные копии','<p>Подключите Google Drive, чтобы сохранять ночные копии.</p>'+button('Подключить Google','google'));
   return;
  }
  const client=drive,account=meta.accountId,files=await client.listDailyBackups();
  if(view!==backupView||!backupsOpen()||account!==meta.accountId||client!==drive)return;
  dailyBackups=files;dailyBackupAccount=account;
  openModal('Резервные копии',`<p class="small-note">Каждую ночь сохраняется последняя синхронизированная база на 03:00 по Киеву. На Google Drive остаются пять последних успешных дневных копий.</p>${files.length?files.map(f=>`<button class="list-row" data-action="daily-restore" data-id="${esc(f.id)}"><span>${esc(backupDateLabel(f.date))}<br><small>Создана в ${esc(new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Kyiv',hour:'2-digit',minute:'2-digit'}).format(new Date(f.created)))}</small></span><span>${ico('chevron')}</span></button>`).join(''):'<p class="small-note">Копий пока нет. Первая появится после ночного запуска, если база уже синхронизирована.</p>'}<p class="small-note">Восстановление заменит данные текущей базы, включая настройки. Токен Monobank не входит в копию.</p>`);
 }catch(e){if(view===backupView&&backupsOpen())openModal('Резервные копии',`<p class="error">${esc(e.message)}</p>${button('Повторить','daily-backups')}`)}
}
function showDailyBackupConfirm(id){
 if(restoringBackup)return;
 const ref=dailyBackups.find(f=>f.id===id),account=dailyBackupAccount;
 if(!ref||!account||account!==meta.accountId||meta.paused)throw Error('Откройте список копий заново.');
 const expected=state,version=mutationVersion,base=meta.base,view=backupView;
 openModal('Восстановить резервную копию',`<p class="reset-warning">Заменить текущие данные копией за ${esc(backupDateLabel(ref.date))}?</p><p class="small-note">Восстановление заменит текущую базу, включая настройки и данные всех месяцев. Текущая версия сохранится в истории, токен Monobank и сами резервные копии не изменятся.</p>${resetConfirmationControls('Сдвиньте для восстановления →','Подтверждение восстановления копии','daily-backups')}`);
 const track=modal.querySelector('.reset-swipe'),active=()=>backupView===view&&!overlay.hidden&&!expenseSheetClosing&&modal.contains(track);
 bindResetSwipe(()=>restoreDailyBackup(ref,account,expected,version,base,active));
}
async function restoreDailyBackup(ref,account,expected,version,base,active){
 if(restoringBackup||!active())return;
 resetDataAvailable();
 if(account!==meta.accountId||meta.paused||state!==expected||mutationVersion!==version||meta.base!==base)throw Error('Данные или подключение изменились. Откройте список копий заново.');
 const id=ref.id;
 restoringBackup=true;
 try{
  clearTimeout(syncTimer);
  // Settle local edits first. Never replace a dirty or conflicted ledger silently.
  if(!await syncNow()||meta.dirty||meta.pending||conflict||meta.accountId!==account||meta.paused)throw Error('Сначала полностью синхронизируйте текущую базу.');
  if(!active())return;
  if(state!==expected||mutationVersion!==version)throw Error('Данные изменились. Подтвердите восстановление заново.');
  if(syncing||refreshing)throw Error('Дождитесь завершения обновления.');
  syncing=true;
  const client=drive,before=mutationVersion;
  try{
   const files=await client.listDailyBackups(),selected=files.find(f=>f.id===id&&f.date===ref.date&&f.revision===ref.revision&&f.checksum===ref.checksum);
   if(!selected)throw Error('Копия больше недоступна. Обновите список.');
   const saved=await client.read(selected),graph=await client.list();
   if(!active())return;
   if(drive!==client||meta.accountId!==account||meta.paused||mutationVersion!==before||meta.dirty||meta.pending||graph.heads.length!==1||graph.heads[0].revision!==meta.base)throw Error('Данные или подключение изменились. Синхронизируйтесь и подтвердите восстановление заново.');
   // Validate the snapshot and persist the previous local record before staging a new descendant.
   const restored=validate(saved.state),pending=makeSnapshot(restored,[graph.heads[0].revision]);
   persist('daily-restore-before',state);
   const oldState=state,oldMeta={...meta};
   state=restored;meta.pending=pending;meta.dirty=true;
   try{rememberMeta()}catch(e){state=oldState;meta=oldMeta;throw e}
   mutationVersion++;
   const verified=await finishPending(graph);
   if(verified.heads.length!==1||verified.heads[0].revision!==meta.base){await setConflict(verified);showConflict();return}
   meta.lastSuccess=new Date().toISOString();rememberMeta();lastSyncLabel='Синхронизировано '+timeLabel(meta.lastSuccess);
   closeModal();notice('Копия за '+backupDateLabel(ref.date)+' восстановлена');
  }finally{syncing=false;render()}
 }finally{restoringBackup=false}
}
// Reset requires a completed, released horizontal gesture on this exact
// confirmation sheet. Merely opening or tapping it cannot mutate the ledger.
function resetDataAvailable(){
 if(syncing||refreshing||authBusy||authChecking||restoringBackup||monoBusy)throw Error('Дождитесь завершения обновления данных и повторите');
 if(conflict)throw Error('Сначала разрешите конфликт синхронизации');
}
function resetConfirmed(expected,version,base){
 resetDataAvailable();
 if(state!==expected||mutationVersion!==version||meta.base!==base)throw Error('Данные изменились. Откройте подтверждение заново');
 const next=resetFinancialData(state),nextMeta={...meta,dirty:true};
 // The persisted record changes atomically. If storage fails, the old live
 // state stays intact. Auth, bank credentials and backup files are untouched.
 persist('record',{'db':next,'drive-meta':nextMeta});
 state=next;meta=nextMeta;mutationVersion++;
 closingStatus();bankAccounts=[];bankMappingOpen=false;
 expandedCategories.clear();group=0;categoryPlanMode=false;sort='date';
 if(!meta.paused&&(meta.accountId||configReady()))scheduleSync();
 navigate('balance');notice('Данные сброшены');
}
function resetMonthConfirmed(expected,version,base,key){
 resetDataAvailable();
 if(state!==expected||mutationVersion!==version||meta.base!==base||monthOf(dayOf(state))!==key)throw Error('Данные или рабочий месяц изменились. Откройте подтверждение заново');
 const next=resetMonthAccounting(state),nextMeta={...meta,dirty:true};
 // Write one complete revision before replacing the live object. The user
 // can export a copy before confirmation; other months and connections stay.
 persist('record',{'db':next,'drive-meta':nextMeta});
 state=next;meta=nextMeta;mutationVersion++;
 closingStatus();
 if(!meta.paused&&(meta.accountId||configReady()))scheduleSync();
 navigate('balance');notice('Учёт за месяц сброшен');
}
function resetConfirmationControls(caption='Сдвиньте для сброса →',label='Подтверждение сброса данных',cancelAction='close'){return `${button('Скачать резервную копию','export','secondary reset-export')}<div class="reset-swipe" role="slider" tabindex="0" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="Сдвиньте вправо"><span class="reset-swipe-caption" aria-hidden="true">${esc(caption)}</span><span class="reset-swipe-handle" aria-hidden="true">${ico('chevron')}</span></div>${button('Отмена',cancelAction,'secondary reset-cancel')}`;}
function showResetData(){
 openModal('Сбросить все данные',`<p class="reset-warning">Точно хотите сбросить все данные?</p><p class="small-note">Все месяцы, расходы, поступления, категории, балансы и накопления будут очищены. Привязки карт сбросятся. Google-аккаунт, токен Monobank и резервные копии сохранятся.</p>${resetConfirmationControls()}`);
 const expected=state,version=mutationVersion,base=meta.base;
 bindResetSwipe(()=>resetConfirmed(expected,version,base));
}
function showResetMonth(){
 const date=dayOf(state),key=monthOf(date);
 const label=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(new Date(date+'T12:00:00'));
 const temporary=calculate(state,date).m.cats.filter(c=>c.temporary===true);
 const temporaryWarning=temporary.length?`<p class="small-note reset-temporary-list"><b>Будут удалены (${temporary.length}):</b> ${temporary.map(c=>esc([GROUPS[c.group],c.section,c.name].filter(Boolean).join(' / '))).join('; ')}.</p>`:'';
 openModal('Сбросить учёт за месяц',`<p class="reset-warning">Сбросить учёт: ${esc(label)}?</p><p class="small-note">Все поступления этого месяца станут неполученными. Фактические расходы обнулятся, отдельные записи детализированных расходов будут удалены. Временные категории этого месяца будут удалены. Постоянные категории, их планы, хранилища, подключения и история других месяцев сохранятся.</p>${temporaryWarning}${resetConfirmationControls()}`);
 const expected=state,version=mutationVersion,base=meta.base;
 bindResetSwipe(()=>resetMonthConfirmed(expected,version,base,key));
}
function bindResetSwipe(confirmReset){
 const track=modal.querySelector('.reset-swipe'),handle=track.querySelector('.reset-swipe-handle');
 let drag=null,progress=0,done=false;
 const travel=()=>Math.max(1,track.clientWidth-handle.offsetWidth-8);
 const update=p=>{progress=Math.max(0,Math.min(1,p));track.style.setProperty('--reset-slide',progress*travel()+'px');track.setAttribute('aria-valuenow',String(Math.round(progress*100)));track.setAttribute('aria-valuetext',progress>=.95?'Готово к подтверждению':'Сдвиньте вправо')};
 const finish=async()=>{if(done||overlay.hidden||expenseSheetClosing||!modal.contains(track)||progress<.95)return;done=true;try{await confirmReset()}catch(e){if(!overlay.hidden&&modal.contains(track)){notice(e.message||'Не удалось выполнить действие');done=false;update(0)}}};
 handle.addEventListener('pointerdown',e=>{
  if(done||drag||!e.isPrimary||e.button!==0)return;
  e.preventDefault();update(0);drag={id:e.pointerId,x:e.clientX,y:e.clientY};track.classList.add('dragging');
  try{handle.setPointerCapture(e.pointerId)}catch{}
 });
 handle.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  if(Math.abs(e.clientY-drag.y)>48&&Math.abs(e.clientY-drag.y)>Math.abs(e.clientX-drag.x)){drag=null;track.classList.remove('dragging');update(0);return}
  update((e.clientX-drag.x)/travel());
 });
 const stop=(e,cancel=false)=>{
  if(!drag||e.pointerId!==drag.id)return;
  if(!cancel)update((e.clientX-drag.x)/travel());
  drag=null;track.classList.remove('dragging');
  if(!cancel&&progress>=.95)finish();else update(0);
 };
 handle.addEventListener('pointerup',e=>stop(e));
 handle.addEventListener('pointercancel',e=>stop(e,true));
 handle.addEventListener('lostpointercapture',e=>stop(e,true));
 track.addEventListener('keydown',e=>{
  if(done)return;
  if(['ArrowRight','ArrowLeft','Home','End','Enter',' '].includes(e.key)){
   e.preventDefault();e.stopPropagation();
   if(e.key==='ArrowRight')update(progress+.25);else if(e.key==='ArrowLeft')update(progress-.25);
   else if(e.key==='Home')update(0);else if(e.key==='End')update(1);else finish();
  }
 });
}
function exportDb(){const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=`Finance-${localDay()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);notice('Резервная копия без токенов')}
let imported=null;function importDb(){openModal('Восстановить копию',`<p>Импорт заменит текущую локальную базу. При подключённой синхронизации он станет новым изменением; сперва сохраните текущую копию.</p>${button('Скачать текущую копию','export','secondary')}<label>Файл JSON<input type="file" id="import-file" accept="application/json,.json"></label>${button('Проверить и импортировать','import-confirm')}`)}
function fullscreen(){if(tg?.initData){try{tg.expand();if(tg.isVersionAtLeast?.('8.0'))tg.requestFullscreen();else notice('Эта версия Telegram поддерживает только развёрнутый режим')}catch{notice('Полный экран недоступен на этом устройстве')}}else if(document.documentElement.requestFullscreen){document.documentElement.requestFullscreen().catch(()=>notice('Полный экран недоступен'))}else notice('Откройте приложение из Telegram')}
async function handle(el){const action=el.dataset.action,id=el.dataset.id;switch(action){case'close':closeModal();break;case'nav':navigate(el.dataset.page);break;case'currency':second=!second;render();updateRates();break;case'balance-page':setBalancePage(Number(el.dataset.page));break;case'income-page':setIncomePage(Number(el.dataset.page));break;case'group':group=Number(el.dataset.group);render();break;case'daily-backups':await showDailyBackups();break;case'reset-data':showResetData();break;case'reset-month':showResetMonth();break;case'daily-restore':showDailyBackupConfirm(id);break;case'appearance-theme':showAppearanceThemes();break;case'appearance-theme-select':chooseAppearanceTheme(el.dataset.themeName);break;case'date-currency':showDate();break;case'date-save':saveWorkingDate();break;case'date-today':saveWorkingDate(true);break;case'global-currency':showGlobalCurrency(el.dataset.kind);break;case'global-currency-save':saveGlobalCurrency(el.dataset.kind);break;case'storage-settings':showStorages();break;case'storage-names-save':{const names=state.storages.map((x,i)=>required(get('store-'+i),'название хранилища'));change(()=>state.storages.forEach((x,i)=>x.name=names[i]));closeModal();break}case'buffer':showBuffer();break;case'buffer-key':editBufferKeypad(el.dataset.digit);break;case'buffer-save':saveBuffer();break;case'storage':showKeypad(id);break;case'keypad':editStorageKeypad(el.dataset.digit);break;case'keypad-clear':keypadValue='0';renderStorageKeypad();break;case'keypad-save':{const x=state.storages.find(x=>x.id===keypadId);if(!x||blockedManualStorage(x))break;const v=keypadTotal(keypadValue);change(()=>calculate(state).m.balances[keypadId]=v);closeModal();break}case'income-editor':showEditor();break;case'income-recipients':showIncomeRecipients();break;case'income-recipient-add':addIncomeRecipient();break;case'income-recipient-delete':deleteIncomeRecipient(Number(el.dataset.index));break;case'income-recipients-save':saveIncomeRecipients();break;case'income-add':showIncome();break;case'income-edit':showIncome(id);break;case'income':showIncome(id,true);break;case'income-toggle-save':change(()=>calculate(state).m.income.find(x=>x.id===id).received=check('received'));closeModal();break;case'income-amount-key':editIncomeKeypad(el.dataset.digit);break;case'income-amount-clear':if(modal.querySelector('#amount.income-amount')){incomePadValue='0';renderIncomeKeypad()}break;case'income-save':{if(!modal.querySelector('#amount.income-amount'))break;const date=get('date'),amount=keypadNonnegative(incomePadValue),source=required(get('source'),'источник'),tag=get('tag').trim().replace(/^#/,'');if(!date||monthOf(date)!==calculate(state).key)throw Error('Дата должна относиться к открытому месяцу');if(amount<=0)throw Error('Укажите сумму');const v={id:id||uid(),date,amount,source,tag,recurring:check('recurring')};if(change(()=>{const list=calculate(state).m.income,idx=list.findIndex(x=>x.id===id);if(id&&idx<0)throw Error('Поступление не найдено. Откройте редактор снова');if(idx>=0)list[idx]={...v,received:list[idx].received};else list.push({...v,received:false})}))showEditor();break}case'income-delete':if(confirm('Удалить эту операцию?')){change(()=>{const m=calculate(state).m;m.income=m.income.filter(x=>x.id!==id)});showEditor()}break;case'sort':openExpenseModal('Сортировка',`${[['date','По дате'],['source','По источнику'],['tag','По хэштегу'],['amount','По сумме']].map(([v,n])=>button(n+(sort===v?' ✓':''),'sort-set','list-row',`data-sort="${v}"`)).join('')}`);break;case'sort-set':sort=el.dataset.sort;closeModal();render();break;case'tag-detail':showGroupRows(el.dataset.name,'tag');break;case'source-detail':showGroupRows(el.dataset.name,'source');break;case'difference':showDifference();break;case'split-add':addSplit();break;case'split-save':{const entries=[...modal.querySelectorAll('.split-row')].map(x=>({categoryId:x.querySelector('select').value,amount:nonnegative(x.querySelector('input').value)})).filter(x=>x.amount>0);if(change(()=>distribute(state,entries,baseDiff)))closeModal();break}case'undo-allocation':if(confirm('Отменить последнее распределение?')){change(()=>undoAllocation(state));closeModal()}break;case'temporary-add':showTemporaryCategory(id,el);break;case'temporary-amount-key':editTemporaryPad(el.dataset.digit);break;case'temporary-save':saveTemporaryCategory();break;case'category-close-budget':applyCategoryClose(id,el);break;case'category-full-edit':applyCategoryEdit(id,el);break;case'category-plan-toggle':categoryPlanMode=!categoryPlanMode;render();break;case'category':if(categoryPlanMode)showCategoryPlans(id);else showCategoryExpense(id);break;case'category-expense-save':saveCategoryExpense(id);break;case'category-edit-select':if(categoryEditPad&&categoryEditPad.fields.some(f=>f[0]===el.dataset.field)){categoryEditPad.active=el.dataset.field;renderCategoryEditPad();textFocus()?.blur()}break;case'category-edit-key':editCategoryPad(el.dataset.digit);break;case'category-edit-clear':if(categoryEditPad){if(categoryEditPad.active==='target')categoryEditPad.overallEdited=true;categoryEditPad.values[categoryEditPad.active]='0';renderCategoryEditPad();textFocus()?.blur()}break;case'plan-key-select':if(planKeypad&&['monthly','overall'].includes(el.dataset.field)){planKeypad.active=el.dataset.field;renderPlanKeypad()}break;case'plan-keypad':editPlanKeypad(el.dataset.digit);break;case'plan-keypad-clear':if(planKeypad){if(planKeypad.active==='overall')planKeypad.overallEdited=true;planKeypad.values[planKeypad.active]='0';renderPlanKeypad()}break;case'category-plans-save':saveCategoryPlans(id);break;case'category-save':saveCategory(id);break;case'category-full-detail-delete':deleteFullCategoryDetail(id,el.dataset.entry);break;case'details-open':showDetailedExpenses(id);break;case'detail-manual':showDetailedManual(id);break;case'detail-manual-save':{const {x,pad}=categoryEditTarget(id,'expense'),spent=keypadNonnegative(pad.values.spent);if(change(()=>setCategorySpent(x,spent)))showDetailedExpenses(id);break}case'detail-add':showCategoryDetail(id,'',el.dataset.return||'full');break;case'detail-edit':showCategoryDetail(id,el.dataset.entry,'details');break;case'detail-back':{const {pad}=categoryEditTarget(id,'detail');if(pad.returnTo==='details')showDetailedExpenses(id);else showCategory(id);break}case'detail-save':saveCategoryDetail(id);break;case'detail-delete':{const {x,pad}=categoryEditTarget(id,'detail');if(pad.entry&&confirm('Удалить этот расход?')&&change(()=>{delete x.swipeClose;x.details=x.details.filter(d=>d.id!==pad.entry||d.allocationId)}))showDetailedExpenses(id);break}case'category-editor':showCategoryEditorMenu();break;case'category-editor-group':{const g=Number(el.dataset.group);if(Number.isInteger(g)&&g>=0&&g<GROUPS.length){if(overlay.hidden||editorGroup!==g){editorTab='edit';editorFolder=null}editorGroup=g;showCategoryEditor()}break}case'category-editor-tab':editorTab=el.dataset.tab==='move'?'move':'edit';editorFolder=null;showCategoryEditor();break;case'category-editor-folder-open':editorFolder=id;showCategoryEditor();break;case'category-editor-folder-back':editorFolder=null;showCategoryEditor();break;case'category-name':showCategoryName(id);break;case'category-type-mode':{const kind=el.dataset.kind;if(!['ordinary','dynamic'].includes(kind))break;modal.querySelector('#cat-kind').value=kind;modal.querySelector('#cat-expense-options').hidden=kind==='dynamic';for(const b of modal.querySelectorAll('[data-action="category-type-mode"]')){const on=b.dataset.kind===kind;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))}break}case'category-expense-mode':{const mode=el.dataset.mode;modal.querySelector('#cat-expense-mode').value=mode;for(const b of modal.querySelectorAll('[data-action="category-expense-mode"]')){const on=b.dataset.mode===mode;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))}break}case'category-name-save':{const name=required(get('cat-name'),'название'),section=get('cat-section'),kind=get('cat-kind'),mode=get('cat-expense-mode');if(change(()=>{const {m,key}=calculate(state);let x=m.cats.find(x=>x.id===id);if(id&&!x)throw Error('Категория не найдена');if(!x){x={id:uid(),name,section:'',group:editorGroup,spent:0,budget:0,target:null,details:[]};m.cats.push(x)}assignCategoryFolder(m,x,section);x.name=name;setCategoryKind(x,kind,mode,key)}))showCategoryEditor();break}case'category-delete':{const x=calculate(state).m.cats.find(x=>x.id===id);if(!x)throw Error('Категория не найдена');if(spentFor(x)||budgetFor(x,calculate(state).key)||targetFor(x,calculate(state).key))throw Error('Категория содержит план или расходы. Сначала обнулите их.');if(confirm('Удалить пустую категорию?')){change(()=>{const m=calculate(state).m;m.cats=m.cats.filter(x=>x.id!==id)});showCategoryEditor()}break}case'category-folder-edit':showCategoryFolder(id||'');break;case'category-folder-save':{const name=required(get('folder-name'),'название');if(change(()=>updateCategoryFolder(calculate(state).m,editorGroup,id||'',name)))showCategoryEditor();break}case'category-folder-delete':if(confirm('Удалить папку? Категории и их расходы останутся, но будут без папки.')){if(change(()=>removeCategoryFolder(calculate(state).m,editorGroup,id)))showCategoryEditor()}break;case'saving-add':showSaving();break;case'saving-edit':showSaving(id,el.dataset.entry);break;case'saving-amount-key':editSavingKeypad(el.dataset.digit);break;case'saving-save':saveSaving();break;case'saving-delete':removeSaving(id,el.dataset.entry,el);break;case'saving-link-menu':showSavingsLinks();break;case'saving-link-select':await chooseSavingLink(id,el.dataset.entry);break;case'saving-jar-select':chooseSavingJar(el.dataset.jar);break;case'saving-jar-confirm':confirmSavingJar(true);break;case'saving-jar-back':{const draft=savingLinkDraft;savingLinkTarget(draft);savingJarMenu(draft,draft.accounts,draft.cached,draft.error);break}case'saving-unlink':removeSavingJarLink();break;case'saving-filter':showSavingsFilter();break;case'saving-filter-apply':applySavingsFilter();break;case'saving-filter-reset':applySavingsFilter(true);break;case'google':showGoogle();break;case'google-connect':{el.disabled=true;try{await connectDrive()}catch(e){lastSyncLabel=e.message;showGoogle();notice(e.message)}break}
 case'open-web-app':{
  const url='https://f-recount.okharchenkowork.workers.dev/';
  // Open only the canonical public URL, never Telegram launch data or credentials.
  if(tg?.initData&&typeof tg.openLink==='function')tg.openLink(url,{try_instant_view:false});
  else window.open(url,'_blank','noopener,noreferrer');
  break
 }
 case'google-open':{if(!authUrl)throw Error('Начните подключение заново.');tg?.openLink?.(authUrl,{try_instant_view:false});break}
 case'google-check':{await checkDrive();showGoogle();break}
 case'google-confirm':{if(!authPending)throw Error('Начните подключение заново.');if(meta.accountId&&meta.accountId!==authPending.id)throw Error('Это другой Google-аккаунт. Локальная база не изменена.');const a=await authServer.confirm(authPending.id,meta.accountId);if(await acceptAuth(a)){await syncNow();if(conflict)showConflict();else{closeModal();notice('Google подключён')}}break}
 case'google-cancel':{if(tg?.initData)await authServer.cancel();authPending=null;authUrl='';showGoogle();break}
 case'google-disconnect':{if(confirm(tg?.initData?'Отключить Google от этого аккаунта Telegram на всех устройствах? База сохранится.':'Отключить Google в этом браузере? База сохранится.')){await authServer.disconnect();drive?.close();drive=null;driveExpires=0;bankConnected=false;bankAccounts=[];mono.clear();conflict=null;authPending=null;authUrl='';clearTimeout(syncTimer);meta.paused=true;rememberMeta();lastSyncLabel='Google отключён';closeModal();render()}break}
 case'sync':closeModal();if(await syncNow())notice('Синхронизировано');else if(conflict)showConflict();else showGoogle();break;
 case'mono':await openMono();break;
 case'mono-back':bankMappingOpen=false;showMono();break;
 case'mono-connect':{if(monoBusy)break;const input=modal.querySelector('#mono-token');const token=required(input?.value||'','токен').trim();if(!await ensureAuth())throw Error('Подключите Google');monoBusy=true;el.disabled=true;try{const r=await mono.balance(token);await drive.writeBankToken(token);bankConnected=true;bankMappingOpen=false;bankAccounts=r.accounts;input.value='';showMono();notice('Токен сохранён на Google Drive')}finally{monoBusy=false;if(input)input.value=''}break}
 case'mono-list':{if(monoBusy)break;monoBusy=true;try{if(!await ensureAuth())throw Error('Подключите Google');const token=await drive.readBankToken();bankConnected=!!token;if(!token)throw Error('Подключите персональный токен');const r=await mono.balance(token);bankAccounts=r.accounts;bankMappingOpen=true;showMono();notice(r.cached?'Последние доступные остатки':'Список счетов загружен')}finally{monoBusy=false}break}
 case'mono-map':{
  const groups=selectedBankIds(),chosen=groups.flat();validateBankMapping(groups,bankAccounts,state.storages);
  const duplicates=duplicateBankSources(groups);
  const savingDuplicates=[...new Set(chosen)].filter(id=>savingJarUses(state,id).some(x=>x.type==='saving'));
  if(duplicates.length&&!confirm('Некоторые источники уже подключены к нескольким местам хранения: '+duplicates.map(id=>bankAccounts.find(a=>a.id===id)?.name||'Ранее привязанный источник').join(', ')+'. Суммы будут учтены повторно в общем балансе («Факт»). Продолжить?'))break;
  if(savingDuplicates.length&&!confirm('Некоторые банки уже связаны с накоплениями: '+savingDuplicates.map(id=>bankAccounts.find(a=>a.id===id)?.name||'Ранее привязанная банка').join(', ')+'. Суммы могут учитываться повторно. Продолжить?'))break;
  if(chosen.some(id=>bankAccounts.some(a=>a.id===id&&a.creditLimit>0))&&!confirm('Сверьте показанные собственные средства с приложением mono. Для кредитных карт вычитается кредитный лимит. Подтвердить?'))break;
  if(change(()=>state.storages.forEach((x,i)=>setBankMapping(x,groups[i],bankAccounts)))){closeModal();notice('Привязки сохранены. Потяните баланс вниз для обновления.')}break
 }
 case'mono-disconnect':if(confirm('Удалить токен из Google Drive и снять привязки хранилищ и накоплений? Остатки сохранятся.')){if(!await ensureAuth())throw Error('Подключите Google');await drive.deleteBankToken();mono.clear();bankConnected=false;bankMappingOpen=false;bankAccounts=[];change(()=>{state.storages.forEach(x=>setBankMapping(x,[],[]));clearSavingJarLinks(state.savings)});closeModal();notice('Monobank отключён. Для отзыва токена откройте кабинет Monobank.')}break;case'refresh':closeModal();await refreshAll();break;case'conflict':showConflict();break;case'conflict-remote':if(conflict&&confirm('Сохранить последнюю облачную версию? Локальная останется резервной копией.'))await resolveConflict(false);break;
 case'conflict-local':if(conflict&&confirm('Сохранить текущую локальную версию как новую облачную? Прежние копии останутся.'))await resolveConflict(true);break;case'export':exportDb();break;case'import':importDb();break;case'import-confirm':{const file=modal.querySelector('#import-file')?.files[0];if(!file)throw Error('Выберите файл');imported=validate(JSON.parse(await file.text()));if(confirm('Заменить локальную базу выбранной копией?')){persist('import-backup',state);state=imported;saveLocal();closeModal();render();notice('Копия восстановлена')}break}case'fullscreen':fullscreen();break;default:break;}}
app.addEventListener('change',e=>{
 const input=e.target;
 if(input.matches('[data-setting="show-cents"]'))change(()=>setCentsMode(state.settings,input.value));
});
modal.addEventListener('change',e=>{
 const input=e.target;
 if(!input.matches('[data-bank-source]'))return;
 const group=input.closest('[data-bank-group]');let count=group.querySelectorAll('input:checked').length;
 if(count>MAX_BANK_SOURCES){input.checked=false;count--;notice('Не больше пяти источников на одно место хранения')}
 group.closest('.bank-group').querySelector('.bank-count').textContent=count+'/'+MAX_BANK_SOURCES;
});
document.addEventListener('click',async e=>{const el=e.target.closest('[data-action]');if(!el)return;try{await handle(el)}catch(err){notice(err.message||'Не удалось выполнить действие')}finally{el.disabled=false}});
overlay.addEventListener('click',e=>{if(e.target===overlay)closeModal()});document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){closeModal();return}
 if(overlay.hidden||expenseSheetClosing||e.ctrlKey||e.metaKey||e.altKey)return;
 if(modal.querySelector('.buffer-keypad-footer')){
  if(e.target.matches?.('input,textarea,[contenteditable]')&&!e.target.matches('#buffer.buffer-amount'))return;
  const digit=e.key==='Backspace'?'⌫':e.key;
  if(digit==='.'||digit===','){e.preventDefault();return}
  if(/^[0-9+]$/.test(digit)||digit==='⌫'){e.preventDefault();editBufferKeypad(digit)}
  return;
 }
 if(modal.querySelector('[data-action="temporary-amount-key"]')&&!modal.querySelector('.detail-text-mode')){
  if(e.target.matches?.('input,select,textarea,[contenteditable]')&&!e.target.matches('#temporary-amount.income-amount'))return;
  const digit=e.key==='Backspace'?'⌫':e.key;
  if(digit==='.'||digit===','){e.preventDefault();return}
  if(/^[0-9+]$/.test(digit)||digit==='⌫'){e.preventDefault();editTemporaryPad(digit)}
  return;
 }
 if(modal.querySelector('[data-action="saving-amount-key"]')&&!modal.querySelector('.detail-text-mode')){
  if(e.target.matches?.('input,select,textarea,[contenteditable]')&&!e.target.matches('#saving-amount.income-amount'))return;
  const digit=e.key==='Backspace'?'⌫':e.key;
  if(digit==='.'||digit===','){e.preventDefault();return}
  if(/^[0-9+]$/.test(digit)||digit==='⌫'){e.preventDefault();editSavingKeypad(digit)}
  return;
 }
 if(modal.querySelector('[data-action="income-amount-key"]')&&!modal.querySelector('.detail-text-mode')){
  if(e.target.matches?.('input,select,textarea,[contenteditable]')&&!e.target.matches('#amount.income-amount'))return;
  const digit=e.key==='Backspace'?'⌫':e.key;
  if(digit==='.'||digit===','){e.preventDefault();return}
  if(/^[0-9+]$/.test(digit)||digit==='⌫'){e.preventDefault();editIncomeKeypad(digit)}
  return;
 }
 if(e.target.matches?.('input,textarea,[contenteditable]'))return;
 const plan=modal.querySelector('[data-action="plan-keypad"]'),edit=modal.querySelector('.category-edit-keypad'),storage=modal.querySelector('#keypad-value');
 if(!plan&&!edit&&!storage)return;
 const digit=e.key==='Backspace'?'⌫':e.key;
 if(digit==='.'||digit===','){e.preventDefault();return}
 if(/^[0-9+]$/.test(digit)||digit==='⌫'){e.preventDefault();if(edit)editCategoryPad(digit);else if(plan)editPlanKeypad(digit);else editStorageKeypad(digit)}
});
// The native backing change crosses the Telegram bridge. Select the edge
// from the finger direction before scrolling reaches it, not after a bounce.
let edgeBacking=null,edgeSide='top',lastEdgeScroll=0,touch=null;
function setEdgeBacking(edge){
 edgeSide=edge==='top'?'top':'bottom';
 const color=APPEARANCE_THEMES[appearanceTheme][edgeSide];
 if(color===edgeBacking)return;
 edgeBacking=color;root.style.setProperty('--edge-backing',color);
 try{if(tg?.initData)tg.setBackgroundColor?.(color)}catch{}
}
function applyAppearanceTheme(theme){
 appearanceTheme=validTheme(theme)?theme:'purple';
 const palette=APPEARANCE_THEMES[appearanceTheme];
 root.dataset.theme=appearanceTheme;
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',palette.browser);
 // Refresh all native strips, even when the page is short or a modal is open.
 edgeBacking=null;setEdgeBacking(edgeSide);
 if(tg?.initData){
  try{tg.setHeaderColor?.(palette.top)}catch{}
  try{tg.setBottomBarColor?.(palette.bottom)}catch{}
 }
}
function scrollExtent(){return Math.max(0,root.scrollHeight-innerHeight)}
function scrollPosition(){return Math.min(scrollExtent(),Math.max(0,window.scrollY))}
function updateEdgeBacking(){
 if(modalPage||!overlay.hidden)return;
 const position=scrollPosition(),delta=position-lastEdgeScroll;
 lastEdgeScroll=position;
 // Do not let delayed scroll events undo the direction chosen by the finger.
 if(touch?.edge){setEdgeBacking(touch.edge==='top'&&position<=innerHeight?'top':'bottom');return}
 if(scrollExtent()<=1&&edgeBacking!==null)return;
 if(delta>0){setEdgeBacking('bottom');return}
 if(delta<0){setEdgeBacking(position<=innerHeight?'top':'bottom');return}
 if(edgeBacking===null)setEdgeBacking(position<=1?'top':'bottom');
}
window.addEventListener('scroll',updateEdgeBacking,{passive:true});
window.addEventListener('resize',updateEdgeBacking,{passive:true});
window.addEventListener('wheel',e=>{
 if(Math.abs(e.deltaY)>Math.abs(e.deltaX))finishBalanceScroll();
 if(overlay.hidden&&Math.abs(e.deltaY)>Math.abs(e.deltaX))setEdgeBacking(e.deltaY>0?'bottom':'top');
},{passive:true});
// Refresh is an independent gesture: it must begin at the resting top
// of the Balance page. A swipe started below it may naturally bounce.
function measurePull(gesture,p){
 const dy=p.clientY-gesture.y,dx=p.clientX-gesture.x;
 if(!gesture.refreshEligible||dy<=0||Math.abs(dy)<=Math.abs(dx)*1.3||screen!=='balance'||scrollPosition()>1)return 0;
 return dy;
}
app.addEventListener('touchstart',e=>{
 if(!overlay.hidden||e.touches.length!==1){touch=null;setRefreshPull(0);return}
 if(refreshPull!==0)setRefreshPull(0);
 const p=e.touches[0];
 touch={x:p.clientX,y:p.clientY,lastY:p.clientY,refreshEligible:screen==='balance'&&Math.abs(window.scrollY)<=1,edge:null,swipe:e.target.closest('[data-swipe]')?.dataset.swipe,vertical:false};
 if(scrollExtent()>1)setEdgeBacking('bottom');
},{passive:true});
app.addEventListener('touchmove',e=>{
 if(!touch||e.touches.length!==1)return;
 const p=e.touches[0],dx=p.clientX-touch.x,dy=p.clientY-touch.y,step=p.clientY-touch.lastY;
 if(Math.abs(dy)>=4&&Math.abs(dy)>Math.abs(dx)*1.3){
  finishBalanceScroll();
  if(Math.abs(step)>=1){touch.edge=step>0?'top':'bottom';setEdgeBacking(touch.edge==='top'&&scrollPosition()<=innerHeight?'top':'bottom')}
  if(dy<0||scrollPosition()>1)touch.refreshEligible=false;
  if(Math.abs(dy)>=12){
   touch.vertical=true;
   const pull=measurePull(touch,p);
   // Leave ordinary scrolling and both native springs uncancelled.
   if(pull>0&&!refreshing&&!refreshSettleTimer){
    if(e.cancelable)e.preventDefault();
    setRefreshPull(pull*.48,true);
   }else if(refreshPull!==0)setRefreshPull(0);
  }
 }
 touch.lastY=p.clientY;
},{passive:false});
app.addEventListener('touchend',e=>{
 if(!touch){setRefreshPull(0);return}
 const gesture=touch;touch=null;
 const p=e.changedTouches[0],dx=p.clientX-gesture.x,dy=p.clientY-gesture.y;
 if(measurePull(gesture,p)>90&&!refreshing&&!refreshSettleTimer){
  if(e.cancelable)e.preventDefault();
  queuePullRefresh();
 }else{
  setRefreshPull(0);
  if(!gesture.vertical&&Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.3){
   if(gesture.swipe==='income'){if(e.cancelable)e.preventDefault();setIncomePage(dx<0?1:0)}
   else if(gesture.swipe==='balance'){if(e.cancelable)e.preventDefault();setBalancePage(dx<0?1:0)}
  }
 }
},{passive:false});
app.addEventListener('touchcancel',()=>{touch=null;setRefreshPull(0)},{passive:true});
function telegramSafe(){if(!tg)return;const safe=tg.safeAreaInset||{},content=tg.contentSafeAreaInset||{};document.documentElement.style.setProperty('--tg-top',`${(safe.top||0)+(content.top||0)}px`);document.documentElement.style.setProperty('--tg-bottom',`${(safe.bottom||0)+(content.bottom||0)}px`)}
if(tg?.initData){tg.ready();tg.expand();try{tg.disableVerticalSwipes?.();tg.BackButton?.onClick(closeModal);telegramSafe();tg.onEvent('safeAreaChanged',telegramSafe);tg.onEvent('contentSafeAreaChanged',telegramSafe);tg.onEvent('viewportChanged',scheduleModalViewport);if(tg.isVersionAtLeast?.('8.0'))tg.requestFullscreen()}catch{/* The full-screen request is platform-dependent. */}}
applyAppearanceTheme(appearanceTheme);render();updateEdgeBacking();updateRates();checkDrive();window.addEventListener('online',()=>checkDrive());document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDrive();else if(meta.dirty&&configReady()&&!syncing&&!conflict)syncNow().catch(()=>{})});tg?.onEvent?.('activated',()=>checkDrive());tg?.onEvent?.('deactivated',()=>{if(meta.dirty&&configReady()&&!syncing&&!conflict)syncNow().catch(()=>{})});
