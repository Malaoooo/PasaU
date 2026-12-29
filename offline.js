(()=>{
  const fil=localStorage.getItem('pasau-language')==='fil',t=(a,b)=>fil?b:a;
  document.documentElement.lang=fil?'fil':'en';
  const select=s=>document.querySelector(s);
  const store=sessionStorage.getItem('pasau-demo')?sessionStorage:localStorage;
  const key='pasau-public-views';
  let rows=[];try{rows=JSON.parse(store.getItem(key)||'[]');}catch{}
  select('h1').textContent=t('You’re offline','Walang koneksyon');
  select('p').textContent=t('Saved details may have changed. Reconnect to check availability and reserve.','Maaaring nagbago ang mga detalye. Kumonekta muli para magpareserba.');
  select('h2').textContent=t('Recently viewed','Kamakailang tiningnan');
  select('#retry').textContent=t('Try again','Subukan muli');
  select('#retry').onclick=()=>location.reload();
  select('#clear').textContent=t('Clear history','Burahin ang kasaysayan');
  select('#clear').onclick=()=>{store.removeItem(key);select('section').replaceChildren();select('#clear').hidden=true;};
  select('#clear').hidden=!rows.length;
  for(const l of rows){
    const card=document.createElement('article');
    for(const value of [l.title,l.price,l.campus,l.condition,l.pickup]){
      const p=document.createElement(value===l.title?'strong':'p');p.textContent=value;card.append(p);
    }
    select('section').append(card);
  }
  window.addEventListener('online',()=>location.reload(),{once:true});
})();
