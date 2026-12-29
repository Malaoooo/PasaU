/* Shared trust controls. A report never changes a listing, hold or reputation on its own. */
window.PasaTrust = (function () {
  function el(tag, cls, ...children) {
    const node = document.createElement(tag);
    if (cls) node.className=cls;
    node.append(...children.filter(x=>x!=null));
    return node;
  }
  const hint = text=>el('p','trust-hint',text);
  const stack = (...children)=>el('div','trust-stack',...children);
  const row = (...children)=>el('div','trust-row',...children);
  const field = (title,control)=>el('label','trust-field',title,control);
  const input = type=>Object.assign(el('input'),{type});
  const control = (text,click,cls='pill small')=>Object.assign(el('button',cls,text),{type:'button',onclick:click});
  const link = (title,href)=>Object.assign(el('a','linkish',title),{href});
  const status = ()=>Object.assign(el('p','trust-note'),{role:'status'});
  const select = list=>el('select','',...list.map(s=>new Option(s,s)));
  const date = t=>new Date(t).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'});
  const safeError = err=>err?.message && !/fetch|JWT|schema|function|permission|column|relation|constraint|invalid input/i.test(err.message)
    && err.message.length<120 ? err.message : 'Couldn’t finish that action. Please try again.';
  async function ok(request) {
    const {data,error} = await request;
    if (error) throw error;
    return data;
  }
  function action(label,task,note,cls) {
    return control(label,async function () {
      note.textContent=''; this.disabled=true;
      try { await task(); }
      catch(e) { note.textContent=safeError(e); }
      finally { this.disabled=false; }
    },cls);
  }
  function modal(title) {
    const body=el('div','sheet-in trust-stack');
    const dialog=el('dialog','sheet trust-dialog',body);
    dialog.setAttribute('aria-label',title);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    body.append(row(el('h2','',title),control('Close',()=>dialog.close(),'pill light small')));
    document.body.append(dialog);
    return {dialog,body};
  }
  function badge(db,id) {
    return control('✓ Verified',async()=>{
      const {dialog,body}=modal('Verified student');
      const intro=hint('Checking verification…');
      body.append(intro,hint('A badge does not guarantee an item’s condition or that the seller will attend. Check the item before sharing your handover code.'));
      dialog.showModal();
      try {
        const data=await ok(db.rpc('seller_record',{p_user:id}));
        intro.textContent=data?.badge==='school_email'?'This student confirmed a school email that matches their profile campus.':
          data?.badge==='team'?'The PasaU team reviewed this student’s campus affiliation.':
          data?.badge==='legacy'?'This badge was verified before the current campus checks.':'Verification details are currently unavailable.';
      } catch { intro.textContent='Verification details are currently unavailable.'; }
    },'verified trust-badge');
  }
  function reputation(db,id) {
    const host=el('section','seller-record');
    host.setAttribute('aria-label','Seller activity');
    ok(db.rpc('seller_record',{p_user:id})).then(data=>{
      if (!data) return;
      const mins=data.minutes;
      const speed=mins==null?'Gathering data':mins<1?'Under 1 min':mins>=1440?Math.round(mins/1440)+' d':mins>=60?Math.round(mins/60)+' hr':mins+' min';
      const stat=(label,value)=>el('div','',hint(label),el('strong','',value));
      const more=el('details','',el('summary','','How these work'),
        hint('Reply time is the median first response across chats, shown after replies to five different buyers. Completion is the share of closed deals with a confirmed handover, shown after five closed deals.'));
      host.append(stat('Typical reply',speed),stat('Completion',data.completion==null?'Gathering data':data.completion+'%'),more);
    }).catch(()=>{host.append(hint('Seller activity is temporarily unavailable.'));});
    return host;
  }

  const formats=['image/jpeg','image/png','image/webp'];
  async function attachment(file) {
    if (!file) return {};
    if (file.size>1572864 || !formats.includes(file.type)) throw Error('Choose a PNG, JPEG or WebP up to 1.5 MB.');
    try {
      const bitmap=await createImageBitmap(file);
      bitmap.close();
    } catch { throw Error('This image could not be opened. Choose another file.'); }
    const image=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.onerror=()=>reject(Error('Couldn’t read this image.'));
      reader.readAsDataURL(file);
    });
    return {p_mime:file.type,p_image:image};
  }
  function report(db,{listing,user,deal,meetup,missed=false,blocked}) {
    const {dialog,body}=modal(missed?'Report a no-show':deal?'Report a deal problem':'Report a problem');
    const reasons=deal?['Deal dispute','Item not as described']:listing?['Prohibited or unsafe item','Spam or wrong category']:[];
    if (meetup?.status==='accepted' && Date.parse(meetup.meet_at)<=Date.now()) reasons.unshift('No-show at meetup');
    const reason=select(['Choose a reason…',...reasons,'Scam or misleading','Harassment','Offensive content','Other']);
    reason.id='r-reason';reason.options[0].value='';
    if (missed) reason.value='No-show at meetup';
    else if (deal) reason.value='Deal dispute';
    const target=select(['This listing','The seller']);
    const details=Object.assign(el('textarea'),{id:'r-details',rows:3,maxLength:1000,placeholder:'What happened? Leave out codes and contact details.'});
    const file=input('file');file.accept=formats.join(',');file.id='report-image';
    const block=input('checkbox'), note=status();
    block.id='r-block';
    const other=listing?.seller_id||user;
    body.append(hint('Only you and PasaU reviewers can see this report. We won’t identify you to the other student.'));
    if (listing) body.append(field('Report about',target));
    if (deal || meetup) {
      body.append(el('div','trust-context',el('strong','',deal?.item_title||deal?.listing?.title||'Deal #'+deal?.id),
        meetup ? hint(meetup.spot+' · '+date(meetup.meet_at)) : null));
      if (meetup && Date.parse(meetup.meet_at)>Date.now()) body.append(hint('No-show reporting opens at the confirmed meetup time.'));
    }
    body.append(field('Reason',reason),field('Details',details),field('Evidence image (optional)',file),
      hint('PNG, JPEG or WebP up to 1.5 MB. Hide names, numbers and handover codes before uploading.'));
    if (other) body.append(el('label','trust-check',block,'Also block this student'));
    async function blockUser() {
      const r=await db.from('blocks').insert({blocked_id:other});
      if (r.error && r.error.code!=='23505') throw r.error;
      blocked?.();
    }
    const send=action('Send report',async()=>{
      if (!reason.value) throw Error('Choose a reason.');
      const photo=await attachment(file.files[0]);
      const rid=await ok(db.rpc('file_report',{
        p_reason:reason.value,p_details:details.value.trim(),p_user:other||null,
        p_listing:target.selectedIndex===0?listing?.id||null:null,
        p_meetup:meetup?.id||null,p_tx:deal?.id||null,...photo
      }));
      const message=hint('The PasaU team will review your report. You can follow its status in Safety.');
      body.replaceChildren(el('h2','','Report #'+rid+' sent'),message,
        row(Object.assign(link('My reports','profile.html#safety'),{onclick:()=>dialog.close()}),control('Done',()=>dialog.close())));
      body.querySelector('button').focus();
      if (block.checked) {
        try { await blockUser(); } catch {message.textContent='Report sent. Blocking failed. Try blocking from the profile.';}
      }
    },note);
    body.append(note,row(send,user? action('Block only',async()=>{await blockUser();dialog.close();UI.toast('Student blocked.');},note,'pill light small'):null));
    dialog.showModal();
  }
  function reportDeal(db,t,m) {
    const actions=row(control('Report a problem',()=>report(db,{deal:t,meetup:m}),'linkish'));
    if (m?.status==='accepted') {
      const check=()=>{
        const remaining=Date.parse(m.meet_at)-Date.now();
        if (remaining<=0) actions.append(control('Report a no-show',()=>report(db,{deal:t,meetup:m,missed:true}),'linkish'));
        else if (remaining>0) setTimeout(()=>{if (actions.isConnected) check();},Math.min(remaining,60000));
      };
      check();
    }
    return actions;
  }
  function evidence(db,id) {
    const note=status();
    const image=el('img','trust-evidence');
    image.alt='Evidence for report #'+id;image.hidden=true;
    const toggle=action('View evidence',async()=>{
      if (!image.src) {
        const file=await ok(db.rpc('report_image',{p_report:id}));
        if (!file || !formats.includes(file.mime)) throw Error('Image unavailable.');
        image.src='data:'+file.mime+';base64,'+file.image;
        await image.decode();
      }
      image.hidden=!image.hidden;
      toggle.textContent=image.hidden?'View evidence':'Hide evidence';
    },note,'linkish');
    return stack(toggle,note,image);
  }
  function caseCard(db,x) {
    const card=el('article','trust-case',
      row(el('strong','',x.reason),el('span','trust-state '+x.status,x.status)),
      hint('#'+x.id+' · '+date(x.created_at)+(x.meetup_id?' · Meetup #'+x.meetup_id:'')+(x.transaction_id?' · Deal #'+x.transaction_id:'')),
      x.meetup_time?hint(x.meetup_spot+' · '+date(x.meetup_time)+' (Manila)'):null,
      x.details?el('p','',x.details):null,x.has_evidence?evidence(db,x.id):null);
    if (x.reviewed_at) card.append(hint('Updated '+date(x.reviewed_at)));
    return card;
  }
  function safety(db,me) {
    const cases=stack(hint('Loading reports…'));
    const host=stack(el('div','trust-banner',el('h2','','Safety & privacy'),el('p','','Follow your reports and manage your account.')),
      el('h3','','My reports'),cases,account(db,me));
    ok(db.from('reports').select('*').eq('reporter_id',me.id).order('created_at',{ascending:false})).then(rows=>{
      cases.replaceChildren(...rows.map(x=>caseCard(db,x)));
      if (!rows.length) cases.append(hint('No reports yet. Open a listing, student profile or deal to report a problem.'),link('My deals','profile.html#deals'));
    }).catch(e=>cases.replaceChildren(hint(safeError(e))));
    return host;
  }
  function account(db,me) {
    const note=status(),demo=window.UC_CONFIG.url.startsWith(location.origin+'/') && !!window.PASAU_DEMO_DATA;
    const download=action('Download my data',async()=>{
      const data=await ok(db.rpc('my_export'));
      if (!data || data.profile?.id!==me.id) throw Error('Export unavailable. Try again.');
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
      const a=Object.assign(el('a'),{download:'PasaU-data.json',href:url});
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      note.textContent='Export ready. Keep this file private.';
    },note);
    function deletion() {
      const {dialog,body}=modal('Delete account?');
      const confirm=input('text');confirm.autocomplete='off';confirm.spellcheck=false;
      const error=status();
      const remove=action('Permanently delete',async()=>{
        if (confirm.value!=='DELETE') return;
        const session=await db.auth.getSession();
        if (session.data.session?.user.id!==me.id) throw Error('Account changed. Reload this page.');
        // Keep cancellation and repeat submissions unavailable during the irreversible step.
        const stopClose=e=>e.preventDefault();
        const controls=body.querySelectorAll('button,input');
        dialog.addEventListener('cancel',stopClose);
        for (const item of controls) item.disabled=true;
        error.textContent='Deleting account…';
        let result;
        try {
          result=await db.functions.invoke('delete-account',{body:{confirm:confirm.value}});
        } finally {
          dialog.removeEventListener('cancel',stopClose);
          for (const item of controls) item.disabled=false;
        }
        if (result.error) {
          const msg=await result.error.context?.json?.().catch(()=>null);
          throw Error(msg?.message || 'Deletion failed. Check your connection and try again.');
        }
        if (result.data?.message!=='Account deleted.') throw Error('Deletion was not confirmed. Try again.');
        try {
          Campus.clear();
          (demo?sessionStorage:localStorage).removeItem('pasau-viewed:'+me.id);
          await window.PasaDrafts?.clearAccount(me.id);
        } catch {}
        if (demo) {
          for (const k of Object.keys(sessionStorage)) if (k.startsWith('pasau-demo')||k==='pasau-draft-key') sessionStorage.removeItem(k);
          const key='sb-'+location.hostname.split('.')[0]+'-auth-token';
          localStorage.removeItem(key);
          document.body.replaceChildren(el('main','trust-reset',el('h1','','Demo account cleared'),hint('No live account was changed.'),link('Start a fresh demo','judges.html?explore')));
          return;
        }
        await db.auth.signOut({scope:'local'}).catch(()=>{});
        location.replace('index.html');
      },error,'pill small danger-action');
      remove.disabled=true;
      confirm.oninput=()=>{remove.disabled=confirm.value!=='DELETE';};
      body.append(hint(demo?'This clears the sample account and demo data in this tab only.':
        'This permanently deletes your account, listings, uploaded files and associated conversations and deals. Download your data first. File deletion may finish before account deletion.'),
        hint('Sign in within 10 minutes of deleting. This action cannot be undone.'),
        field('Type DELETE to confirm',confirm),error,row(control('Keep account',()=>dialog.close(),'pill light small'),remove));
      dialog.showModal();
    }
    return el('section','trust-case account-tools',el('h3','','Your data'),
      hint('Get a private JSON copy of your profile, listings, sent messages, deals, preferences and reports. File references are included. Media and device-only drafts are excluded.'),
      row(download,control('Delete account',deletion,'linkish danger-link')),note);
  }

  async function adminCases(db,host,names) {
    try {
      const list=stack(),filters=row(),pager=row(),error=status();
      list.classList.add('trust-queue');
      let request=0;
      async function draw(filter,offset=0) {
        const current=++request, size=30;
        error.textContent='';
        pager.replaceChildren();
        for (const b of filters.children) b.setAttribute('aria-pressed',String(b.dataset.filter===filter));
        let query=db.from('reports').select('*, listings(id,title,status)').order('created_at',{ascending:false}).order('id',{ascending:false});
        if (filter!=='All') query=query.in('status',filter==='Active'?['open','reviewing']:['resolved','dismissed']);
        const page=await ok(query.range(offset,offset+size));
        const cases=page.slice(0,size);
        const map=await names(cases.flatMap(x=>[x.reporter_id,x.reported_user_id]));
        if (current!==request) return;
        list.replaceChildren();
        if (offset) pager.append(action('Previous',()=>draw(filter,offset-size),error,'pill small light'));
        if (page.length>size) pager.append(action('Next',()=>draw(filter,offset+size),error,'pill small light'));
        for (const x of cases) {
          const closed=['resolved','dismissed'].includes(x.status);
          const card=caseCard(db,x),note=status(),actions=row();
          const user=id=>link(map[id]?.full_name||'Student','profile.html?u='+id);
          if (x.listings) card.append(link(x.listings.title,'index.html?open='+x.listing_id));
          card.append(row('Reported by',user(x.reporter_id)));
          if (x.reported_user_id) card.append(row('About',user(x.reported_user_id)));
          function command(label,name,args,style,ask) {
            actions.append(action(label,async()=>{
              if (ask && !window.confirm(ask)) return;
              await ok(db.rpc(name,args)); await draw(filter,cases.length===1?Math.max(0,offset-size):offset);
            },note,style));
          }
          if (!closed) {
            if (x.status==='open') command('Start review','admin_set_report',{p_report:x.id,p_status:'reviewing'});
            command('Resolve','admin_set_report',{p_report:x.id,p_status:'resolved'},'pill light small');
            command('Dismiss','admin_set_report',{p_report:x.id,p_status:'dismissed'},'pill light small');
            if (x.listings && x.listings.status!=='removed') command('Remove listing','admin_remove_listing',
              {p_listing:x.listing_id,p_reason:x.reason},'linkish danger-link','Remove this listing and notify the seller?');
            if (x.reported_user_id && !map[x.reported_user_id]?.suspended) command('Suspend user','admin_set_user',
              {p_user:x.reported_user_id,p_suspended:true},'linkish danger-link','Suspend this account and notify the student?');
          }
          card.append(actions,note);list.append(card);
        }
        if (!list.childElementCount) list.append(hint('No reports in this view.'));
      }
      for (const title of ['Active','Closed','All']) {
        const option=action(title,()=>draw(title),error,'pill small light');
        option.dataset.filter=title;filters.append(option);
      }
      host.replaceChildren(stack(el('h2','','Review reports'),hint('Check the context and evidence before acting. A report alone does not change a student’s record.'),filters,error,list,pager));
      await draw('Active');
    } catch (e) { host.replaceChildren(hint(safeError(e))); }
  }
  function adminSpots(db) {
    const school=select(UC_SCHOOLS.map(s=>s.name)),place=input('text'),source=input('text'),checked=input('checkbox');
    const note=status(),list=stack();
    place.maxLength=80;source.maxLength=300;
    place.placeholder='Building and public meeting point';source.placeholder='How and when did you verify this spot?';
    const refresh=async()=>{
      const rows=await ok(db.rpc('campus_pickups'));
      list.replaceChildren();
      for (const x of rows.filter(x=>x.school===school.value)) {
        list.append(el('div','trust-case',row(el('strong','',x.spot),
          action('Remove',async()=>{
            if (!confirm('Remove this location from future pickup choices?')) return;
            await ok(db.rpc('manage_pickup',{p_remove:x.id}));await refresh();
          },note,'linkish danger-link')),hint('Checked '+date(x.checked_at))));
      }
      if (!list.childElementCount) list.append(hint('No checked locations yet. Generic suggestions are shown for this campus.'));
    };
    function reset() {checked.checked=false;}
    school.onchange=()=>{reset();place.value='';source.value='';note.textContent='';refresh().catch(e=>{note.textContent=safeError(e);});};
    place.oninput=source.oninput=reset;
    const submit=action('Publish pickup spot',async()=>{
      if (!checked.checked || place.value.trim().length<2 || source.value.trim().length<5) throw Error('Enter a location, document the check and confirm it.');
      await ok(db.rpc('manage_pickup',{p_school:school.value,p_spot:place.value.trim(),p_note:source.value.trim()}));
      place.value='';source.value='';reset();await refresh();note.textContent='Pickup spot published for '+UC_SCHOOL_LABEL(UC_SCHOOL_OF(school.value))+'.';
    },note);
    refresh().catch(e=>{note.textContent=safeError(e);});
    return stack(el('h2','','Campus pickup spots'),hint('Publish only public campus locations you have checked. Review does not imply school endorsement.'),
      field('Campus',school),list,el('h3','','Add a checked location'),field('Pickup spot',place),field('Private validation note',source),
      el('label','trust-check',checked,'I checked that this public location is on the selected campus.'),row(submit),note);
  }
  return {badge,reputation,report,reportDeal,safety,account,adminCases,adminSpots};
})();
