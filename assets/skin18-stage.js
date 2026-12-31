(()=>{
 const root=new URL('.',document.currentScript.src),stage=document.querySelector('.skin-stage');
 const labels=JSON.parse(document.documentElement.dataset.finishes);
 const [skins,wheel,prints,flat,glow,reset,original]=labels;
 const palette=['#93caff','#88e4cf','#ffbbd0','#ffae88','#ffdc79','#c3acff','#d4e985','#92dfea','#e68ca4','#aab4cc','#e52639','#303036'];
 const patterns=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,41,42];
 const order=[4,41,31,42,13,5,22,6,37,2,7,8,9,10,11,12,14,15,16,17,18,19,20,1,3,...Array.from({length:20},(_,i)=>21+i).filter(i=>![22,31,37].includes(i))];
 const names=['Confetti','Orbit','Paint','Spectrum','Ribbon','Arcade','Prism','Marigold','Carbon','Lines','Hive','Mesa','Forest','Tide','Bloom','Lilac','Reef','Citrus','Clay','Stars'];
 const colors=['Sky','Mint','Blush','Peach','Honey','Iris','Lime','Lagoon','Rose','Slate','Red','Black'];
 function skin(i){
  if(!i)return 'linear-gradient(white,#ddd)';
  if(patterns.includes(i))return 'url("'+root+'print'+(i>40?17:16)+'-'+i+'.webp") center/36% auto repeat';
  const c=palette[(i-21)%10];
  return i<=30?c:'radial-gradient(circle at 35% 30%,#ffffffbb,transparent 56%,#0003) '+c;
 }
 const demo=document.querySelector('.demo'), motion=matchMedia('(prefers-reduced-motion: reduce)');
 const phone=stage?.querySelector('.device'),play=stage?.querySelector('.skin-play');
 let s=4,w=0,manual=false,paused=motion.matches,visible=false,timer,step=0;
 function apply(el,a,b){
  if(!el)return;
  el.style.setProperty('--skin',skin(a)); el.style.setProperty('--tint',palette[b-1]||'#fff');
  el.classList.toggle('dark-ink',b>=11);el.style.setProperty('--deep',b===11?'#c00017':'#09090e');
 }
 function show(){
  apply(phone,s,w);
  if(manual){demo.classList.toggle('painted',!!(s||w));apply(demo,s,w)}
  document.querySelectorAll('.finish-list button').forEach(b=>b.setAttribute('aria-pressed',+b.value===(b.dataset.kind==='wheel'?w:s)));
 }
 function pick(a,b){s=a;w=b;paused=manual=true;sync();show()}
 function controls(box){
  function group(label,ids,isWheel=false){
   const section=document.createElement('fieldset'),heading=document.createElement('legend');
   heading.textContent=label;section.append(heading);
   ids.forEach(i=>{
    const b=document.createElement('button');b.type='button';b.value=i;b.dataset.kind=isWheel?'wheel':'skin';
    const name=!i?original:isWheel?colors[i-1]:i===41?'Zebra':i===42?'Leopard':i<=20?names[i-1]:colors[(i-21)%10];
    b.title=name;b.setAttribute('aria-label',name);
    b.style.background=isWheel?palette[i-1]||'white':skin(i).replace('36%','145%');
    b.onclick=()=>isWheel?pick(s,i):pick(i,w);section.append(b)
   });box.append(section)
  }
  group(wheel,Array.from({length:13},(_,i)=>i),true);group(prints,[0,...patterns]);
  group(flat,Array.from({length:10},(_,i)=>21+i));group(glow,Array.from({length:10},(_,i)=>31+i));
 }
 function sync(){
  clearInterval(timer);if(!play)return;
  if(!paused&&visible&&!document.hidden)timer=setInterval(()=>{
   step++;s=order[step%42];w=(step*5)%13;show();
  },900);
  play.textContent=paused?'▶':'Ⅱ';play.setAttribute('aria-label',paused?play.dataset.play:play.dataset.pause)
 }
 const dialog=document.createElement('dialog');dialog.className='finish-dialog';dialog.setAttribute('aria-label',skins);
 dialog.innerHTML='<header><strong></strong><button type="button">×</button></header><div class="finish-list"></div>';
 dialog.querySelector('strong').textContent=skins;dialog.querySelector('button').onclick=()=>dialog.close();
 const requested=location.pathname==='/tour.html'?new URLSearchParams(location.search).get('lang'):document.documentElement.lang;
 dialog.querySelector('button').textContent=window.podStrings?.[requested]?.Done||'Done';
 dialog.querySelector('button').style.fontSize='16px';
 document.body.append(dialog);
 window.podFinish={title:skins,open(){
  if(!manual)pick(0,0);
  if(!dialog.querySelector('fieldset'))controls(dialog.querySelector('.finish-list'));
  show();dialog.showModal()
 },guide(t){
  if(manual)return;
  const on=!motion.matches&&t>=2&&t<12;
  demo.classList.toggle('painted',on);
  if(on){const k=t<5?0:t<8?1:2;apply(demo,[4,41,42][k],[0,11,12][k])}
 }};
 if(stage){
  controls(stage.querySelector('.finish-list'));show();
  play.onclick=()=>{paused=!paused;if(!paused){manual=false;demo.classList.remove('painted')}sync()};
  stage.querySelector('.skin-reset').onclick=()=>pick(0,0);
  motion.onchange=()=>{paused=motion.matches||manual;sync()};
  document.addEventListener('visibilitychange',sync);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(stage);sync()
 }
})();
