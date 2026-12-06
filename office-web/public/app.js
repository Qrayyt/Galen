'use strict';
const $=id=>document.getElementById(id);
const storage='galen-office-chats-v1';
let chats=[];try{const saved=JSON.parse(localStorage.getItem(storage)||'[]');if(Array.isArray(saved))chats=saved.filter(c=>c&&typeof c.id==='string'&&Array.isArray(c.messages));}catch{}
let id=chats[0]?.id, controller=null;
const status=t=>{$('status').textContent=t};
const normal='Локальная модель · История хранится в браузере';
function save(){try{localStorage.setItem(storage,JSON.stringify(chats));}catch{status('Историю не удалось сохранить на этом устройстве');}}
function current(){return chats.find(c=>c.id===id);}
function newChat(){if(controller)return;const c={id:crypto.randomUUID(),messages:[]};chats.unshift(c);id=c.id;save();render();$('sidebar').classList.remove('open');$('prompt').focus();}
function render(){
  const history=$('history');history.replaceChildren();
  for(const c of chats){const b=document.createElement('button');b.textContent=c.messages[0]?.content.slice(0,70)||'Новый чат';b.className=c.id===id?'active':'';b.onclick=()=>{if(controller)return;id=c.id;render();$('sidebar').classList.remove('open');};history.append(b);}
  const list=$('messages');list.replaceChildren();
  if(!current()?.messages.length){const empty=document.createElement('div');empty.className='empty';const title=document.createElement('strong');title.textContent='Чем займёмся?';empty.append(title,document.createTextNode('Ваш приватный офисный AI.'));list.append(empty);}
  else for(const m of current().messages){const el=document.createElement('div');el.className='message '+(m.role==='user'?'user':'assistant');el.textContent=m.content;list.append(el);}
  list.scrollTop=list.scrollHeight;
  $('clear').disabled=!!controller;
  $('new').disabled=!!controller;
}
$('new').onclick=newChat;
$('menu').onclick=()=>$('sidebar').classList.toggle('open');
$('clear').onclick=()=>{if(controller)return;if(!confirm('Удалить чат с этого устройства?'))return;chats=chats.filter(c=>c.id!==id);id=chats[0]?.id;if(!id)newChat();else{save();render();}};
$('stop').onclick=()=>controller?.abort();
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!controller&&matchMedia('(pointer:fine)').matches){e.preventDefault();$('form').requestSubmit();}});
$('form').onsubmit=async e=>{
  e.preventDefault();const text=$('prompt').value.trim();if(!text||controller)return;
  if(!current())newChat();const c=current();
  c.messages.push({role:'user',content:text});$('prompt').value='';
  const outbound=c.messages.filter(m=>m.content.trim()).map(({role,content})=>({role,content}));
  const answer={role:'assistant',content:''};c.messages.push(answer);
  controller=new AbortController();$('send').hidden=true;$('stop').hidden=false;status('Генерация…');save();render();
  try{
    const response=await fetch('/app/api/chat',{method:'POST',headers:{'Content-Type':'application/json','X-Galen-Request':'1'},body:JSON.stringify({messages:outbound}),signal:controller.signal});
    if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'Ошибка подключения');}
    const reader=response.body.getReader(), decoder=new TextDecoder();let buffer='',doneMarker=false;
    function consume(line){if(!line.startsWith('data:'))return;const data=line.slice(5).trim();if(data==='[DONE]'){doneMarker=true;return;}if(!data)return;const event=JSON.parse(data);if(event.error)throw new Error('Ошибка генерации');const delta=event.choices?.[0]?.delta?.content;if(typeof delta==='string'){answer.content+=delta;const last=$('messages').lastElementChild;if(last)last.textContent=answer.content;$('messages').scrollTop=$('messages').scrollHeight;}}
    while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let i;while((i=buffer.indexOf('\n'))!==-1){consume(buffer.slice(0,i).replace(/\r$/,''));buffer=buffer.slice(i+1);}}
    buffer+=decoder.decode();if(buffer.trim())consume(buffer.trim());if(!doneMarker)throw new Error('Соединение прервано');status(normal);
  }catch(err){status(err.name==='AbortError'?'Генерация остановлена':err.message||'Ошибка подключения');}
  finally{if(!answer.content){c.messages.pop();c.messages.pop();$('prompt').value=text;}controller=null;$('send').hidden=false;$('stop').hidden=true;save();render();}
};
if(!current())newChat();else render();
fetch('/app/api/config').then(r=>{if(!r.ok)throw new Error();return r.json();}).then(c=>{$('model').textContent=c.model;}).catch(()=>{$('model').textContent='API недоступен';});
