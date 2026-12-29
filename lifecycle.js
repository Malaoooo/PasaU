/* Student tools. Shared links only include the fields visible in the kit editor. */
window.Lifecycle=(()=>{
 const el=(tag,cls,...kids)=>{const n=document.createElement(tag);n.className=cls;n.append(...kids.filter(k=>k!=null));return n};
 const row=(...c)=>el('div','term-row',...c),stack=(...c)=>el('div','term-stack',...c);
 const hint=t=>el('p','term-hint',t),button=(t,onclick,cls='pill small')=>Object.assign(el('button',cls,t),{type:'button',onclick});
 const label=(name,n)=>el('label','term-field',name,n);
 const field=(value,maxLength,placeholder)=>Object.assign(el('input',''),{value,maxLength,placeholder});
 const link=(name,href,cls='linkish')=>Object.assign(el('a',cls,name),{href});
 const peso=n=>'₱'+Number(n).toLocaleString('en-PH');
 const campus=s=>UC_SCHOOL_LABEL(UC_SCHOOL_OF(s))||s;
 const fil=()=>document.documentElement.lang==='fil';
 const demo=()=>!!window.PasaUDemo;
 const categories={books:'Books',uniforms:'Uniforms',supplies:'School supplies',lab_art:'Lab & art supplies',electronics:'Electronics',dorm:'Dorm & living',others:'Others'};
 const examples=[
  ['BS Nursing','1st year',[['Anatomy textbook',900,'NCM 101'],['Laboratory gown',350,''],['Nursing uniform',800,''],['Scientific calculator',600,'']]],
  ['BS Civil Engineering','1st year',[['Drawing set',400,''],['Scientific calculator',650,''],['Calculus book',750,'']]],
  ['BS Information Technology','1st year',[['Laptop backpack',650,''],['USB drive',250,''],['Programming book',600,'']]]
 ];
 const exampleNote='Student-made example. Check your class requirements before buying.';
 function share(name,makeUrl){
   const fallback=el('div','term-stack');fallback.setAttribute('role','status');
   const b=button(name,async()=>{
     fallback.replaceChildren();
     try{
       const url=makeUrl();
       if(!url)return;
       if(navigator.share){try{await navigator.share({title:'PasaU',url});return}catch(e){if(e.name==='AbortError')return}}
       try{await navigator.clipboard.writeText(url);fallback.append(hint('Link copied.'))}
       catch{
         const text=Object.assign(el('textarea',''),{value:url,readOnly:true});
         text.setAttribute('aria-label','Link');fallback.append(text);text.select();
       }
     }catch(e){fallback.append(hint(e.message))}
   },'pill light small');
   return el('div','life-share',b,fallback);
 }
 const encode=o=>btoa(Array.from(new TextEncoder().encode(JSON.stringify(o)),c=>String.fromCharCode(c)).join('')).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 function valid(kit){
   const str=(s,min,max)=>typeof s==='string'&&s.trim().length>=min&&s.length<=max;
   return Array.isArray(kit)&&kit.length===3&&str(kit[0],2,60)&&str(kit[1],1,24)&&Array.isArray(kit[2])&&kit[2].length>=1&&kit[2].length<=12&&
    kit[2].every(p=>Array.isArray(p)&&p.length===3&&str(p[0],2,60)&&Number.isInteger(p[1])&&p[1]>=0&&p[1]<=1000000&&str(p[2],0,20));
 }
 function starter(db,me,items,draw,token){
   const root=el('details','life-kit'),summary=el('summary','','Course starter kits');
   root.append(summary);const wrap=stack();root.append(wrap);
   const templates=el('select','');templates.setAttribute('aria-label','Starter kit');
   examples.forEach(([course,level],i)=>templates.add(new Option(course+' · '+level,String(i))));
   templates.add(new Option('My checklist','mine'));templates.add(new Option('Create a kit','new'));
   const name=field('',60,'Program'),year=field('',24,'Year level'),entries=stack(),total=el('b',''),note=el('p','term-error');
   note.setAttribute('role','status');
   const intro=hint(exampleNote);
   function parts(){return [...entries.children].map(r=>{const [n,b,c]=r.querySelectorAll('input');return [n.value.trim(),b.value===''?null:Number(b.value),c.value.trim()]})}
   function update(){total.textContent=peso(parts().reduce((n,p)=>n+(p[1]||0),0));add.disabled=entries.children.length>=12}
   function entry([title='',cost=0,code='']=[]){
      const n=field(title,60,'Item name'),b=Object.assign(field(cost,7,'₱'),{type:'number',min:0,max:1000000,step:1}),c=field(code,20,'Course code');
      const remove=button('×',()=>{line.remove();update()},'linkish life-remove');remove.setAttribute('aria-label','Remove kit item');
      const line=el('div','life-line',label('Item',n),label('Budget (₱)',b),label('Course code',c),remove);
      entries.append(line);update();
   }
   const add=button('+ Add kit item',()=>entry(),'linkish');
   entries.oninput=update;
   function load([program,level,parts],text){
     note.textContent='';name.value=program;year.value=level;intro.textContent=text;entries.replaceChildren();
     parts.forEach(entry);update();
   }
   function change(){
     if(templates.value==='shared')return load(shared,'Shared by a student. Review the items before adding them.');
     const own=templates.value==='mine';
     if(own||templates.value==='new')return load([me.course||'',me.year_level||'1st year',own?items.slice(0,12).map(i=>[i.title,i.budget,i.course_code||'']):[['',0,'']]],own?'Review up to 12 checklist items before sharing.':'Build a kit for your class.');
     load(examples[templates.value],exampleNote);
   }
   function review(){
     const data=[name.value.trim(),year.value.trim(),parts()];
     if(!valid(data))throw Error('Enter a program, year and 1–12 named items with whole peso budgets.');
     return data;
   }
   const save=button('Add to checklist',async()=>{
     save.disabled=true;
     try{
       const normalize=s=>s.trim().toLowerCase().replace(/\s+/g,' ');
       const seen=new Set(items.map(i=>normalize(i.title))),rows=[];
       for(const [title,budget,course_code] of review()[2]){
         if(seen.has(normalize(title)))continue;
         seen.add(normalize(title));rows.push({title,budget,course_code:course_code||null,state:'needed'});
       }
       if(!rows.length)throw Error('Already on your checklist.');
       const {error}=await db.from('semester_items').insert(rows);
       if(error)throw error;
       UI.toast(fil()?'Naidagdag sa listahan.':'Added to checklist. Existing items kept.');draw();
     }catch(e){note.textContent=e.message}finally{save.disabled=false}
   });
   wrap.append(label('Start with',templates),intro,el('div','life-pair',label('Program',name),label('Year level',year)),entries,row(add,total),
     hint('The link includes only the program, year, item names, course codes and budgets shown here. Save the link to reuse this kit.'),
     row(save,share('Share kit',()=>new URL((demo()?'judges.html?explore':'profile.html')+'#kit='+encode(review()),location.href).href)),note);
   templates.onchange=change;
   let shared;
   const i=examples.findIndex(k=>k[0]===me.course);if(i>=0)templates.value=String(i);change();
   if(token){
     root.open=true;
     try{
       if(token.length>12000)throw Error();
       shared=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))));
       if(!valid(shared))throw Error();
       templates.add(new Option('Shared kit','shared'));templates.value='shared';change();
     }catch{note.textContent='Invalid kit link. Showing an example.'}
   }
   return root;
 }
 function impact(rows,uid){
   const closed=rows.filter(t=>t.status==='completed'&&t.handed_over_at&&[t.buyer_id,t.seller_id].includes(uid));
   const sum=(list,fn)=>list.reduce((s,t)=>s+Number(fn(t)||0),0);
   const bought=closed.filter(t=>t.buyer_id===uid&&t.kind!=='swap'&&t.retail_snapshot!=null);
   const passed=closed.filter(t=>t.seller_id===uid);
   const box=el('section','life-impact',el('small','','MY IMPACT'),el('h2','',fil()?'Naipasa sa susunod na batch':'Passed on to the next batch'));
   const cells=el('div','life-metrics');
   for(const [num,name] of [[bought.length?peso(sum(bought,t=>Math.max(0,t.retail_snapshot-(t.price_php||0)))):'—','Est. saved'],
     [peso(sum(passed.filter(t=>t.kind==='sell'),t=>t.price_php)),'Earned'],[sum(passed.filter(t=>t.kind==='free'),t=>t.units||1),'Given away'],
     [sum(passed,t=>t.units||1),'Passed on']])cells.append(el('div','',el('strong','',String(num)),el('span','',name)));
   box.append(cells,hint('Confirmed handovers only. Savings use recorded original prices and exclude swaps.'));
   return box;
 }
 function again(t,uid){
   if(!t.handed_over_at||t.status!=='completed'||t.buyer_id!==uid||!t.listing||window.PASAU_LOCKED)return document.createTextNode('');
   return link('Pass it on again','index.html?relist='+t.id,'pill light small life-again');
 }
 async function relist(db,id,who){
   const {data:t,error}=await db.from('transactions').select('*,listing:listings!transactions_listing_id_fkey(title,category,course_code,size,program,year_level,retail_php)').eq('id',id).eq('buyer_id',who.id).eq('status','completed').maybeSingle();
   if(error||!t?.listing||!t.handed_over_at||t.buyer_id!==who.id)throw Error('This receipt is unavailable.');
   return {...t.listing,relist:t.id};
 }
 function storefront(db,uid,rows,self){
   const active=rows.filter(l=>l.status==='active'),bundles=active.filter(l=>l.bundle?.length);
   const header=el('section','life-store term-card',row(el('h3','',self?'My storefront':'Storefront'),share('Share storefront',()=>
    new URL(demo()?'judges.html?explore&store='+uid:'profile.html?u='+uid+'#listings',location.href).href)));
   const nav=row(hint(active.length+(fil()?' maaaring makuha · ':' available · ')+bundles.length+(fil()?' pakete':' bundles')));
   if(self)nav.append(link('Preview storefront','profile.html?u='+uid+'&shop=1#listings'));
   header.append(nav);
   if(!self){
     const grid=el('div','term-grid');
     for(const l of active){
       const a=link('','index.html?open='+l.id,'term-item');
       const ph=!Campus.lowData()&&l.listing_photos?.[0];
       a.append(el('div','term-photo',ph?Object.assign(el('img',''),{src:UCListingPhoto(db,ph.path),alt:'',loading:'lazy'}):null),
        el('strong','term-amount',l.kind==='sell'?peso(l.price_php):l.kind==='free'?'Free':'Swap'),
        el('b','term-name',l.title),hint([l.bundle?.length?l.bundle.length+' items · Bundle':'',l.condition,l.size].filter(Boolean).join(' · ')));
       grid.append(a);
     }
     header.append(active.length?grid:hint('No available items right now.'));
   }
   return header;
 }
 function pulse(db,me){
   const box=el('section','term-card life-pulse'),select=el('select','');
   select.setAttribute('aria-label','Demand campus');
   for(const s of UC_SCHOOLS)select.add(new Option(UC_SCHOOL_LABEL(s),s.name));
   if([...select.options].some(o=>o.value===me.school))select.value=me.school;
   else{select.add(new Option(campus(me.school),me.school));select.value=me.school}
   const body=stack();box.append(row(el('h3','','Marketplace insights'),select),body);
   let ticket=0;
   async function refresh(){
    const run=++ticket;
    body.replaceChildren(skeleton());
    try{
      const {data,error}=await db.rpc('market_pulse',{p_school:select.value});
      if(error||!data)throw error;
      if(run!==ticket)return;
      function chart(title,values,format){
        const group=stack(el('b','',title)),max=Math.max(1,...values.map(x=>x.n));
        for(const item of values){
          const track=el('div','life-track',el('i',''));track.firstChild.style.width=(item.n/max*100)+'%';
          group.append(el('div','life-bar',row(el('span','term-name',format(item)),el('b','',String(item.n))),track));
        }
        if(!values.length)group.append(hint('No open requests yet.'));
        return group;
      }
      body.replaceChildren(el('div','life-cols',chart('Requests by campus',data.campuses,v=>campus(v.school)),
        chart('Requested here or anywhere',data.demand,v=>v.label)),el('b','','Sale prices · 90 days'));
      for(const p of data.prices)body.append(row(el('strong','',categories[p.category]||p.category),el('span','',peso(p.low)+' – '+peso(p.high)),hint(p.n+' sales')));
      body.append(hint('Ranges appear after five confirmed single-item sales from three sellers in a campus category.'),link('Browse requests →','unimatch.html'));
    }catch{if(run===ticket)body.replaceChildren(hint('Insights unavailable.'),button('Try again',refresh))}
   }
   select.onchange=refresh;refresh();return box;
 }
 function skeleton(){
   const node=el('div','life-loading',el('i',''),el('i',''),el('i',''));node.setAttribute('role','status');node.setAttribute('aria-label','Loading');return node;
 }
 function slots(form,at){
   const wrap=el('div','life-options');
   const more=button('+ Another time',()=>{
    const input=at.cloneNode();input.removeAttribute('id');input.value='';
    const del=button('×',()=>{line.remove();more.hidden=false},'linkish life-remove');
    del.setAttribute('aria-label','Remove time');
    const line=row(label('Alternative time',input),del);wrap.append(line);more.hidden=wrap.childElementCount>=2;input.focus();
   },'linkish');
   form.append(wrap,more);
   return ()=>[at,...wrap.querySelectorAll('input')].map(input=>input.value);
 }
 function choices(m,uid,rpc,done,fail){
   const card=el('div','term-card life-choices',el('b','',m.status==='accepted'?'Proposed change':'Pickup options'),hint(m.choice_spot));
   const own=m.suggested_by===uid;
   if(m.status==='accepted')card.append(hint('Your original appointment stays confirmed until a new time is accepted.'));
   async function send(p_action,p_time){
     const buttons=card.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
     try{await rpc('meetup_options',{p_listing:m.listing_id,p_expected:m.id,p_key:m.choice_key,p_action,p_time});done(p_action==='choose'?'Meetup confirmed':'Options closed.')}
     catch(e){buttons.forEach(b=>b.disabled=false);fail(e)}
   }
   for(const t of m.choices){
    const stamp=new Date(t).toLocaleString(fil()?'fil-PH':'en-PH',{timeZone:'Asia/Manila',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' (Manila)';
    const action=button('Confirm',()=>send('choose',t));action.disabled=Date.parse(t)<=Date.now();
    card.append(row(el('span','',stamp),own?null:action));
   }
   card.append(row(own?hint('Waiting for a reply'):null,button(own?'Withdraw options':'Decline options',()=>send('dismiss',null),'linkish')));
   return card;
 }
 return {starter,impact,again,relist,storefront,pulse,skeleton,slots,choices};
})();
