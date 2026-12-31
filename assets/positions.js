(() => {
  const product = document.querySelector('#duo-preview');
  const action = document.querySelector('.positions');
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
    for(const source of inside.children) {
      const image = source.cloneNode(false);
      image.loading = 'eager';
      image.alt = '';
      node.append(image);
    }
    return node;
  }
  const hinge = part(product,'hinge');
  const base = part(hinge,'pane right');
  display(base,'');
  const leaf = part(hinge,'leaf');
  display(part(leaf,'pane left'),'');
  part(leaf,'rim');
  cover.classList.add('cover');
  leaf.append(cover);
  display(product,'flat');
  product.classList.add('hinged');
  product.setAttribute('role','button');
  product.tabIndex=0;
  action.hidden=false;
  let amount=0, target=0, turn=0, rotated=false, raf=0, width, height, openWidth, drag=null;
  const clamp=x=>Math.max(0,Math.min(x,1));
  const book=.72;
  function render(t,r=turn) {
    amount=clamp(t);turn=clamp(r);
    const state=amount===0?'closed':amount===1?'open':amount===book?'book':'moving';
    product.dataset.posture=state;
    // Only the moving leaf defocuses. Keep the stationary panel and frame sharp.
    const blend=clamp((amount-.05)/(book-.05));
    const blur=reduced.matches||blend===1?0:Math.sin(Math.PI*blend)**2;
    product.style.setProperty('--defocus',blur ? 'blur('+(blur*width*.031).toFixed(2)+'px)' : 'none');
    product.style.setProperty('--zoom',1+.065*blur);
    const a=amount*Math.PI, lift=Math.sin(a);
    const sx=1+(openWidth/(width*2)-1)*amount-.095*lift;
    const sy=1+(openWidth*.713/height-1)*amount-.095*lift;
    // Open the left and right panels around a shared spine.
    const bookBias=amount<=book?amount/book:(1-amount)/(1-book);
    const right=-(1-book)*Math.PI*bookBias;
    const span=Math.cos(right)-Math.max(0,-Math.cos(a));
    const shift=width*(.5-sx*.5*span);
    hinge.style.transform='translateX('+shift+'px) scale3d('+sx+','+sy+','+sx+')';
    leaf.style.transform='rotateY('+(-180*amount)+'deg)';
    base.style.transform='rotateY('+(right*180/Math.PI)+'deg)';
    product.style.setProperty('--shine',lift.toFixed(3));
    product.style.setProperty('--shade',(.46*lift).toFixed(3));
    const rad=r*Math.PI/2, c=Math.cos(rad), sn=Math.sin(rad);
    const w=width*(1-amount)+amount*openWidth;
    const h=height*(1-amount)+amount*openWidth*.713;
    const scale=Math.min(1,openWidth/(w*c+h*sn),height/(h*c+w*sn));
    product.style.rotate=(r*90)+'deg';
    product.style.scale=scale;
    toolbar.style.transform='translateY('+(-Math.max(0,height-(h*c+w*sn)*scale)*.35)+'px)';
  }
  function measure() {
    const visual=product.parentElement;
    width=product.offsetWidth;
    height=product.offsetHeight;
    if(!width||!height)return;
    const bounds=visual.getBoundingClientRect();
    const mobile=matchMedia('(max-width:720px)').matches;
    const room=mobile?document.documentElement.clientWidth*.95:bounds.width+Math.min(58,bounds.width*.09);
    openWidth=Math.min(room,height/.713,664);
    product.style.setProperty('--open-width',openWidth+'px');
    product.style.setProperty('--depth',Math.max(4,width*.022)+'px');
    render(amount);
  }
  function describe() {
    const ix=target===0?1:target===book?2:3;
    keys.forEach((key,i)=>key.setAttribute('aria-pressed',String(i===0?rotated:i===ix)));
    product.setAttribute('aria-label',(target===1?product.dataset.fold:product.dataset.unfold)+' iPhone Duo · '+(target?inside:cover).querySelector('img').alt);
    product.setAttribute('aria-expanded',String(target>0));
  }
  function move(next, rotate=rotated) {
    cancelAnimationFrame(raf);
    target=next;rotated=rotate;
    describe();
    const start=amount, from=turn, to=Number(rotated);
    const duration=Math.max(850*Math.sqrt(Math.abs(target-start)),760*Math.abs(to-from));
    if(reduced.matches||!duration){render(next,to);return}
    const begin=performance.now();
    function tick(now){
      const p=clamp((now-begin)/duration), v=p*p*(3-2*p);
      if(p===1){render(next,to);return}
      render(start+(next-start)*v, from+(to-from)*v);
      raf=requestAnimationFrame(tick);
    }
    raf=requestAnimationFrame(tick);
  }
  keys[0].onclick=()=>move(target,!rotated);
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
  let suppress=false;
  product.addEventListener('click',event=>{
    if(!suppress || event.detail===0)toggle();
    suppress=false;
  });
  product.addEventListener('pointerdown',event=>{
    if(!event.isPrimary || event.button!==0)return;
    suppress=false;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,start:amount,active:false};
    product.setPointerCapture(event.pointerId);
  });
  product.addEventListener('pointermove',event=>{
    if(drag?.id!==event.pointerId)return;
    const dx=rotated?drag.y-event.clientY:drag.x-event.clientX;
    if(!drag.active) {
      if(Math.abs(dx)<7 || Math.abs(dx)<Math.abs(rotated?drag.x-event.clientX:drag.y-event.clientY))return;
      cancelAnimationFrame(raf);
      suppress=drag.active=true;
      product.classList.add('dragging');
    }
    drag.value=clamp(drag.start+dx/(width*.72));
    if(!reduced.matches){
      render(drag.value);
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
  new ResizeObserver(measure).observe(product.parentElement);
  new ResizeObserver(measure).observe(product);
  describe();
  measure();
})();
