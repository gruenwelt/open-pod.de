(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const picker = document.querySelector('#locales');
  const current = document.documentElement.lang;
  const locales = ['en', 'de', 'es', 'fr', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans',
    'nl', 'sv', 'da', 'nb', 'id', 'ms', 'vi', 'uk', 'ru', 'ar'];
  const pages = ['index.html', 'about.html', 'privacy.html', 'support.html', 'tour.html'];
  const target = pages.find(page => location.pathname.endsWith('/' + page)) || 'index.html';
  const base = current === 'en' ? './' : '../';
  function to(code, filename) {
    return base + (code === 'en' ? '' : code + '/') + filename;
  }
  function remember(code) {
    try { localStorage.setItem('openpod-language',code); } catch {}
  }
  picker.onchange = () => {
    const selected = locales.find(code => code === picker.value);
    if (!selected) return;
    remember(selected);
    location.assign(to(selected, target)+location.hash);
  };
  window.addEventListener('pageshow', () => picker.value = current);
  if(location.pathname==='/' && !location.search && !location.hash) {
    try {
      const stored = localStorage.getItem('openpod-language');
      const language = locales.find(code => code === stored);
      if(language && language !== 'en' && [...picker.options].some(o=>o.value===language))
        location.replace(to(language,'index.html'));
    } catch {}
  }
  const q = sel => document.querySelector(sel);
  const mark=q('.ghost');
  if(mark && !reduced.matches) {
    new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting && !reduced.matches)
        mark.animate([{transform:'translateY(25%)',opacity:0},{transform:'translateY(0)',opacity:.11}],{duration:900,easing:'ease-out'});
    }).observe(mark);
  }
  if(!q('.performance')) return;

  // Every animated region has its own timeline. Keep the last frame on pause.
  function timeline(el, draw, interval = 40) {
    const key = el.querySelector('.motion-key');
    let elapsed = 0, last = 0, frame = 0, inside = false, paused = reduced.matches;
    const run = now => {
      if(!last) last = now;
      if(now-last >= interval) {
        elapsed += Math.min(now-last,interval+100);
        last = now;
        draw(elapsed/1000);
      }
      frame = requestAnimationFrame(run);
    };
    function sync() {
      cancelAnimationFrame(frame);
      key.dataset.stopped = String(paused);
      key.setAttribute('aria-label', paused ? key.dataset.play : key.dataset.pause);
      last = 0;
      if(inside && !paused && !document.hidden) frame = requestAnimationFrame(run);
    }
    key.hidden=false;
    key.onclick=()=>{paused=!paused;sync()};
    reduced.addEventListener('change',()=>{paused=reduced.matches;sync()});
    document.addEventListener('visibilitychange',sync);
    new IntersectionObserver(([entry])=>{inside=entry.isIntersecting;sync()}).observe(el);
    sync();
    draw(0);
  }

  const links=[...document.querySelectorAll('.language-list a')];
  const refrain=q('.refrain'), title=q('.refrain strong'), name=q('.refrain span');
  let chosen=links.findIndex(link=>link.lang===current), preview=-1, position=-1;
  function show(i) {
    if(i===position) return;
    const link=links[i];
    links[position]?.classList.remove('featured');
    link.classList.add('featured');
    title.textContent=link.dataset.slogan;
    name.textContent=link.textContent;
    refrain.lang=link.lang;
    if(position!==-1 && !reduced.matches)
      refrain.animate([{opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'none'}],{duration:420,easing:'ease-out'});
    position=i;
  }
  links.forEach((link,i)=>{
    link.onclick=()=>remember(link.lang);
    link.onfocus=()=>{preview=i;show(i)};
    link.onpointerenter=event=>{if(event.pointerType==='mouse'){preview=i;show(i)}};
    link.onblur=link.onpointerleave=()=>{preview=-1};
  });
  timeline(q('.languages'), t=>show(preview>=0 ? preview : (chosen+Math.floor(t/2.5))%links.length),150);

  const demo=q('.demo'), touch=q('.touch');
  const clamp=x=>Math.min(1,Math.max(0,x));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  function player(t) {
    const phase=t%12;
    // Cover menu, library, then Now Playing. Trace the gesture on the wheel.
    const step=phase<3.45?0:phase<6.45?1:2;
    if(+demo.dataset.step!==step) demo.dataset.step=step;
    const a=phase<3.45?phase:phase<6.45?phase-3:phase-6;
    const angle=(-.24+ease((a-.75)/1.8)*1.13)*Math.PI;
    const radius=step===2?.29:.29*(1-ease((a-2.45)/.7));
    touch.style.left=(50+100*radius*Math.cos(angle))+'%';
    touch.style.top=(70.4+68.7*radius*Math.sin(angle))+'%';
    touch.style.opacity=ease((a-.55)/.3)*(1-ease((a-(step===2?2.45:3.3))/.26));
    touch.style.scale=1-.23*Math.sin(clamp((a-3.1)/.4)*Math.PI);
  }

  // Particles drift apart and regroup as a bank of equalizer bars.
  function field(el,stage) {
    const canvas=el.querySelector('canvas'), ctx=canvas.getContext('2d');
    if(!ctx) return;
    let seed=931, w, h, iconY, inner, time=0, dots=[], sprites=[];
    function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
    function sprite(tint) {
      const image=document.createElement('canvas');
      image.width=image.height=48;
      const c=image.getContext('2d'), gradient=c.createRadialGradient(24,24,0,24,24,24);
      ['ff','ff','77','18','00'].forEach((alpha,i)=>gradient.addColorStop([0,.18,.23,.55,1][i],tint+alpha));
      c.fillStyle=gradient;c.fillRect(0,0,48,48);
      return image;
    }
    function layout(){
      w=canvas.clientWidth;h=canvas.clientHeight;
      const ratio=Math.min(devicePixelRatio,2);
      inner=stage?demo.offsetWidth*.46:0;
      if(!stage) {
        const lock=el.querySelector('.lock').getBoundingClientRect();
        iconY=lock.top+lock.height/2-el.getBoundingClientRect().top;
      }
      canvas.width=w*ratio;canvas.height=h*ratio;ctx.setTransform(ratio,0,0,ratio,0,0);
      const light=!stage && document.documentElement.dataset.theme==='light';
      sprites=(light?['#332883','#542692','#301764']:['#ecf6ff','#c4bfff','#ffefdf']).map(sprite);
      ctx.globalCompositeOperation=light?'source-over':'lighter';
      seed=931;dots=[];
      const count=Math.floor(Math.min(1,w/1050)* (stage?2000:620))+(stage?620:190);
      for(let i=0;i<count;i++){
        const side=i%2 ? 1 : -1;
        const x=rnd()-.5, y=rnd()-.5;
        const col=Math.floor(rnd()*(w<650?6:15));
        const width=w<650?6:15;
        dots.push({x,y,side,col,bar:(col+.5)/width,level:rnd()-.5,jitter:rnd()-.5,offset:rnd()*6.28,amp:rnd(),glint:rnd()**5,free:rnd()<.18,tint:rnd()<.24?2:rnd()<.45?1:0});
      }
      draw(time);
    }
    function draw(t) {
      time=t;
      if(stage)player(t);
      ctx.clearRect(0,0,w,h);
      const extent=Math.min(w,1340);
      const spread=.5+.5*Math.cos(t*Math.PI/6);
      const amount=stage?ease((spread-.1)*1.6):ease((spread-.15)*1.7);
      const center=stage?h*.5:iconY;

      for(const d of dots) {
        const a=t*.55+d.offset, b=.5+.5*Math.sin(a*2.7);
        const alpha=(.32+.68*b)*(.38+.6*d.amp);
        const fx=w/2+extent*(d.x+.045*Math.cos(a)), fy=h*(.5+d.y+.062*Math.sin(a));
        const strength=.3+.68*(.5+.5*Math.cos(d.col*1.28+t*1.7+d.side*.85))**2;
        const px=w/2+d.side*(inner+d.bar*(extent*.485-inner))+d.jitter*(stage && w>640?7:2);
        const py=center+d.level*strength*h*.78+3*Math.sin(a);
        const mix=d.free?0:amount;
        const theta=d.offset+Math.sin(a)*.1, orbit=33+d.jitter*5;
        const x=fx+mix*((stage?px:w/2+orbit*Math.cos(theta))-fx);
        const y=fy+mix*((stage?py:center+orbit*Math.sin(theta))-fy);
        if(stage && Math.abs(x-w/2)<inner-5 && Math.abs(y-center)<inner*1.35)continue;
        const size=(5+d.glint*20)*(stage?1:.76)*(.85+.28*b);
        ctx.globalAlpha=alpha*clamp(Math.min(y,h-y)/(h*.14))*clamp((extent*.52-Math.abs(x-w/2))/(extent*.1))*(stage?1:.87);
        ctx.drawImage(sprites[d.tint],x-size/2,y-size/2,size,size);
      }
    }
    layout();
    new ResizeObserver(layout).observe(canvas);
    if(!stage)new MutationObserver(layout).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    timeline(el,draw);
  }
  field(q('.stage'),true);
  field(q('.closing'),false);
})();
