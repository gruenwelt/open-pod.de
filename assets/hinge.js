(() => {
  const product = document.querySelector('#duo-preview');
  const action = document.querySelector('.fold-action');
  const cover = product.querySelector('.device');
  const inside = document.querySelector('#library .wide');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const toolbar = action.parentElement;
  const label = action.querySelector('span');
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
  let amount=0, open=false, raf=0, width, height, openWidth, drag=null;
  const clamp=x=>Math.max(0,Math.min(x,1));
  function render(t) {
    amount=clamp(t);
    const state=amount===0?'closed':amount===1?'open':'moving';
    if(product.dataset.posture!==state) product.dataset.posture=state;
    // Keep the spine between the two screens. Move the camera back as the
    // cover swings out, so the finished device fits in the same hero area.
    const a=amount*Math.PI, lift=Math.sin(a);
    const sx=1+(openWidth/(width*2)-1)*amount-.095*lift;
    const sy=1+(openWidth*.713/height-1)*amount-.095*lift;
    const shift=width*(.5-sx*.5*(1+Math.min(0,Math.cos(a))));
    hinge.style.transform='translateX('+shift+'px) scale3d('+sx+','+sy+','+sx+')';
    leaf.style.transform='rotateY('+(-180*amount)+'deg)';
    base.style.transform='rotateY('+(16*lift)+'deg)';
    product.style.setProperty('--shine',lift.toFixed(3));
    product.style.setProperty('--shade',Math.pow(1-amount,1.3).toFixed(3));
    toolbar.style.transform='translateY('+(-Math.max(0,height-openWidth*.713)*.36*amount)+'px)';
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
    const command=open?product.dataset.fold:product.dataset.unfold;
    label.textContent=command;
    product.setAttribute('aria-label',command+' iPhone Duo · '+(open?inside:cover).querySelector('img').alt);
    for(const el of [action,product]) el.setAttribute('aria-expanded',String(open));
  }
  function setOpen(next) {
    cancelAnimationFrame(raf);
    open=next;
    describe();
    const start=amount, end=Number(open);
    if(reduced.matches || start===end) {render(end);return;}
    const duration=1150*Math.sqrt(Math.abs(end-start));
    const begin=performance.now();
    function tick(now) {
      const p=clamp((now-begin)/duration);
      const eased=p*p*(3-2*p);
      render(p===1?end:start+(end-start)*eased);
      if(p<1)raf=requestAnimationFrame(tick);
    }
    raf=requestAnimationFrame(tick);
  }
  action.onclick=()=>setOpen(!open);
  product.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key===' ') {
      event.preventDefault();
      if(!event.repeat)setOpen(!open);
    }
  });
  let suppress=false;
  product.addEventListener('click',event=>{
    if(!suppress || event.detail===0)setOpen(!open);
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
    const dx=drag.x-event.clientX;
    if(!drag.active) {
      if(Math.abs(dx)<7 || Math.abs(dx)<Math.abs(drag.y-event.clientY))return;
      cancelAnimationFrame(raf);
      suppress=drag.active=true;
      product.classList.add('dragging');
    }
    drag.value=clamp(drag.start+dx/(width*.72));
    if(!reduced.matches)render(drag.value);
  });
  function release(event) {
    if(drag?.id!==event.pointerId)return;
    product.classList.remove('dragging');
    if(drag.active) {
      const delta=drag.value-drag.start;
      setOpen(event.type==='pointercancel'?open:Math.abs(delta)>.16?delta>0:drag.value>=.5);
    }
    drag=null;
  }
  product.addEventListener('pointerup',release);
  product.addEventListener('pointercancel',release);
  reduced.addEventListener('change',()=>setOpen(open));
  new ResizeObserver(measure).observe(product.parentElement);
  new ResizeObserver(measure).observe(product);
  describe();
  measure();
})();
