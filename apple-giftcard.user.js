// ==UserScript==
// @name         Apple Gift Card Studio
// @namespace    local.giftcard.studio
// @version      0.1.1
// @description  Email 礼品卡浮动表单与逐页填写；自动提交订单并触发付款
// @match        https://www.apple.com/*
// @match        https://secure.store.apple.com/shop/*
// @include      /^https:\/\/secure[0-9]*\.store\.apple\.com\/shop\//
// @grant        GM_getTab
// @grant        GM_saveTab
// @grant        GM_xmlhttpRequest
// @connect      www.meiguodizhi.com
// @connect      api.zippopotam.us
// @run-at       document-idle
// @noframes
// ==/UserScript==

(async()=>{
'use strict';
const STATE_NAMES={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'};
const validEmail=value=>typeof value==='string'&&value.length<=254&&!/[\r\n\s]/.test(value)&&/^[^@<>]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value)&&value.split('@')[0].length<=64&&!value.includes('..');
const normalizeUSPhone=value=>String(value??'').replace(/[\s()+.-]/g,'').replace(/^1(?=\d{10}$)/,'');
const validUSPhone=value=>/^[2-9]\d{2}[2-9]\d{6}$/.test(normalizeUSPhone(value));
const safeText=value=>typeof value==='string'&&!/[\u0000-\u0008\u000b-\u001f\u007f<>]/.test(value);
const text=value=>typeof value==='string'?value.trim():'';
function taxInfo(state){
 const note='这是一般销售税提示，不能据此断定本笔礼品卡交易税额；以 Apple 最终结账金额为准。';
 const policies={
  DE:{level:'info',message:'DE：无州及地方销售税。仍应使用真实账单地址。',source:'https://revenue.delaware.gov/business-tax-forms/doing-business-in-delaware/step-4-gross-receipts-taxes/'},
  OR:{level:'info',message:'OR：无一般销售税；部分交易仍有专项税。',source:'https://www.oregon.gov/dor/programs/businesses/Pages/sales-tax.aspx'},
  AK:{level:'warning',message:'AK：无州销售税，但地方政府可能征收销售税，不能视为全州完全免税。',source:'https://www.commerce.alaska.gov/web/dcra/OfficeoftheStateAssessor/AlaskaSalesTaxInformation.aspx'},
  NH:{level:'warning',message:'NH：普通商品无一般销售税，但餐饮、酒店及租车等仍有相关税费。',source:'https://www.revenue.nh.gov/faq/meals-rooms.htm'},
  MT:{level:'warning',message:'MT：普通销售通常无一般州销售税，但部分旅游地区可征收专项 resort tax。',source:'https://revenue.mt.gov/taxes/miscellaneous/local-resort-tax'}
 };
 if(!state)return null;
 return {...(policies[state]||{level:'warning',message:`${state} 不属于通常所称的五个无一般州销售税州，可能产生州及地方销售税。`}),note};
}
function validatePayment(input,now=new Date()){
 const fields={};if(input===undefined||input?.mode==='manual')return{payment:null,errors:[],fields};
 if(input?.mode!=='auto')return{payment:null,errors:['请选择有效的银行卡填写方式。'],fields:{'auto-payment':'请选择有效的银行卡填写方式。'}};
 const number=typeof input.number==='string'?input.number.replace(/[ -]/g,''):'';
 const cvv=text(input.cvv),expiry=text(input.expiry);let sum=0,double=false;
 for(let i=number.length-1;i>=0;i--){let n=Number(number[i]);if(double){n*=2;if(n>9)n-=9;}sum+=n;double=!double;}
 if(!/^\d{13,19}$/.test(number)||sum%10!==0||/^0+$/.test(number))fields['card-number']='银行卡号需为 13–19 位，并通过校验位检查。';
 const match=expiry.match(/^(0[1-9]|1[0-2])(\d{2})$/)||expiry.match(/^(0[1-9]|1[0-2])\s*\/\s*(\d{2}|\d{4})$/),month=Number(match?.[1]),year=match?Number(match[2])+(match[2].length===2?2000:0):0;
 if(!match||year<now.getFullYear()||(year===now.getFullYear()&&month<now.getMonth()+1)||year>now.getFullYear()+30)fields['card-expiry']='有效期请输入 4 位 MMYY（如 1230），月份须有效且银行卡未过期。';
 if(!/^\d{3,4}$/.test(cvv))fields['card-cvv']='CVV 应为 3 或 4 位数字。';
 else if(/^3[47]/.test(number)&&cvv.length!==4)fields['card-cvv']='American Express 的安全码需为 4 位。';
 else if(/^[456]/.test(number)&&cvv.length!==3)fields['card-cvv']='此类银行卡的安全码需为 3 位。';
 const errors=Object.values(fields);return{fields,errors,payment:errors.length?null:{number,expiry:`${String(month).padStart(2,'0')}/${String(year).slice(-2)}`,cvv}};
}
function validateInput(input,now=new Date()){
 const fields={};const checkText=(id,value,label,min,max,pattern)=>{const v=text(value);if(!safeText(value)||v.length<min||v.length>max||(pattern&&!pattern.test(v)))fields[id]=`${label}需为 ${min}–${max} 个有效字符${pattern?'，请检查格式':''}。`;return v;};
 const raw=String(input?.amount??'').trim(),amount=Number(raw);
 if(!/^\d+(\.\d{1,2})?$/.test(raw)||!Number.isFinite(amount)||amount<10||amount>2000)fields['custom-amount']='金额必须为 10–2000 美元，最多两位小数。';
 const namePattern=/^[\p{L}\p{M}][\p{L}\p{M} .'’\-]*$/u;
 const recipient={name:checkText('recipient-name',input?.recipient?.name,'收卡人姓名',1,50,namePattern),email:text(input?.recipient?.email)};
 const sender={name:checkText('sender-name',input?.sender?.name,'发送人姓名',1,50,namePattern),email:text(input?.sender?.email)};
 if(!validEmail(recipient.email))fields['recipient-email']='请填写有效的收卡人邮箱。';if(!validEmail(sender.email))fields['sender-email']='请填写有效的发送人邮箱。';
 const message=checkText('message',input?.message,'校验附言',1,200);
 const b=input?.billing??{},billing={firstName:checkText('billing-first',b.firstName,'持卡人 First Name',1,50,namePattern),lastName:checkText('billing-last',b.lastName,'持卡人 Last Name',1,50,namePattern),street:checkText('billing-street',b.street,'街道门牌',3,100,/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,'’/#&()\-]*$/u),city:checkText('billing-city',b.city,'城市',1,100,/^[\p{L}][\p{L}\p{M} .'’\-]*$/u),state:text(b.state),zip:text(b.zip),email:text(b.email),phone:normalizeUSPhone(b.phone)};
 if(!Object.hasOwn(STATE_NAMES,billing.state))fields['billing-state']='请选择有效的美国州。';
 if(!/^\d{5}(-\d{4})?$/.test(billing.zip))fields['billing-zip']='ZIP Code 格式为 5 位或 ZIP+4。';
 const zip3=Number(billing.zip.slice(0,3));if(billing.state==='DE'&&(zip3<197||zip3>199))fields['billing-zip']='DE 的 ZIP Code 前三位应为 197–199。';if(billing.state==='OR'&&(zip3<970||zip3>979))fields['billing-zip']='OR 的 ZIP Code 前三位应为 970–979。';
 if(!validEmail(billing.email))fields['billing-email']='请填写有效的订单联系邮箱。';if(!validUSPhone(b.phone))fields['billing-phone']='请输入有效的美国电话：可带 +1，区号和本地号码首位为 2–9。';
 if(input?.confirmed!==true)fields.confirmed='请确认金额、收卡邮箱及真实账单资料。';
 const p=validatePayment(input?.payment,now);Object.assign(fields,p.fields);
 return{fields,errors:Object.values(fields),order:{delivery:'email',amount,recipient,sender,message,billing},payment:p.payment};
}

function runDomAction(action, data = {}) {
  if (location.protocol !== 'https:' || !/(^|\.)apple\.com$/.test(location.hostname)) return { error: '页面不在 Apple 官方 HTTPS 域名，已停止。' };
  const visible = node => !!node && !node.hidden && getComputedStyle(node).visibility !== 'hidden' && getComputedStyle(node).display !== 'none' && node.getClientRects().length > 0;
  const enabled = node => !node.disabled && node.getAttribute('aria-disabled') !== 'true';
  const normalize = value => String(value || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const compact = value => normalize(value).replace(/[\s\u200B-\u200D\uFEFF]+/g, '');
  const name = node => normalize(node.getAttribute('aria-label') || [...(node.labels || [])].map(label => label.textContent).join(' ') || node.innerText || node.textContent);
  const matches = (value, pattern) => new RegExp(pattern, 'i').test(value);
  const all = selector => [...document.querySelectorAll(selector)].filter(visible);
  const field = descriptor => {
    for (const selector of descriptor.selectors || []) { const node = all(selector)[0]; if (node) return node; }
    return all('input:not([type=hidden]),textarea,select').find(node => descriptor.label && matches(name(node), descriptor.label));
  };
  const button = pattern => all('button,a,[role=button],input[type=submit]').filter(node => matches(name(node) || node.value, pattern) && enabled(node)).at(-1);
  const write = (node, value) => {
    const prototype = node.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : node.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(node, value);
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const click = (node, navigation = false) => {
    if (!node || !enabled(node)) return { pending: true };
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
    if (navigation) setTimeout(() => node.click(), 50);
    else node.click();
    return { clicked: true };
  };
  const officialLink = url => { try { const parsed = new URL(url, location.href); return parsed.protocol === 'https:' && /(^|\.)apple\.com$/.test(parsed.hostname); } catch { return false; } };
  const receipt = () => {
    const text = document.body.innerText || document.body.textContent;
    const orderNumber = text.match(/(?:order\s*(?:number|#)|your order\s*:?)\s*[:#]?\s*(W\d{8,15})\b/i)?.[1];
    const confirmed = /thank you for your order|your order (?:has been|is) (?:placed|confirmed)|we(?:’|')ve received your order|order confirmation/i.test(text);
    const links = [...document.querySelectorAll('a[href]')].map(node => ({ label: name(node), url: node.href })).filter(link => officialLink(link.url) && /invoice|receipt|order (?:details|status)|view (?:your )?order/i.test(link.label)).slice(0, 10);
    const alerts = all('[role=alert],.form-message-error').map(node => node.textContent).join(' ');
    const paymentError = /declined|not authorized/i.test(alerts) ? '发卡行拒绝了付款。' : /unable|could not|invalid|failed|try again/i.test(alerts) ? 'Apple 页面显示付款或资料校验失败，请在官方页面查看具体原因。' : null;
    return { orderNumber: confirmed && orderNumber ? orderNumber : null, links, invoiceStatus: links.some(link => /invoice|receipt/i.test(link.label)) ? 'link_available' : 'not_available', paymentError };
  };
  if (action === 'choose') {
    let node;
    if (data.design) { const designs = all('input[name="dimensionGiftCardTheme"]').filter(enabled); node = designs.find(node => node.checked) || designs[Math.floor(Math.random() * designs.length)]; }
    else node = field(data);
    if (!node || !enabled(node)) return { pending: true };
    if (node.checked && !data.openDialog) return { selected: true };
    const result = click(node);
    return { ...result, selected: !!node.checked };
  }
  if (action === 'fill' || action === 'blur') {
    const node = field(data);
    if (!node || !enabled(node)) return { pending: true };
    if (action === 'blur') { node.focus(); node.blur(); return { blurred: true }; }
    let value = data.value;
    if (data.expiry) {
      const [month, year] = value.split('/');
      value = node.type === 'month' ? `20${year}-${month}` : node.maxLength === 4 || /^MM\s*YY$/i.test(node.placeholder) ? month + year : /YYYY/i.test(node.placeholder) ? `${month}/20${year}` : `${month}/${year}`;
    }
    node.focus(); write(node, value);
    return { filled: true };
  }
  if(action==='verifyFields'){
    const checks={};
    for(const descriptor of data.fields||[]){
      const node=field(descriptor);
      const actual=node?.value||'';
      checks[descriptor.key]=!!node&&(descriptor.digits?actual.replace(/\D/g,'')===String(descriptor.value).replace(/\D/g,''):actual===descriptor.value);
    }
    return{checks,matched:Object.values(checks).every(Boolean)};
  }
  if (action === 'click') {
    const node = (data.selectors ? field(data) : null) || button(data.label);
    return click(node, !!data.navigation);
  }
  if (action === 'saveMessage') {
    const dialog = all('[role=dialog],dialog')[0];
    if (!dialog) return { saved: true };
    const save = [...dialog.querySelectorAll('button')].find(node => visible(node) && enabled(node) && /^(save|done|add message)$/i.test(name(node)));
    return click(save);
  }
  if (action === 'verifyGift') {
    const add = button('^add to bag$');
    if (!add) return { pending: true };
    const form = add.form || add.closest('form');
    const formData = form ? new FormData(form) : null;
    const values = key => formData ? formData.getAll(key).map(String) : [...document.querySelectorAll('[name]')].filter(node => node.name === key && !node.disabled).map(node => node.value);
    const same = (key, value) => values(key).some(saved => normalize(saved).toLowerCase() === normalize(value).toLowerCase());
    const selected = document.querySelector('input[name="giftcard-amount"]:checked');
    const amount = formData ? values('amount')[0] : selected?.value === 'custom' ? document.querySelector('[data-autom="choose-amount-custom-text"]')?.value : selected?.value;
    const checks = {
      emailDelivery: !!document.querySelector('input[name="dimensionGiftCardType"][value="electronic"]:checked'),
      amount: Math.round(Number(String(amount || '').replace(/[$,\s]/g, '')) * 100) === Math.round(data.amount * 100),
      recipient: same('toName', data.recipient.name) && same('toEmail', data.recipient.email),
      sender: same('fromName', data.sender.name) && same('fromEmail', data.sender.email),
      message: values('giftMsg').some(value => compact(value) === compact(data.message))
    };
    return { checks, matched: Object.values(checks).every(Boolean) };
  }
  if (action === 'bag') {
    const text = normalize(document.body.innerText || document.body.textContent);
    if (!/^\/shop\/bag\/?$/.test(location.pathname)) return { kind: 'not_bag' };
    if (/(?:your\s+)?(?:shopping\s+)?bag is empty|there are no items in your bag/i.test(text)) return { kind: 'empty' };
    if (!button('^(check\\s?out|proceed to checkout)$')) return { pending: true };
    const total = text.match(/your bag total is\s*\$\s*([\d,]+\.\d{2})/i)?.[1] || text.match(/subtotal\s*\$\s*([\d,]+\.\d{2})/i)?.[1];
    const quantities = all('select[data-autom="item-quantity-dropdown"],select[aria-label*="Quantity for Apple Gift Card"]');
    const checks = { recipient: text.toLowerCase().includes(data.recipient.email.toLowerCase()), message: compact(text).includes(compact(data.message)), amount: !!total && Math.round(Number(total.replace(/,/g, '')) * 100) === Math.round(data.amount * 100), quantity: quantities.length <= 1 && quantities.every(node => node.value === '1') };
    return { kind: Object.values(checks).every(Boolean) ? 'ready' : 'mismatch', checks };
  }
  if (action === 'location') {
    const combined = field({ selectors: ['select[name="zipLookupCityState"]', 'select[data-autom="form-field-zipLookupCityState"]'] });
    if (!combined) return { separate: true };
    if (!enabled(combined)) return { pending: true };
    const normalized = value => normalize(value).toUpperCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
    const option = [...combined.options].find(option => {
      const text = ` ${normalized(option.text)} ${normalized(option.value)} `;
      return !option.disabled && option.value && text.includes(` ${normalized(data.city)} `) && [data.state, data.stateName].filter(Boolean).some(state => text.includes(` ${normalized(state)} `));
    });
    if (!option) return { pending: true };
    write(combined, option.value);
    return { selected: true };
  }
  if (action === 'select') {
    const node = field(data);
    if (!node || !enabled(node)) return { pending: true };
    const option = [...node.options].find(option => option.value === data.value || normalize(option.text).toLowerCase() === normalize(data.value).toLowerCase());
    if (!option) return { pending: true };
    write(node, option.value);
    return { selected: true };
  }
  if (action === 'checkout') return { review: !!button('^(place (your )?order|submit order)$'), ...receipt() };
  if (action === 'receipt') return receipt();
  if (action === 'pay') return click(button('^(place (your )?order|submit order)$'), true);
  return { error: '不支持的网页操作。' };
}

async function typeInto(node,text,{pause=()=>new Promise(resolve=>setTimeout(resolve,80))}={}){
  const prototype=node.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  const setter=Object.getOwnPropertyDescriptor(prototype,'value').set;
  node.focus();
  setter.call(node,'');
  node.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward'}));
  for(const character of String(text)){
    node.focus();
    let inserted=false;
    try{inserted=document.execCommand('insertText',false,character);}catch{}
    if(!inserted||node.value.slice(-1)!==character){
      setter.call(node,node.value+character);
      node.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:character}));
    }
    node.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:character}));
    node.dispatchEvent(new KeyboardEvent('keyup',{bubbles:true,key:character}));
    await pause();
  }
  node.dispatchEvent(new Event('change',{bubbles:true}));
  return node.value;
}

const normalize=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/\bST\.?\b/g,'SAINT').replace(/\bFT\.?\b/g,'FORT').replace(/[^A-Z0-9]/g,'');
function postalClient(fetcher=fetch){
 const cache=new Map();
 return async function verifyPostal({zip,state,city}){
  const code=String(zip??'').slice(0,5);if(!/^\d{5}$/.test(code))return{valid:false,fields:{'billing-zip':'ZIP 必须为 5 位或 ZIP+4。'}};
  let data=cache.get(code);
  if(!data){let response;try{response=await fetcher(`https://api.zippopotam.us/us/${code}`,{signal:AbortSignal.timeout(10000),redirect:'error'});}catch{return{valid:false,unavailable:true,fields:{'billing-zip':'邮编服务暂不可用，无法确认城市和州；请稍后重试。'}};}
   if(response.status===404)return{valid:false,fields:{'billing-zip':'没有查到该美国 ZIP Code。'}};
   if(!response.ok)return{valid:false,unavailable:true,fields:{'billing-zip':'邮编服务返回异常，请稍后重试。'}};
   try{data=await response.json();}catch{return{valid:false,unavailable:true,fields:{'billing-zip':'邮编服务响应无效。'}};}
   if(!Array.isArray(data.places)||!data.places.length)return{valid:false,fields:{'billing-zip':'邮编服务未提供有效城市记录。'}};
   if(cache.size>500)cache.clear();cache.set(code,data);
  }
  const fields={},places=data.places.filter(p=>p['state abbreviation']===state);
  if(!places.length)fields['billing-state']='所选州与 ZIP Code 的记录不一致。';
  else if(!places.some(p=>normalize(p['place name'])===normalize(city)))fields['billing-city']=`城市与 ZIP Code 不一致，记录城市为 ${places.map(p=>p['place name']).join(' / ')}。`;
  return{valid:!Object.keys(fields).length,fields,source:'https://api.zippopotam.us',places:places.map(p=>({city:p['place name'],state:p['state abbreviation']}))};
 };
}
function addressClient({fetcher=fetch,verifyPostal=postalClient(fetcher),maxRetries=3}={}){
 return async function generate(state){
  if(!['DE','OR'].includes(state))throw new Error('地址生成仅支持 DE 或 OR。');
  let reason='地址来源未返回可用资料。';
  for(let attempt=0;attempt<=maxRetries;attempt++){
   let response,data;try{response=await fetcher('https://www.meiguodizhi.com/api/v1/dz',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:STATE_NAMES[state],path:`/usa-address/${STATE_NAMES[state].toLowerCase()}`,method:'refresh'}),signal:AbortSignal.timeout(10000),redirect:'error'});data=await response.json();}catch{reason='地址来源暂不可用。';continue;}
   if(!response.ok||data.status!=='ok'||!data.address){reason='地址来源没有返回有效资料。';continue;}
   // Never return the site's generated identities, emails, cards or CVV.
   const a=data.address,address={street:String(a.Address??'').trim().replace(/\s+/g,' '),city:String(a.City??'').trim(),state:String(a.State??'').trim().toUpperCase(),zip:String(a.Zip_Code??'').trim(),phone:String(a.Telephone??'').trim()};
   if(address.state!==state||!address.street||address.street.length>100||!validUSPhone(address.phone)){reason='来源地址缺少有效街道、州或电话号码。';continue;}
   let postal;try{postal=await verifyPostal(address);}catch{reason='地址校验服务暂不可用。';continue;}
   if(!postal.valid){reason=Object.values(postal.fields||{}).join(' ')||'城市、州与 ZIP 校验未通过。';continue;}
   return{address,source:'https://www.meiguodizhi.com/',postalVerified:true,generated:true,attempts:attempt+1,retries:attempt,note:'来源生成资料仅供测试或格式参考；不能证明街道可投递或与持卡人账单匹配。'};
  }
  throw new Error(`地址生成或校验失败，已重试 ${maxRetries} 次（共 ${maxRetries+1} 次尝试），未填入不一致的地址：${reason}`);
 };
}

