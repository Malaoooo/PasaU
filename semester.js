/* Dashboard, checklist, matching and bundle tools. All user text is inserted as text. */
window.Semester=(()=>{
  function el(tag,cls,...children){
    const node=document.createElement(tag);
    if(cls) node.className=cls;
    node.append(...children.filter(c=>c!==undefined && c!==null && c!==false));
    return node;
  }
  const row=(...args)=>el('div','term-row',...args);
  const stack=(...args)=>el('div','term-stack',...args);
  const title=text=>el('h3','',text);
  const hint=text=>el('p','term-hint',text);
  const price=n=>'₱'+Number(n).toLocaleString('en-PH');
  const campus=v=>UC_SCHOOL_LABEL(UC_SCHOOL_OF(v))||v||'Any campus';
  const link=(name,href,cls='linkish')=>Object.assign(el('a',cls,name),{href});
  const action=(name,onclick,cls='pill small')=>Object.assign(el('button',cls,name),{type:'button',onclick});
  const field=(label,input)=>el('label','term-field',label,input);
  const input=(type,placeholder,max,value='')=>Object.assign(el('input'),{type,placeholder,value,...(type==='number'?{min:'0',max,step:'1'}:{maxLength:max})});
  const error=()=>Object.assign(el('p','term-error'),{role:'alert'});
  const clean=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const categories={books:'Books',uniforms:'Uniforms',supplies:'School supplies',lab_art:'Lab & art supplies',electronics:'Electronics',dorm:'Dorm & living',others:'Others'};
  const get=async req=>{const {data,error}=await req;if(error)throw error;return data;};
  function mount(host,build){
    const view=stack(window.Lifecycle?Lifecycle.skeleton():hint('Loading…'));host.replaceChildren(view);
    build(view).catch(e=>view.replaceChildren(hint(UI.errText(e)),action('Try again',()=>mount(host,build))));
  }
  function reason(w,l){
    const code=clean(w.course_code);
    return [code && code===clean(l.course_code)?'Course · '+l.course_code:'Title match',
      w.category===l.category?categories[l.category]:null,w.school===l.school?'Same campus':null,
      w.max_price_php!=null?'Within budget':null].filter(Boolean).join(' · ');
  }
  function section(label,items){
    return el('section','term-stack',title(label),...items);
  }
  function dashboard(db,me,host){
    mount(host,async view=>{
      const [listings,saved,meets,offers,items,blocks,wants,trends]=await Promise.all([
        get(db.from('listings').select('*,listing_photos(path,position)').in('status',['active','reserved']).order('bumped_at',{ascending:false}).limit(400)),
        get(db.from('saves').select('listing_id').eq('user_id',me.id)),
        get(db.from('meetups').select('*').in('status',['accepted','proposed']).order('meet_at')),
        get(db.from('offers').select('*').eq('status','pending')),
        get(db.from('semester_items').select('*').eq('user_id',me.id)),
        get(db.from('blocks').select('blocked_id')),
        get(db.from('wanted_posts').select('*').eq('fulfilled',false).order('created_at',{ascending:false}).limit(80)),
        get(db.rpc('campus_trends'))
      ]);
      const allowed=listings.filter(l=>!blocks.some(b=>b.blocked_id===l.seller_id));
      const byId=new Map(allowed.map(l=>[l.id,l]));
      const available=allowed.filter(l=>l.status==='active'&&l.seller_id!==me.id);
      const local=available.filter(l=>l.school===me.school);
      const trending=trends.map(id=>byId.get(id)).filter(Boolean);
      const program=l=>!!(me.course && (clean(l.program)===clean(me.course)||
        me.course.split(/\s+/).some(w=>w.length>3 && l.title.toLowerCase().includes(w.toLowerCase()))));
      const score=l=>(l.school===me.school?4:0)+(program(l)?4:0)+(me.year_level && me.year_level===l.year_level?2:0);
      const personal=available.filter(score).sort((a,b)=>score(b)-score(a));
      const owned=allowed.filter(l=>l.seller_id===me.id);
      const pending=offers.filter(o=>o.counter_php!=null?o.buyer_id===me.id:byId.get(o.listing_id)?.seller_id===me.id);
      const upcoming=meets.filter(m=>Date.parse(m.meet_at)>=Date.now() && [m.seller_id,m.buyer_id].includes(me.id) && (m.status==='accepted'||m.proposed_by!==me.id));
      const first=upcoming[0];
      const done=items.filter(x=>x.state==='acquired').length;
      let recent=[];
      try {recent=JSON.parse((window.PasaUDemo?sessionStorage:localStorage).getItem('pasau-viewed:'+me.id)||'[]');} catch{}
      const hero=el('div','term-welcome',
        el('small','',campus(me.school)+'  /  '+[me.course,me.year_level].filter(Boolean).join(' · ')),
        el('h2','','Hi, '+(me.full_name||'student').trim().split(/\s+/)[0]+'!'),
        el('p','',pending.length?pending.length+(pending.length===1?' offer needs a reply':' offers need a reply'):'Your campus at a glance'),
        row(link('My deals','profile.html#deals','pill light small'),link('Checklist','profile.html#checklist','pill light small')));
      const next=stack(el('small','term-overline',first?(first.status==='accepted'?'Confirmed meetup':'Meetup proposal'):'My semester'),
        title(first?byId.get(first.listing_id)?.title||'View meetup':'Shopping checklist'),
        hint(first?first.spot+' · '+new Date(first.meet_at).toLocaleString('en-PH',{timeZone:'Asia/Manila',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' (Manila)':done+' / '+items.length+' acquired'),
        link(first?'View meetup →':'Plan my budget →',first?'index.html?open='+first.listing_id+'&focus=meetup':'profile.html#checklist'));
      next.classList.add('term-upcoming');
      function rail(label,list,why,empty){
        const cards=el('div','term-grid');
        for(const l of list.slice(0,4)){
          const ph=!Campus.lowData() && l.listing_photos?.slice().sort((a,b)=>a.position-b.position)[0];
          const img=ph?Object.assign(el('img'),{alt:'',loading:'lazy',src:UCListingPhoto(db,ph.path)}):null;
          const a=link('','index.html?open='+l.id,'term-item');
          a.append(el('div','term-photo',img),el('strong','term-amount',l.kind==='sell'?price(l.price_php):l.kind==='free'?'Free':'Swap'),
            el('b','term-name',l.title),hint(why(l)));
          cards.append(a);
        }
        return section(label,[list.length?cards:hint(empty)]);
      }
      const demand=wants.filter(w=>!w.fulfilled && w.user_id!==me.id && (!w.school||w.school===me.school)&&!blocks.some(b=>b.blocked_id===w.user_id)).slice(0,4);
      const savedList=saved.map(s=>byId.get(s.listing_id)).filter(Boolean);
      view.replaceChildren(el('div','term-split',hero,next),
        el('div','term-shortcuts',...[[done+'/'+items.length,'Acquired','checklist'],[savedList.length,'Saved','saved'],[owned.length,'My listings','listings'],[upcoming.length,'Meetups','deals']].map(([v,label,path])=>{
          const a=link('','profile.html#'+path,'term-summary');a.append(el('b','',v),el('span','',label));return a;})),
        el('div','life-quick',link('Course starter kits →','profile.html#kits',''),link('My impact →','profile.html#history',''),link('Marketplace insights →','profile.html#listings','')),
        rail('Picked for you',personal,l=>[campus(l.school),program(l)?me.course:null,l.year_level===me.year_level?me.year_level:null].filter(Boolean).join(' · '),'Add a campus, course and year in Settings for more recommendations.'),
        section('Students are looking for',demand.length?demand.map(w=>row(link(w.title,'unimatch.html?post='+w.id),hint([w.course_code,w.max_price_php!=null?'Up to '+price(w.max_price_php):'',campus(w.school)].filter(Boolean).join(' · ')))):[link('Explore PasaMatch','unimatch.html')]),
        trending.length?rail('Trending on campus',trending,()=> 'Most saved this week',''):rail('Popular on campus',local.filter(l=>l.views>0).sort((a,b)=>b.views-a.views),l=>l.views+' views · '+campus(l.school),'No campus activity yet.'),
        rail('Saved',savedList,l=>campus(l.school),'Tap a heart to save an item.'),
        rail('Recently viewed',recent.map(id=>byId.get(id)).filter(Boolean),l=>campus(l.school),'Listings you open on this device appear here.'));
    });
  }
  function checklist(db,me,host){
    let token=location.hash.startsWith('#kit=')?location.hash.slice(5):'';
    const draw=()=>mount(host,async view=>{
      const [items,matches]=await Promise.all([get(db.from('semester_items').select('*').eq('user_id',me.id).order('created_at')),
        get(db.rpc('semester_matches'))]);
      const complete=items.filter(i=>i.state==='acquired');
      const budget=items.reduce((s,i)=>s+i.budget,0),spent=complete.reduce((s,i)=>s+i.spent,0);
      const bar=Object.assign(el('progress'),{value:complete.length,max:items.length||1});bar.setAttribute('aria-label','Shopping progress');
      const overview=el('div','term-welcome',el('small','','SEMESTER CHECKLIST'),el('h2','',complete.length+' / '+items.length+' acquired'),bar,
        row(el('span','','Budget '+price(budget)),el('span','','Spent '+price(spent)),el('strong','',price(Math.abs(budget-spent))+(budget>=spent?' left':' over budget'))));
      function editor(item){
        const form=el('form','term-editor'),note=error();
        const name=input('text','e.g. Scientific calculator',60,item?.title||''),cap=input('number','500',1000000,item?.budget??'');
        const course=input('text','Optional',20,item?.course_code||'');
        const state=el('select','',new Option('Looking for','needed'),new Option('Reserved','reserved'),new Option('Acquired','acquired'));
        state.value=item?.state||'needed';
        const paid=input('number','Actual cost',1000000,item?.spent??'');
        const cost=field('Paid (₱)',paid);
        function change(){cost.hidden=state.value!=='acquired';paid.required=!cost.hidden;paid.disabled=cost.hidden;}
        state.onchange=change;change();
        name.required=cap.required=true;name.minLength=2;
        const send=Object.assign(el('button','pill small',item?'Save changes':'Add item'),{type:'submit'});
        form.append(field('Item',name),field('Budget (₱)',cap),field('Course code',course),field('Progress',state),cost,row(send,item?action('Cancel',draw,'linkish'):null),note);
        form.onsubmit=async e=>{
          e.preventDefault();if(name.value.trim().length<2){note.textContent='Enter an item name.';return;}
          send.disabled=true;
          const data={title:name.value.trim(),budget:cap.valueAsNumber,course_code:course.value.trim()||null,state:state.value,spent:cost.hidden?null:paid.valueAsNumber};
          try{
            const q=db.from('semester_items');
            await get(item?q.update(data).eq('id',item.id).eq('user_id',me.id):q.insert(data));
            if(view.isConnected)draw();
          }catch(e){note.textContent=UI.errText(e);send.disabled=false;}
        };
        return form;
      }
      const add=el('details','term-add',el('summary','','+ Add an item'),editor());
      add.open=!items.length;
      view.replaceChildren(overview,Lifecycle.starter(db,me,items,draw,token),add);
      if(token||location.hash==='#kits'){
        const kit=view.querySelector('.life-kit');kit.open=true;token='';history.replaceState(null,'','#checklist');
        requestAnimationFrame(()=>kit.scrollIntoView({block:'start'}));
      }
      for(const item of items){
        const hits=matches[item.id]||[];
        const state=item.state==='acquired'?'Acquired':item.state==='reserved'?'Reserved':hits.length?'Match found':'Looking for';
        const card=el('article','term-card',row(el('strong','term-name',item.title),el('small','term-chip '+item.state,state)),
          hint([item.course_code,'Budget '+price(item.budget),item.spent!=null?'Paid '+price(item.spent):null].filter(Boolean).join(' · ')));
        if(item.deal_id)card.append(link('Linked reservation →','profile.html#deals'));
        if(item.state==='needed'){
          for(const l of hits)card.append(row(link(l.title,'index.html?open='+l.id),hint(price(l.price_php)+' · '+campus(l.school))));
          if(!hits.length)card.append(link('Ask PasaMatch','unimatch.html?'+new URLSearchParams({need:item.title,code:item.course_code||'',max:item.budget,school:me.school})));
        }
        const note=error();
        card.append(row(action('Edit progress',()=>{card.replaceChildren(editor(item));card.querySelector('input').focus();},'pill light small'),
          action('Remove',async()=>{
            if(!confirm('Remove this item from your checklist?'))return;
            try{await get(db.from('semester_items').delete().eq('id',item.id).eq('user_id',me.id));if(view.isConnected)draw();}
            catch(e){note.textContent=UI.errText(e);}
          },'linkish')),note);
        view.append(card);
      }
    });
    draw();
  }


  function bundle(priceField,parts,changed){
    const toggle=input('checkbox','',1);toggle.checked=!!parts;
    const body=stack(),list=stack(),sum=hint('');
    const host=el('div','term-bundle',el('label','term-row',toggle,'Sell as a bundle'),body);
    const values=()=>Array.from(list.children,node=>({title:node.children[0].value.trim(),price:node.children[1].valueAsNumber||0}));
    function total(){
      const n=values().reduce((s,p)=>s+p.price,0);
      sum.textContent='Individual total '+price(n)+(priceField.value?' · '+(n>=priceField.valueAsNumber?'Save '+price(n-priceField.valueAsNumber):'Check bundle price'):'');
    }
    function add(p){
      if(list.childElementCount>=12)return;
      const name=input('text','Item name',80,p?.title||''),amount=input('number','₱',1000000,p?.price||'');
      name.setAttribute('aria-label','Component name');amount.setAttribute('aria-label','Individual price');
      const remove=action('×',()=>{line.remove();total();changed();},'pill light small');
      remove.setAttribute('aria-label','Remove component');
      const line=el('div','term-component',name,amount,remove);list.append(line);
    }
    (parts||[{},{}]).forEach(add);
    body.append(hint('One price, one reservation. Only include items you are selling together. Do not list them separately.'),list,
      row(action('+ Add component',()=>{add();changed();},'linkish'),sum));
    function update(){body.hidden=!toggle.checked;total();}
    toggle.onchange=update;list.oninput=total;priceField.oninput=total;update();
    return {host,update,values:()=>toggle.checked?values():null,read:()=>{
      if(host.hidden||!toggle.checked)return null;
      const entries=values();
      if(entries.length<2 || entries.some(x=>!x.title||!Number.isInteger(x.price)||x.price<1||x.price>1000000))throw Error('Enter a name and whole peso price for at least two items.');
      if(entries.reduce((n,p)=>n+p.price,0)<priceField.valueAsNumber)throw Error('Bundle price exceeds the individual prices.');
      return entries;
    }};
  }
  function contents(l){
    if(!l.bundle?.length)return null;
    const total=l.bundle.reduce((n,p)=>n+p.price,0);
    return el('section','term-card',row(title('Sold together'),el('span','term-chip','Save '+price(total-l.price_php))),
      ...l.bundle.map(p=>row(el('b','term-name',p.title),hint(price(p.price)))),
      hint('Individual total '+price(total)+' · Reserve all '+l.bundle.length+' items together.'));
  }
  function stats(db,host){
    mount(host,async view=>{
      const data=await get(db.rpc('campus_stats'));
      function chart(label,values,transform=x=>x){
        const rows=Object.entries(values||{}).sort((a,b)=>b[1]-a[1]);
        return el('section','term-card',title(label),...rows.map(([key,n])=>{
          const bar=el('div','term-bar',el('i'));bar.firstChild.style.width=(100*n/rows[0][1])+'%';
          return stack(row(el('span','term-name',transform(key)),el('strong','',n)),bar);
        }),!rows.length?hint('No activity yet.'):null);
      }
      view.replaceChildren(el('div','term-welcome',el('small','','CAMPUS IMPACT'),el('h2','',data.units+' items reused'),
        row(el('span','',data.handovers+' confirmed handovers'),el('span','',data.unfilled+' open requests')),
        el('strong','',price(data.savings)+' estimated savings'),
        el('p','',data.priced+' handovers with original prices. Swaps excluded.')),
        el('div','term-charts',chart('Active students',data.campuses,campus),chart('Available items',data.categories,k=>categories[k]||k),chart('Most requested',data.requests)),
        hint('Active students listed, requested, messaged or traded in the last 30 days. Savings compare recorded original prices with confirmed handover prices.'));
    });
  }
  return {dashboard,checklist,reason,bundle,contents,stats};
})();
