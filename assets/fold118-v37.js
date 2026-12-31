(() => {
  function mountDuo(product, live) {
  const action = document.querySelector('.duo-tools .positions');
  const cover = product.querySelector('.device');
  const inside = document.querySelector('#library .wide');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const toolbar = action.parentElement;
  const keys=[...action.querySelectorAll('button')];
  const part = (parent, name) => {
    const node = document.createElement('span');
    node.className = name;
    parent.append(node);
    return node;
  };
  function display(parent, extra) {
    const node = part(parent,'wide '+extra);
    if(live){
      const screen=part(node,'library-ui');
      screen.lang='en';
      if(extra!=='flat')node.inert=true;
    }
    for(const source of inside.children) {
      if(live && !source.matches('.frame,.hardware'))continue;
      const image = source.cloneNode(true);
      image.loading = 'eager';
      image.alt = '';
      node.append(image);
    }
    return node;
  }
  const hinge = part(product,'hinge');
  const base = part(hinge,'wing');
  display(part(base,'pane right'),'');
  const leaf = part(hinge,'leaf');
  display(part(leaf,'pane left'),'');
  // Both panels have their own outside wall, rounded end caps and a hinge pin.
  for(const panel of [base,leaf]){
    const metal=part(panel,'metal');
    metal.setAttribute('aria-hidden','true');
    const rail=part(metal,'sidewall');
    // The camera half carries both side controls. The cover rail is plain.
    if(panel===base){
      part(rail,'side-key');
      part(rail,'lower-key');
    }
    part(metal,'pin');
    for(const side of ['upper','lower']){
      const cap=part(metal,'cap '+side);
      if(panel===base && side==='upper'){
        part(cap,'vol-up');part(cap,'vol-down');
      }
      for(let j=0;j<10;j++){
        const arc=part(metal,'facet '+side);
        const angle=(j+.5)*Math.PI/20;
        arc.style.setProperty('--angle',(side==='upper'?-1:1)*(j+.5)*9+'deg');
        arc.style.setProperty('--light',String(.76+.32*Math.sin(angle*3)));
      }
    }
  }
  cover.classList.add('cover');
  leaf.append(cover);
  display(product,'flat');
  product.classList.add('hinged');
  if(!live){
    product.setAttribute('role','button');
    product.tabIndex=0;
    action.hidden=false;
  }
  // Only the moving screen receives optical effects. The frame, camera and
  // rails stay outside these layers. The right display has no optical effects.
  function glass(surface){
    const viewport=part(surface,'fold-glass');
    const pixels=part(viewport,'fold-pixels');
    for(const node of Array.from(surface.children)){
      if(node===viewport||node.matches('.frame,.hardware'))continue;
      pixels.append(node);
    }
    // Keep the frame after the screen so it never inherits the image inset.
    surface.prepend(viewport);
    const optics=part(viewport,'fold-optics');
    optics.setAttribute('aria-hidden','true');
    for(const band of ['near','middle','far'])part(optics,band);
    return {viewport};
  }
  const frontGlass=glass(cover.querySelector('.screen'));
  const innerGlass=glass(leaf.querySelector('.left .wide'));
  function paintGlass({viewport},strength){
    viewport.classList.toggle('in-motion',strength>0);
    if(!strength)return;
    viewport.style.setProperty('--softness',(strength*width*.066).toFixed(2)+'px');
    viewport.style.setProperty('--dimming',(.61*strength).toFixed(3));
  }
  const flat=product.querySelector('.flat');
  function mirror() {
    if(!live)return;
    const source=flat.querySelector('.library-ui');
    for(const twin of hinge.querySelectorAll('.library-ui')){
      twin.replaceChildren(...Array.from(source.children,node=>node.cloneNode(true)));
      for(const field of twin.querySelectorAll('[data-scroll]'))
        field.scrollTop=source.querySelector('[data-scroll="'+field.dataset.scroll+'"]').scrollTop;
    }
  }
  let amount=0, target=0, turn=0, rotated=false, raf=0, width, height, openWidth, drag=null;
  const clamp=x=>Math.max(0,Math.min(x,1));
  const book=.72;
  let bookRest=0;
  function render(t,r=turn,rest=bookRest) {
    bookRest=clamp(rest);
    amount=clamp(t);turn=r;
    const state=amount===0?'closed':amount===1?'open':amount===book?'book':'moving';
    if(live && product.dataset.posture!==state){
      if(state==='moving')mirror();
      cover.inert=state!=='closed';flat.inert=state!=='open';
    }
    product.dataset.posture=state;
    const direction=((Math.round(r)%4)+4)%4;
    if(!live && product.dataset.direction!==String(direction)){
      product.dataset.direction=direction;
      product.dataset.rotated=String(direction%2===1);
      for(const img of product.querySelectorAll('.screen img,.wide img:not(.frame)')){
        img.dataset.defaultSrc ||= img.getAttribute('src');
        const pose=img.closest('.screen')?'landscape':'portrait';
        const mode=img.matches('.night,.inside-dark')?'dark':'light';
        const side=direction%2===1;
        const file=pose==='landscape' ? (direction===3?'RightWheel117.jpeg':'pod37/Duo-Cover-Landscape-Arcade-Golden-Hour.webp') : 'pod37/Duo-Inside-Portrait-Contemporary-Home-'+mode+'.webp';
        img.style.transform=side ? 'translate(-50%,-50%) rotate('+(direction===3?90:-90)+'deg) scale(var(--zoom,1))' : direction===2 && pose==='portrait'?'rotate(180deg)':'';
        img.src=side ? new URL(file,new URL('.',document.querySelector('script[src*=fold118]').src)).href : img.dataset.defaultSrc;
      }
    }
    const a=amount*Math.PI, lift=Math.sin(a);
    const sx=1+(openWidth/(width*2)-1)*amount-(live ? .17 : .095)*lift;
    const sy=1+(openWidth*.713/height-1)*amount-(live ? .17 : .095)*lift;
    // Open the left and right panels around a shared spine.
    const bookBias=amount<=book?amount/book:(1-amount)/(1-book);
    const right=-(1-book)*Math.PI*bookBias;
    const span=Math.cos(right)-Math.max(0,-Math.cos(a));
    const shift=width*(.5-sx*.5*span)+width*.024*sx*lift;
    const pitch=lift*6;
    hinge.style.transform='translateX('+shift+'px) rotateX('+pitch+'deg) scale3d('+sx+','+sy+','+sx+')';
    leaf.style.transform='rotateY('+(-180*amount)+'deg)';
    base.style.transform='rotateY('+(right*180/Math.PI)+'deg)';
    const effect=reduced.matches||amount===0||amount===1?0:lift*lift*(1-bookRest);
    paintGlass(frontGlass,amount<.5?effect:0);
    paintGlass(innerGlass,amount>=.5?effect:0);
    const rad=Math.abs(r)*Math.PI/2, c=Math.abs(Math.cos(rad)), sn=Math.abs(Math.sin(rad));
    const w=width*(1-amount)+amount*openWidth;
    const h=height*(1-amount)+amount*openWidth*.713;
    const scale=live?1:Math.min(1,openWidth/(w*c+h*sn),height/(h*c+w*sn));
    product.style.rotate=(r*90)+'deg';
    product.style.scale=scale;
    if(!live)toolbar.style.transform='translateY('+(-Math.max(0,height-(h*c+w*sn)*scale)*.35)+'px)';
  }
  function measure() {
    const visual=product.parentElement;
    width=product.offsetWidth;
    height=product.offsetHeight;
    if(!width||!height)return;
    const bounds=visual.getBoundingClientRect();
    const mobile=matchMedia('(max-width:720px)').matches;
    const room=mobile?document.documentElement.clientWidth*.95:bounds.width+Math.min(58,bounds.width*.09);
    openWidth=live?Math.min(bounds.width*.968,Math.max(height/.713,Math.min(900,bounds.width*.74)),900):Math.min(room,2*width,664);
    if(live){
      const inset=location.pathname==='/tour.html'?6:170;
      if(!product.classList.contains('regular')&&!document.documentElement.classList.contains('duo-live'))openWidth=Math.min(2*width,bounds.width*.94,(bounds.height-60)/.713);
      openWidth=Math.min(openWidth,(document.documentElement.clientHeight-inset)/.713);
      if(inset===6)openWidth=Math.min(bounds.width*.98,(document.documentElement.clientHeight-inset)/.713);
      product.style.setProperty('--open-scale',openWidth*.965/951);
      product.style.setProperty('--fold-scale',width*2*.965/951);
    }
    const depth=Math.max(10,width*.058);
    for(const metal of hinge.querySelectorAll('.metal')){
      const R=width*.131;
      metal.style.setProperty('--radius',R+'px');
      metal.style.setProperty('--arc',2*R*Math.tan(Math.PI/40)+.7+'px');
    }
    product.style.setProperty('--open-width',openWidth+'px');
    product.style.setProperty('--depth',depth+'px');
    render(amount);
  }
  function describe() {
    if(live)return;
    const ix=target===0?1:target===book?2:3;
    keys.forEach((key,i)=>key.setAttribute('aria-pressed',String(i===0?rotated%4!==0:i===ix)));
    product.setAttribute('aria-label',(target===1?product.dataset.fold:product.dataset.unfold)+' iPhone Duo · '+(target?inside:cover).querySelector('img').alt);
    product.setAttribute('aria-expanded',String(target>0));
  }
  function move(next, rotate=rotated, revealDuration=0) {
    cancelAnimationFrame(raf);
    target=next;rotated=rotate;
    describe();
    const parked=next===book?1:0, initialRest=bookRest;
    const start=amount, from=turn, to=Number(rotated);
    const duration=revealDuration||Math.max(850*Math.sqrt(Math.abs(target-start)),760*Math.abs(to-from));
    if(reduced.matches||!duration){render(next,to,parked);return}
    const begin=performance.now();
    function tick(now){
      const p=clamp((now-begin)/duration), v=p*p*(3-2*p);
      if(p===1){render(next,to,parked);return}
      render(start+(next-start)*v, from+(to-from)*v, initialRest+(parked-initialRest)*v);
      raf=requestAnimationFrame(tick);
    }
    raf=requestAnimationFrame(tick);
  }
  new ResizeObserver(measure).observe(product.parentElement);
  if(live)window.addEventListener('resize',measure);
  new ResizeObserver(measure).observe(product);
  describe();
  measure();
  if(live){
    return {flat:flat.querySelector('.library-ui'),mirror,
      change(open){move(Number(open))},
      guide(amountNow){
        cancelAnimationFrame(raf);
        if(amount===amountNow)return;
        target=Number(amountNow>=.5);
        render(amountNow);
      }
    };
  }
  const spin=step=>move(target,Number(rotated)+step);
  keys[0].onclick=e=>spin(e.shiftKey?1:-1);
  keys[0].setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight');
  const arrows=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();spin(e.key==='ArrowRight'?1:-1);
    }
  };
  keys[0].addEventListener('keydown',arrows);
  product.addEventListener('keydown',arrows);
  keys[1].onclick=()=>move(0);
  keys[2].onclick=()=>move(book);
  keys[3].onclick=()=>move(1);
  function toggle(){move(target===1?0:1)}
  product.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key===' ') {
      event.preventDefault();
      if(!event.repeat)toggle();
    }
  });
  if(location.pathname!=='/tour.html'){
    const mobile=matchMedia('(max-width:720px), (pointer:coarse)');
    for(const key of [keys[1],keys[3]]){
      const label=part(key,'pose-label');
      label.textContent=key.title;
      label.dir='auto';
    }
    for(const key of toolbar.querySelectorAll('button[data-look]')){
      if(!key.hasAttribute('aria-label'))key.setAttribute('aria-label',key.textContent.trim());
    }
    // Let scrolling introduce the inside display until a visitor chooses a pose.
    let scrollFrame=0,lastY=window.scrollY;
    function followScroll(){
      scrollFrame=0;
      const y=window.scrollY,down=y>lastY;
      lastY=y;
      if(drag?.active||reduced.matches||document.hidden)return;
      const box=product.getBoundingClientRect();
      if(box.bottom<0||!box.height)return;
      const threshold=Math.min(box.height*.9,innerHeight*.72);
      if(down && y>(mobile.matches?48:24) && box.top+threshold<=innerHeight && target===0)
        move(1,false,mobile.matches?1450:1150);
      else if(!down && target===1 && (y<12||box.top+threshold>innerHeight+85))
        move(0,false,1000);
    }
    function onScroll(){
      if(!scrollFrame)scrollFrame=requestAnimationFrame(followScroll);
    }
    function takeOver(){
      window.removeEventListener('scroll',onScroll);
      cancelAnimationFrame(scrollFrame);
    }
    window.addEventListener('scroll',onScroll,{passive:true});
    product.addEventListener('click',takeOver,true);
    product.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')takeOver()},true);
    toolbar.addEventListener('click',e=>{if(e.target.closest('[data-angle]'))takeOver()},true);
    product.addEventListener('pointermove',()=>{if(drag?.active)takeOver()});
  }
  let suppress=false;
  product.addEventListener('click',event=>{
    if(!suppress || event.detail===0)toggle();
    suppress=false;
  });
  product.addEventListener('pointerdown',event=>{
    if(!event.isPrimary || event.button!==0)return;
    suppress=false;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,start:amount,rest:bookRest,active:false};
    product.setPointerCapture(event.pointerId);
  });
  product.addEventListener('pointermove',event=>{
    if(drag?.id!==event.pointerId)return;
    const angle=Number(rotated)*Math.PI/2;
    const dx=Math.cos(angle)*(drag.x-event.clientX)+Math.sin(angle)*(drag.y-event.clientY);
    if(!drag.active) {
      if(Math.abs(dx)<7 || Math.abs(dx)<Math.abs(rotated%2?drag.x-event.clientX:drag.y-event.clientY))return;
      cancelAnimationFrame(raf);
      suppress=drag.active=true;
      product.classList.add('dragging');
    }
    drag.value=clamp(drag.start+dx/(width*.72));
    if(!reduced.matches){
      render(drag.value,turn,drag.rest*clamp(1-Math.abs(drag.value-drag.start)/.16));
    }
  });
  function release(event) {
    if(drag?.id!==event.pointerId)return;
    product.classList.remove('dragging');
    if(drag.active) {
      const delta=drag.value-drag.start;
      move(event.type==='pointercancel'?target:Math.abs(delta)>.16?Number(delta>0):[0,book,1].sort((a,b)=>Math.abs(a-amount)-Math.abs(b-amount))[0]);
    }
    drag=null;
  }
  product.addEventListener('pointerup',release);
  product.addEventListener('pointercancel',release);
  reduced.addEventListener('change',()=>move(target));
  }
  mountDuo(document.querySelector('#duo-preview'),false);
  window.mountOpenPodDuo=product=>mountDuo(product,true);
})();