class GiftSteps {
  async prepareGift() {
    const order=this.state.order;
    await this.operation('choose',{selectors:['input[name="dimensionGiftCardType"][value="electronic"]']});
    await this.operation('choose',{design:true});
    await this.operation('choose',{selectors:['input[name="giftcard-amount"][value="custom"]']});
    await this.fill(['[data-autom="choose-amount-custom-text"]'],'自定义金额',order.amount.toFixed(2));
    await this.blur(['[data-autom="choose-amount-custom-text"]']);
    for(const [key,label,value]of [['toName','Recipient Name',order.recipient.name],['toEmail','Recipient Email Address',order.recipient.email],['fromName','Sender Name',order.sender.name],['fromEmail','Sender Email Address',order.sender.email]]){
      await this.fill([`[name="${key}"]`],label,value);await this.blur([`[name="${key}"]`]);
    }
    await this.operation('choose',{selectors:['input[name="giftcard-message"][value="add"]'],openDialog:true});
    await this.fill(['textarea[name="giftMsg"]'],'Your Message',order.message);await this.blur(['textarea[name="giftMsg"]']);
    await this.operation('saveMessage');
    const verification=await this.operation('verifyGift',order,{mutates:false});
    if(!verification.matched)throw new Error('Apple 待提交表单尚未同步金额、收发人或附言，没有加入购物袋。');
  }
  async fillBilling() {
    const billing=this.state.order.billing;
    await this.operation('choose',{selectors:['input[data-autom="checkout-billingOptions-CREDIT"]','input[id="checkout.billing.billingoptions.credit"]'],label:'Credit or Debit Card'});
    for(const [token,label,value]of [['given-name','First Name',billing.firstName],['family-name','Last Name',billing.lastName],['address-line1','Street Address',billing.street],['postal-code','Zip Code',billing.zip]]){
      await this.fill([`input[autocomplete="${token}"]`],label,value);await this.blur([`input[autocomplete="${token}"]`]);
    }
    this.action='选择账单 City, State';
    const location=await this.operation('location',{city:billing.city,state:billing.state,stateName:STATE_NAMES[billing.state]});
    if(location.separate){await this.fill(['input[autocomplete="address-level2"]','input[name="city"]'],'City',billing.city);await this.operation('select',{selectors:['select[autocomplete="address-level1"]','select[name="state"]'],value:billing.state});}
    await this.fill(['input[data-autom="form-field-emailAddress"]','input[autocomplete="email"]'],'Email Address',billing.email);
    await this.blur(['input[autocomplete="email"]']);
    await this.fill(['input[data-autom="form-field-fullDaytimePhone"]','input[autocomplete="tel"]'],'Phone Number',billing.phone);
    await this.blur(['input[autocomplete="tel"]']);
    if(!this.payment)return false;
    const fields=[['cc-number','card-number-input','Credit/Debit Card Number',this.payment.number],['cc-exp','expiration-input','Expiration',this.payment.expiry],['cc-csc','security-code-input','CVV',this.payment.cvv]];
    for(const [token,autom,label,value]of fields){
      const selectors=[`input[data-autom="${autom}"]`,`input[autocomplete="${token}"]`];
      await this.fill(selectors,label,value,{expiry:token==='cc-exp',paymentField:true});
      await this.operation('blur',{selectors,paymentField:true});
      void this.diagnostics?.record('payment_field_fill',{field:label,result:'completed'});
    }
    this.payment=null;clearTimeout(this.secretTimer);return true;
  }

}
// Bundled after shared validators and Apple page adapters by build-userscript.mjs.
if(!/^https:\/\/www\.apple\.com\//.test(location.href)&&!/^https:\/\/secure\d*\.store\.apple\.com\/shop\//.test(location.href))return;
const tabData=await new Promise(resolve=>GM_getTab(resolve));
const KEY='giftcardStudioV1',TTL=30*60*1000;
let task=tabData[KEY],busy=false,cancelled=false;
if(task&&(!task.expires||task.expires<Date.now())){delete tabData[KEY];GM_saveTab(tabData);task=null;}
const host=document.createElement('div');host.id='giftcard-studio-userscript';document.documentElement.append(host);
const root=host.attachShadow({mode:'closed'});
root.innerHTML=`<style>
:host{all:initial;position:fixed;right:18px;top:60px;z-index:2147483647;font:13px/1.5 system-ui;color:#20202c}*{box-sizing:border-box}section{width:365px;max-width:95vw;border:1px solid #ddd;border-radius:14px;background:#fff;box-shadow:0 8px 40px #0003;overflow:hidden}header{padding:12px 16px;background:#49348b;color:white;display:flex;justify-content:space-between;cursor:move}main{padding:14px;max-height:77vh;overflow:auto}label{display:block;margin:8px 0}input,textarea,select{display:block;width:100%;padding:8px;border:1px solid #bcbcc8;border-radius:6px;font:inherit;background:white;color:#20202c}textarea{height:62px}button{border:0;border-radius:7px;background:#49348b;color:white;padding:9px 12px;cursor:pointer;margin:4px 3px 4px 0;font:inherit}button:disabled{opacity:.5;cursor:wait}header button{padding:0 5px;margin:0}p{margin:8px 0;overflow-wrap:anywhere}small{color:#626274}.pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}[hidden]{display:none!important}#status{white-space:pre-wrap;padding:10px;background:#f3f0fa;border-radius:7px}#summary{background:#fff4bf;padding:8px;border-radius:6px;white-space:pre-wrap}input[type=checkbox]{display:inline;width:auto}#address-summary{padding:7px;background:#f6f7fb;border-radius:6px;white-space:pre-wrap}#tax{font-size:12px}h3{margin:12px 0 4px}
</style><style>#confirm-overlay{position:fixed;inset:0;background:#0006;z-index:2147483648;display:flex;align-items:center;justify-content:center;padding:16px}#confirm-card{width:430px;max-width:94vw;max-height:85vh;overflow:auto;background:#fff;border-radius:14px;padding:18px;box-shadow:0 12px 48px #0005}#confirm-details{font-size:12px;background:#f6f7fb;border-radius:8px;padding:10px;white-space:pre-wrap;word-break:break-word;margin:8px 0}#confirm-card h3{margin-top:0}</style><section><header><b>Gift Card Studio</b><button id="collapse" type="button">收起</button></header><main>
<p id="status" role="status">填写金额、邮箱和银行卡后一键提交。</p><p id="summary" hidden></p>
<form id="form" autocomplete="off"><fieldset id="order-fields" style="border:0;padding:0;margin:0">
<h3>礼品卡</h3><label>金额 USD<input id="amount" inputmode="decimal" value="10.00" required></label><small>支持 $10–$2,000，最多两位小数；25/50/100 也按自定义金额填写。</small>
<label>邮箱（收卡、发送、联系共用）<input id="email" type="email" required></label>
<label><input id="custom" type="checkbox"> 自定义详细信息</label>
<div id="custom-fields" hidden><label>收卡人姓名<input id="recipient-name" maxlength="50"></label><label>收卡人邮箱<input id="recipient-email" type="email"></label><label>发送人姓名<input id="sender-name" maxlength="50"></label><label>发送人邮箱<input id="sender-email" type="email"></label><label>联系邮箱<input id="billing-email" type="email"></label><label>附言 / 校验码<textarea id="message" maxlength="200"></textarea></label><button type="button" id="reference">重新生成校验码</button></div>
<h3>持卡人</h3><div class="pair"><label>First Name<input id="billing-first" required></label><label>Last Name<input id="billing-last" required></label></div>
<h3>银行卡</h3><label>Card Number<input id="card-number" inputmode="numeric" autocomplete="off" required></label><label>有效期 MMYY<input id="card-expiry" inputmode="numeric" maxlength="4" autocomplete="off" required></label><label>CVV<input id="card-cvv" inputmode="numeric" maxlength="4" autocomplete="off" required></label>
<h3>账单地址</h3><small id="address-status">正在自动获取 DE/OR 免税州地址…</small><p id="address-summary">等待自动填入</p><button type="button" id="retry-address" hidden>重新获取地址</button><p id="tax"></p>
<div id="billing-fields" hidden><label>Street<input id="billing-street"></label><label>State<select id="billing-state"></select></label><label>ZIP<input id="billing-zip"></label><label>City<input id="billing-city"></label><label>美国电话<input id="billing-phone" type="tel"></label></div>
<p><small>卡号只在当前标签页内存中暂存，填入 Apple 后立即清除；订单资料 30 分钟过期。</small></p>
<button id="start" type="submit">一键提交</button></fieldset></form>
<div id="confirm-overlay" hidden><div id="confirm-card"><h3>确认提交内容</h3><div id="confirm-details"></div><p><small>确认后将真实提交订单并扣款，提交后无法撤回。</small></p><button id="confirm-submit" type="button">确认提交</button><button id="cancel-submit" type="button">取消</button></div></div>
<button id="resume" type="button" hidden>核对后继续</button><button id="pause" type="button" hidden>暂停</button><button id="clear" type="button">清除并结束</button>
<small>执行后等待 1.0–1.5 秒；最终条款和付款需你在 Apple 确认。</small>
</main></section>`;
const $=id=>root.getElementById(id),value=id=>$(id).value.trim();
const status=message=>{$('status').textContent=message;};
const persist=()=>{if(task){tabData[KEY]=structuredClone(task);}else delete tabData[KEY];GM_saveTab(tabData);};
const clearCard=()=>{for(const id of ['card-number','card-expiry','card-cvv'])$(id).value='';};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const pause=()=>sleep(1000+Math.floor(Math.random()*501));
const assertActive=()=>{if(cancelled||!task||task.expires<Date.now())throw Error('任务已暂停或过期。');};
const gmFetch=(url,options={})=>new Promise((resolve,reject)=>{
  const u=new URL(url);if(!['www.meiguodizhi.com','api.zippopotam.us'].includes(u.hostname)||u.protocol!=='https:')return reject(Error('不允许的请求地址。'));
  GM_xmlhttpRequest({method:options.method||'GET',url,headers:options.headers||{},data:options.body,timeout:10000,onload:r=>{if(r.finalUrl&&new URL(r.finalUrl).origin!==u.origin)return reject(Error('地址服务发生跨域跳转。'));resolve({ok:r.status>=200&&r.status<300,status:r.status,json:async()=>JSON.parse(r.responseText)});},onerror:()=>reject(Error('地址服务连接失败。')),ontimeout:()=>reject(Error('地址服务超时。'))});
});
const verifyPostal=postalClient(gmFetch),generate=addressClient({fetcher:gmFetch,verifyPostal,maxRetries:0});
for(const [code,name]of Object.entries(STATE_NAMES)){const option=document.createElement('option');option.value=code;option.textContent=code+' · '+name;$('billing-state').append(option);}
$('billing-state').value='DE';
const tax=()=>{const info=taxInfo(value('billing-state'));$('tax').textContent=info?info.message+' '+info.note:'';};
$('billing-state').onchange=tax;tax();
const reference=()=>{$('message').value=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');};reference();
$('reference').onclick=reference;
const FIRST=['Alex','Jordan','Taylor','Morgan','Casey','Riley','Jamie','Avery'],LAST=['Lee','Smith','Brown','Davis','Miller','Wilson','Clark','Hall'];
const randomName=()=>FIRST[Math.floor(Math.random()*FIRST.length)]+' '+LAST[Math.floor(Math.random()*LAST.length)];
const randomNames=()=>({recipient:randomName(),sender:randomName()});
const addressSummary=()=>{$('address-summary').textContent=[value('billing-street'),[value('billing-city'),value('billing-state'),value('billing-zip')].filter(Boolean).join(', '),value('billing-phone')].filter(Boolean).join(' · ');};
const toggleCustom=()=>{$('custom-fields').hidden=!$('custom').checked;};
$('custom').onchange=toggleCustom;toggleCustom();
$('collapse').onclick=()=>{const main=$('form').closest('main');main.hidden=!main.hidden;$('collapse').textContent=main.hidden?'展开':'收起';};
const header=root.querySelector('header');header.onpointerdown=e=>{if(e.target.closest('button'))return;const rect=host.getBoundingClientRect(),dx=e.clientX-rect.left,dy=e.clientY-rect.top;header.setPointerCapture(e.pointerId);header.onpointermove=move=>{host.style.left=Math.max(0,Math.min(innerWidth-100,move.clientX-dx))+'px';host.style.top=Math.max(0,Math.min(innerHeight-50,move.clientY-dy))+'px';host.style.right='auto';};header.onpointerup=()=>{header.onpointermove=null;};};
const collect=()=>{
  const custom=$('custom').checked,shared=value('email');
  const names=custom?{recipient:value('recipient-name'),sender:value('sender-name')}:randomNames();
  const emails=custom?{recipient:value('recipient-email'),sender:value('sender-email'),billing:value('billing-email')}:{recipient:shared,sender:shared,billing:shared};
  return{custom,amount:value('amount'),recipient:{name:names.recipient,email:emails.recipient},sender:{name:names.sender,email:emails.sender},message:value('message'),billing:{firstName:value('billing-first'),lastName:value('billing-last'),street:value('billing-street'),state:value('billing-state'),zip:value('billing-zip'),city:value('billing-city'),email:emails.billing,phone:value('billing-phone')},confirmed:true,payment:{mode:'auto',number:value('card-number'),expiry:value('card-expiry'),cvv:value('card-cvv')}};
};
const showTask=()=>{
  $('order-fields').disabled=!!task;$('pause').hidden=!task;$('resume').hidden=!task||!task.paused;$('summary').hidden=!task;
  if(task)$('summary').textContent=`$${task.order.amount.toFixed(2)} → ${task.order.recipient.email}\n校验附言：${task.order.message}`;
};
const steps=new GiftSteps();steps.pause=pause;
steps.operation=async(type,data={},options={})=>{
  const deadline=Date.now()+(options.timeout||25000);
  do{assertActive();const result=runDomAction(type,data);if(result?.error)throw Error(result.error);if(!result?.pending){if(options.mutates!==false)await pause();return result;}await sleep(250);}while(Date.now()<deadline);
  throw Error(`未找到或尚不能操作：${data.label||type}。请查看 Apple 页面后继续。`);
};
const visibleNode=selectors=>{for(const selector of selectors||[]){const node=[...document.querySelectorAll(selector)].find(node=>node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden'&&getComputedStyle(node).display!=='none');if(node)return node;}return null;};
const enabledNode=node=>node&&!node.disabled&&node.getAttribute('aria-disabled')!=='true';
const formatExpiry=(v,node)=>{const [month,year]=String(v).split('/');return node.type==='month'?`20${year}-${month}`:Number(node.maxLength)===4||/^MM\s*YY$/i.test(node.placeholder||'')?month+year:/YYYY/i.test(node.placeholder||'')?`${month}/20${year}`:`${month}/${year}`;};
steps.fill=async(selectors,label,v,extra={})=>{
  const deadline=Date.now()+25000;
  do{assertActive();const node=visibleNode(selectors);if(enabledNode(node)){const text=extra.expiry?formatExpiry(v,node):String(v);await typeInto(node,text,{pause:()=>sleep(70+Math.floor(Math.random()*50))});await pause();return{filled:true};}await sleep(250);}while(Date.now()<deadline);
  throw Error(`未找到或尚不能操作：${label||'字段'}。请查看 Apple 页面后继续。`);
};
steps.blur=selectors=>steps.operation('blur',{selectors});
const inspectBag=()=>steps.operation('bag',task.order,{mutates:false});
const requireBag=bag=>{if(bag.kind!=='ready')throw Error(bag.kind==='empty'?'购物袋为空。请清除任务并重新开始。':'购物袋与本次订单不一致，已暂停，避免重复购买。');};
const checkpoint=step=>{task.step=step;task.paused=false;persist();showTask();};
const navigate=url=>{assertActive();location.assign(url);};
async function clickNavigation(label,next,selectors){
  task.pendingClick={label,from:location.pathname,at:Date.now()};checkpoint(next);
  await steps.operation('click',{label,selectors,navigation:true,critical:true});
  await sleep(2500);
  if(task?.pendingClick&&location.pathname===task.pendingClick.from)throw Error('跳转结果尚未确认，已暂停；不会自动重复点击。');
}
async function drive(){
  if(busy||!task||task.paused)return;busy=true;cancelled=false;steps.state={order:task.order};
  try{
    assertActive();const path=location.pathname;
    if(/\/404\/?$/.test(path))throw Error('Apple 返回 404；没有付款。请核对会话后再继续。');
    if(task.pendingClick){if(task.pendingClick.from===path)throw Error('上次点击结果未知。请在 Apple 确认跳转，不会重复提交。');delete task.pendingClick;persist();}
    if(task.step==='check-bag'){
      if(!/^\/shop\/bag\/?$/.test(path)){navigate('https://www.apple.com/shop/bag');return;}
      status('正在检查购物袋…');const bag=await inspectBag();
      if(bag.kind==='empty'){checkpoint('gift');navigate(task.order.url);return;}
      requireBag(bag);checkpoint('bag');
    }
    if(task.step==='gift'){
      if(!/^\/shop\/buy-giftcard\/giftcard/.test(path)){navigate(task.order.url);return;}
      status('正在选择 Email、金额并填写收发信息…');await steps.prepareGift();
      await clickNavigation('^add to bag$','bag');return;
    }
    if(task.step==='bag'){
      if(!/^\/shop\/bag\/?$/.test(path))throw Error('尚未到达购物袋，请核对 Apple 页面。');
      status('正在核对金额、收卡邮箱、附言和数量…');requireBag(await inspectBag());
      await clickNavigation('^(check\\s?out|proceed to checkout)$','guest');return;
    }
    if(task.step==='guest'){
      if(/^\/shop\/checkout/.test(path))checkpoint('billing');
      else if(/^\/shop\/signIn/i.test(path)){status('正在继续访客结账…');await clickNavigation('^continue as guest$','billing');return;}
      else throw Error('未进入访客结账页，请核对 Apple 页面。');
    }
    if(task.step==='billing'){
      if(!/^\/shop\/checkout/.test(path))throw Error('尚未到达支付页，已暂停。');
      if(!task.payment)throw Error('银行卡资料已清除，请点“清除并结束”后重新一键提交。');
      status('正在填写账单、联系信息和银行卡…');steps.payment=task.payment;const filled=await steps.fillBilling();
      delete task.payment;persist();
      if(!filled)throw Error('银行卡未能填入 Apple，已暂停；不会重复提交。');
      checkpoint('review');await steps.operation('click',{label:'^(continue|review (your )?order|continue to review)$',selectors:['button[data-autom="continue-button-review"]']});
      await sleep(1500);
    }
    if(task.step==='review'){
      let state=await steps.operation('checkout',{}, {mutates:false});
      if(!state.review&&!task.continued){
        task.continued=true;persist();
        await steps.operation('click',{label:'^(continue|review (your )?order|continue to review)$',selectors:['button[data-autom="continue-button-review"]']});
        await sleep(1500);
      }
      if(!state.review){let ready=false;for(let i=0;i<40;i++){assertActive();await sleep(500);if(runDomAction('checkout').review){ready=true;break;}}if(!ready)throw Error('Apple 尚未显示 Place Your Order；请核对付款资料及错误提示。');}
      status('已到订单核对页，正在勾选条款并提交订单…');
      if(!task.paymentAttempted){
        await ensureTerms();
        task.paymentAttempted=true;persist();
        await steps.operation('click',{label:'^(place (your )?order|submit order)$',critical:true});
        status('已点击 Place Your Order，等待 Apple 订单确认…');
      }
      checkpoint('observe');
    }
    if(task.step==='observe')await observe();
  }catch(error){if(task){task.paused=true;persist();showTask();}status(error.message);}finally{busy=false;}
}
async function ensureTerms(){
  const boxes=[...document.querySelectorAll('input[type=checkbox]')].filter(node=>node.getClientRects().length&&/termsAndConditions/i.test(node.id));
  if(!boxes.length)throw Error('Apple 页面未找到 Terms & Conditions 勾选框，已暂停；不会提交付款。');
  for(const box of boxes){if(!box.checked){box.scrollIntoView({block:'center'});box.click();await pause();}}
  if(!boxes.every(box=>box.checked))throw Error('Terms & Conditions 勾选未生效，已暂停；不会提交付款。');
}
async function observe(){
  status('请在 Apple 确认条款和最终付款。正在等待官方订单确认；不会自动点击付款。');
  for(let i=0;i<120;i++){
    assertActive();const receipt=runDomAction('receipt');
    if(receipt.orderNumber){const email=task.order.recipient.email,reference=task.order.message;task=null;persist();showTask();clearCard();$('summary').hidden=false;$('summary').textContent=`收卡邮箱：${email}\n校验附言：${reference}`;status('Apple 已确认订单：'+receipt.orderNumber+'。礼品卡送达请查看收卡邮箱。');return;}
    if(receipt.paymentError)throw Error(receipt.paymentError);
    await sleep(2500);
  }
  throw Error('尚未读取到官方订单确认。请核对 Apple 页面与邮箱；不会自动重试付款。');
}
let pendingSubmit=null,validating=false;
const confirmationText=(input,payment)=>{
  const digits=String(payment.number).replace(/\D/g,''),expiry=String(payment.expiry).replace(/\D/g,'');
  return[
    `金额：$${Number(input.amount).toFixed(2)} USD`,
    input.custom?'模式：自定义详细信息':'模式：默认（姓名随机生成，收卡/发送/联系邮箱共用）',
    `收卡人：${input.recipient.name} <${input.recipient.email}>`,
    `发送人：${input.sender.name} <${input.sender.email}>`,
    `联系邮箱：${input.billing.email}`,
    `附言 / 校验码：${input.message}`,
    `持卡人：${input.billing.firstName} ${input.billing.lastName}`,
    `账单地址：${input.billing.street}, ${input.billing.city}, ${input.billing.state} ${input.billing.zip}`,
    `电话：${input.billing.phone}`,
    `银行卡：**** ${digits.slice(-4)}`,
    `有效期：${expiry.slice(0,2)}/${expiry.slice(2)}`,
    'CVV：***'
  ].join('\n');
};
const hideConfirmation=()=>{pendingSubmit=null;$('confirm-overlay').hidden=true;};
const showConfirmation=(input,checked,pay)=>{
  pendingSubmit={input,checked,pay};
  $('confirm-details').textContent=confirmationText(input,pay.payment);
  $('confirm-overlay').hidden=false;
  $('confirm-submit').focus();
};
$('form').onsubmit=async event=>{
  event.preventDefault();if(busy||task||pendingSubmit||validating)return;validating=true;$('start').disabled=true;
  try{
    const input=collect();const checked=validateInput(input);if(checked.errors.length)throw Error(checked.errors.join('\n'));
    const pay=validatePayment(input.payment);if(pay.errors.length)throw Error(pay.errors.join('\n'));
    status('正在校验城市、州与 ZIP…');const postal=await verifyPostal(checked.order.billing);if(!postal.valid)throw Error(Object.values(postal.fields).join('\n'));
    status('请核对确认内容，确认后才会提交。');showConfirmation(input,checked,pay);
  }catch(error){status(error.message);}finally{validating=false;$('start').disabled=false;}
};
$('cancel-submit').onclick=()=>{
  if(busy)return;hideConfirmation();$('start').disabled=false;status('已取消提交，可继续修改资料。');$('start').focus();
};
$('confirm-submit').onclick=async()=>{
  if(busy||task||!pendingSubmit)return;
  const {input,checked,pay}=pendingSubmit;hideConfirmation();$('start').disabled=true;
  try{
    const order=checked.order;order.url='https://www.apple.com/shop/buy-giftcard/giftcard';
    task={id:crypto.randomUUID(),expires:Date.now()+TTL,custom:input.custom,order,payment:pay.payment,step:'check-bag',paused:false};persist();clearCard();showTask();
    if(!/^https:\/\/www\.apple\.com\//.test(location.href)){location.assign('https://www.apple.com/shop/buy-giftcard/giftcard');return;}
    await drive();
  }catch(error){status(error.message);}finally{validating=false;$('start').disabled=false;}
};
$('confirm-overlay').addEventListener('keydown',event=>{if(event.key==='Escape')$('cancel-submit').click();});
let addressing=false;
async function autoAddress(force=false){
  if(addressing||task||busy)return;
  if(!force&&['billing-street','billing-city','billing-zip'].some(id=>value(id)))return;
  addressing=true;$('retry-address').hidden=true;
  try{
    const states=['DE','OR'];
    for(let attempt=1;attempt<=20;attempt++){
      const state=states[(attempt-1)%states.length];
      $('address-status').textContent=`正在自动获取 ${state} 免税州地址（第 ${attempt}/20 次）…`;
      try{
        const {address}=await generate(state);
        if(task)return;
        for(const [key,id]of Object.entries({street:'billing-street',city:'billing-city',state:'billing-state',zip:'billing-zip',phone:'billing-phone'}))$(id).value=address[key];
        tax();addressSummary();$('address-status').textContent=`已自动填入 ${state} 地址参考，城市、州、ZIP 已校验；姓名和邮箱未修改。`;
        return;
      }catch(error){
        if(attempt===20){$('address-status').textContent=`自动获取连续失败 20 次：${error.message}`;$('retry-address').hidden=false;return;}
        $('address-status').textContent=`第 ${attempt} 次获取失败，等待后重试…`;
        await sleep(2000+Math.floor(Math.random()*1500));
      }
    }
  }finally{addressing=false;}
}
$('retry-address').onclick=()=>{if(!addressing)void autoAddress(true);};
$('resume').onclick=async()=>{if(busy||!task)return;cancelled=false;if(task.pendingClick&&task.pendingClick.from===location.pathname){status('上次点击结果未知，请在 Apple 页面手动完成跳转后继续。');return;}task.paused=false;persist();showTask();await drive();};
$('pause').onclick=()=>{cancelled=true;if(task){task.paused=true;persist();showTask();}clearCard();status('已暂停。已发出的网页操作无法撤回，请核对 Apple 页面。');};
$('clear').onclick=()=>{cancelled=true;task=null;persist();clearCard();$('form').reset();$('billing-state').value='DE';reference();toggleCustom();addressSummary();showTask();status('本标签页任务资料已清除。Apple 购物袋或已提交订单不会被删除。');void autoAddress(true);};
window.addEventListener('pagehide',clearCard);
if(task){const o=task.order;$('custom').checked=!!task.custom;toggleCustom();$('amount').value=o.amount;$('email').value=o.recipient.email;if(task.custom){for(const [id,v]of Object.entries({'recipient-name':o.recipient.name,'recipient-email':o.recipient.email,'sender-name':o.sender.name,'sender-email':o.sender.email,'billing-email':o.billing.email,'message':o.message}))$(id).value=v;}for(const [id,v]of Object.entries({'billing-first':o.billing.firstName,'billing-last':o.billing.lastName,'billing-street':o.billing.street,'billing-state':o.billing.state,'billing-zip':o.billing.zip,'billing-city':o.billing.city,'billing-phone':o.billing.phone}))$(id).value=v;tax();addressSummary();$('address-status').textContent='已恢复本次任务的账单地址。';}
showTask();if(task){if(task.paused)status('任务已暂停，核对 Apple 页面后继续。');else await drive();}else await autoAddress();

})();
