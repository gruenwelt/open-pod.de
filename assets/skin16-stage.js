(()=>{
 const stage=document.querySelector('.skin-stage');
 if(!stage)return;
 const phones=stage.querySelectorAll('.device'),button=stage.querySelector('button');
 const palette=['#93caff','#88e4cf','#ffbbd0','#ffae88','#ffdc79','#c3acff','#d4e985','#92dfea','#e68ca4','#aab4cc'];
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 let paused=motion.matches, visible=false,timer,step=0;
 function draw(){
  phones.forEach((phone,j)=>{
   const n=(step*7+[31,5,12][j])%40;
   const color=palette[n%10];
   const print='url("'+sheet+'print16-'+(n+1)+'.webp") center/36% auto repeat';
   phone.style.setProperty('--skin',n<20?print:n<30?color:'radial-gradient(circle at 35% 30%,#ffffffbb,transparent 56%,#0003) '+color);
   phone.style.setProperty('--tint',palette[(step*3+[8,1,4][j]+Math.floor(step/40))%10]);
  });
  step++;
 }
 const sheet=new URL('.',document.currentScript.src).href;
 function sync(){
  clearInterval(timer);
  if(!paused&&visible&&!document.hidden)timer=setInterval(draw,850);
  button.textContent=paused?'▶':'Ⅱ';
  button.setAttribute('aria-label',paused?button.dataset.play:button.dataset.pause);
 }
 button.onclick=()=>{paused=!paused;sync()};
 motion.onchange=()=>{paused=motion.matches;sync()};
 document.addEventListener('visibilitychange',sync);
 new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(stage);
 draw();sync();
})();
