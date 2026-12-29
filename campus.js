window.Campus=(()=>{
  const demo=!!window.PASAU_DEMO_DATA;
  const store=demo?sessionStorage:localStorage;
  const key='pasau-public-views';
  const lowData=()=>localStorage.getItem('pasau-low-data')==='yes'||(localStorage.getItem('pasau-low-data')==null&&navigator.connection?.saveData);
  const lang=()=>localStorage.getItem('pasau-language')==='fil'?'fil':'en';
  const tr=(a,b)=>lang()==='fil'?b:a;
  function remember(l){
    if(!l || !['active','reserved'].includes(l.status))return;
    try{
      const list=JSON.parse(store.getItem(key)||'[]').filter(v=>v.id!==l.id);
      list.unshift({id:l.id,title:l.title,condition:l.condition,price:l.kind==='sell'?'₱'+l.price_php:l.kind==='free'?'Free':'Swap',
        pickup:l.pickup_spot,campus:l.school});
      store.setItem(key,JSON.stringify(list.slice(0,12)));
    }catch{}
  }
  async function compress(file){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size<(lowData()?100000:450000))return file;
    try{
      const bitmap=await createImageBitmap(file);
      const scale=Math.min(1,(lowData()?960:1800)/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
      const blob=await new Promise(done=>canvas.toBlob(done,'image/jpeg',lowData()?.7:.84));
      return blob && blob.size<file.size?new File([blob],file.name.replace(/\.[^.]+$/,'.jpg'),{type:'image/jpeg'}):file;
    }catch{return file;}
  }
  let installEvent;
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;});
  const sw='serviceWorker' in navigator && window.isSecureContext?navigator.serviceWorker.register('sw.js').catch(()=>null):Promise.resolve(null);
  const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(cls)node.className=cls;return node;};
  function button(text,click){const b=el('button',text,'pill light small');b.type='button';b.onclick=click;return b;}
  function choose(value){
    localStorage.setItem('pasau-language',value);
    location.reload();
  }
  function preferences(){
    const box=el('div','','term-stack');
    const low=el('input');low.type='checkbox';low.checked=!!lowData();
    const label=el('label','','term-row');label.append(low,'Low-data mode');
    low.onchange=()=>localStorage.setItem('pasau-low-data',low.checked?'yes':'no');
    const language=el('select');language.setAttribute('aria-label','Language');language.append(new Option('English','en'),new Option('Filipino','fil'));language.value=lang();
    language.onchange=()=>choose(language.value);
    const field=el('label','Language','term-field');field.append(language);
    const status=el('p','','term-hint');status.role='status';
    const install=button('Install PasaU',async()=>{
      if(!installEvent){status.textContent=tr('Use your browser menu to install PasaU. On iPhone, choose Share and Add to Home Screen.','Gamitin ang menu ng browser. Sa iPhone, piliin ang Share at Add to Home Screen.');return;}
      const event=installEvent;installEvent=null;await event.prompt();
    });
    install.hidden=matchMedia('(display-mode: standalone)').matches;
    const actions=el('div','','term-row');
    actions.append(install,button('Clear offline listings',()=>{store.removeItem(key);status.textContent=tr('Offline listings cleared.','Nabura ang mga offline na item.');}));
    box.append(field,label,el('p','Use fewer photos in the catalog and compress listing uploads more. This setting applies on this device.','term-hint'),actions,status);
    return box;
  }
  function pushPanel(db){
    const box=el('div','','term-stack'),note=el('p','','term-hint');note.role='status';
    const start=el('input'),end=el('input'),quiet=el('input');
    quiet.type='checkbox';start.type=end.type='time';start.value='22:00';end.value='07:00';
    const checkbox=el('label','','term-row');checkbox.append(quiet,'Quiet hours (Manila)');
    const times=el('div','','term-row');
    for(const [name,node] of [['From',start],['Until',end]]){const label=el('label',name,'term-field');label.append(node);times.append(label);}
    quiet.onchange=()=>{times.hidden=!quiet.checked;};quiet.onchange();
    let reg,subscription,enabled=false;
    const endpoint=()=>demo?'demo':subscription?.endpoint;
    async function call(action){
      const {error,data}=await db.rpc('device_settings',{p_action:action,p_endpoint:endpoint(),p_keys:subscription?.toJSON().keys||null,
        p_from:quiet.checked?start.value:null,p_to:quiet.checked?end.value:null,p_lang:lang()});
      if(error)throw error;return data;
    }
    function state(value){
      enabled=!!value;off.hidden=!enabled;
      save.textContent=enabled?'Save push settings':demo?'Enable demo alerts':'Enable push notifications';
      quiet.checked=!!value?.start;
      if(quiet.checked){start.value=value.start.slice(0,5);end.value=value.end.slice(0,5);}
      quiet.onchange();
    }
    async function run(task){
      save.disabled=off.disabled=true;
      try{await task();}catch(e){note.textContent=e.message?.length<120?e.message:'Push unavailable. Your in-app alerts still work.';}
      finally{save.disabled=off.disabled=false;}
    }
    const save=button('',()=>run(async()=>{
      if(quiet.checked&&(!start.value||!end.value||start.value===end.value))throw Error('Choose two different times.');
      if(!demo&&!subscription){
        if(!reg?.pushManager || !('Notification' in window))throw Error('Push is unavailable on this browser. Check your installation.');
        if(!window.PASAU_PUSH_KEY)throw Error('Push delivery has not been configured. In-app alerts still work.');
        if(await Notification.requestPermission()!=='granted')throw Error('Notifications are off in your browser settings.');
        await navigator.serviceWorker.ready;
        subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:window.PASAU_PUSH_KEY});
      }
      state(await call('save'));note.textContent=demo?'Demo preferences saved. No device notification was sent.':'Device preferences saved.';
    }));
    const off=button('Turn off push',()=>run(async()=>{
      await call('remove');await subscription?.unsubscribe();subscription=null;state(null);note.textContent='Push turned off on this device.';
    }));
    const controls=el('div','','term-row');controls.append(save,off);state(null);
    box.append(el('p',demo?'Preview only. This tab never contacts a push provider.':'Uses the categories above. In-app alerts stay available during quiet hours.','term-hint'),
      checkbox,times,controls,note);
    run(async()=>{if(!demo){reg=await sw;subscription=await reg?.pushManager?.getSubscription();}
      if(endpoint())state(await call('read'));});
    return box;
  }
  document.addEventListener('DOMContentLoaded',()=>{
    const menu=document.querySelector('nav [data-a11y]');
    if(menu){
      const b=button(lang()==='fil'?'English':'Filipino',()=>choose(lang()==='fil'?'en':'fil'));
      b.className='language-toggle';menu.before(b);
    }
    const bar=el('div','','term-network');bar.setAttribute('role','status');bar.hidden=true;document.body.append(bar);
    function offline(){
      bar.hidden=false;bar.replaceChildren(tr('Offline. Changes need a connection.','Walang koneksyon. Kumonekta para makapag-save.'),
        button('View offline listings',()=>location.href='offline.html'));
    }
    window.addEventListener('offline',offline);
    window.addEventListener('online',()=>{
      bar.hidden=false;bar.replaceChildren(tr('Back online','May koneksyon na'),button('Refresh',()=>location.reload()),button('Close',()=>bar.hidden=true));
      window.UC?.reload?.();
    });
    if(!navigator.onLine)offline();
    if(location.search.includes('alerts=1')){
      const open=()=>{const b=document.getElementById('nav-bell');if(b&&!b.hidden)b.click();};
      document.addEventListener('uc:user',open,{once:true});open();
    }
  });
  return {preferences,pushPanel,lowData,remember,compress,clear:()=>store.removeItem(key)};
})();
