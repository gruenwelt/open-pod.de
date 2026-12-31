(() => {
  const root = document.documentElement;
  const one = (selector, scope = document) => scope.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const system = matchMedia('(prefers-color-scheme: light)');
  const picker = one('select[name=theme]');
  const toggle = one('.appearance');
  const menu = one('.burger');
  const key = 'openpod-theme';
  let preference = 'dark';
  try { preference = localStorage.getItem(key) || preference; } catch {}
  function theme(value, save = true) {
    preference = ['system','light','dark'].includes(value) ? value : 'dark';
    picker.value = preference;
    root.dataset.theme = preference === 'system' ? (system.matches ? 'light' : 'dark') : preference;
    toggle.setAttribute('aria-label',picker.parentElement.firstChild.textContent.trim()+' · '+picker.options[root.dataset.theme==='dark'?1:2].textContent);
    const color = getComputedStyle(root).getPropertyValue('--bg').trim();
    all('meta[name=theme-color]').forEach(meta => meta.content = color);
    if (save) try { localStorage.setItem(key, preference); } catch {}
  }
  theme(preference, false);
  toggle.hidden = picker.parentElement.hidden = menu.hidden = false;
  toggle.onclick = () => theme(root.dataset.theme === 'light' ? 'dark' : 'light');
  picker.onchange = () => theme(picker.value);
  system.addEventListener('change', () => { if (preference === 'system') theme('system',false); });
  function expand(show) { menu.setAttribute('aria-expanded',String(show)); }
  menu.onclick = () => expand(menu.getAttribute('aria-expanded') !== 'true');
  document.addEventListener('click', event => { if (!menu.contains(event.target)) expand(false); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      expand(false); menu.focus();
    }
  });
  const rail = one('.rail');
  if (!rail) return;
  const cards = all('.card');
  const prev = one('.highlights .prev');
  const next = one('.highlights .next');
  prev.parentElement.hidden = false;
  function update() {
    prev.disabled = rail.scrollLeft <= 2;
    next.disabled = rail.scrollLeft >= rail.scrollWidth - rail.clientWidth - 2;
  }
  function scroll(direction) {
    const step = cards[1].offsetLeft - cards[0].offsetLeft;
    rail.scrollBy({left: direction*step, behavior: reduce.matches ? 'instant' : 'smooth'});
  }
  prev.onclick = () => scroll(-1);
  next.onclick = () => scroll(1);
  rail.onscroll = update;
  new ResizeObserver(update).observe(rail);
  update();

  const dialog = one('dialog');
  const shot = one('.focus-shot');
  let selected = 0;
  function show(index) {
    selected = (index + cards.length) % cards.length;
    const card = cards[selected];
    const copy = one('.device',card).cloneNode(true);
    copy.querySelectorAll('img').forEach(image => image.loading = 'eager');
    shot.replaceChildren(copy);
    one('#caption').textContent = one('h3',card).textContent;
    if (!dialog.open) dialog.showModal();
  }
  all('[data-zoom]').forEach(button => {
    button.hidden = false;
    button.onclick = () => show(Number(button.dataset.zoom));
  });
  one('.dismiss').onclick = () => dialog.close();
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  one('.viewer .next').onclick = () => show(selected + 1);
  one('.viewer .prev').onclick = () => show(selected - 1);
  dialog.onkeydown = event => {
    if (event.key === 'ArrowLeft') show(selected - 1);
    if (event.key === 'ArrowRight') show(selected + 1);
  };
  const looks = all('button[data-look]');
  looks.forEach(button => {
    button.parentElement.hidden = false;
    button.onclick = () => {
      document.body.dataset.look = button.dataset.look;
      looks.forEach(other => other.setAttribute('aria-pressed',String(other.dataset.look === button.dataset.look)));
    };
  });

  // One ribbon of offset curves. Pause drawing off screen and on hidden tabs.
  const canvas = one('.visual canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let width, height, ink, frame, last = 0, visible = false;
  function size() {
    width = canvas.clientWidth; height = canvas.clientHeight;
    const scale = Math.min(1.75, window.devicePixelRatio || 1);
    canvas.width = width*scale; canvas.height = height*scale;
    ctx.setTransform(scale,0,0,scale,0,0);
    ink = ctx.createLinearGradient(0,0,width,0);
    ['#6481ff','#708eff','#ad85ff','#965aff','#ed91ce'].forEach((color,i) => ink.addColorStop(i/4,color));
    draw(0);
  }
  function draw(t) {
    ctx.clearRect(0,0,width,height);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.05;
    for (let i=0; i<35; i++) {
      const n = i/34;
      ctx.globalAlpha = .23 + .51*Math.pow(n,2);
      const drift = Math.sin(t + n*1.6)*.045;
      ctx.beginPath();
      ctx.moveTo(0,height*(.57 + .09*n));
      ctx.bezierCurveTo(width*.16,height*(.88-.53*n),width*.23,height*(-.14+1.16*n+drift),width*.35,height*(.5+drift));
      ctx.bezierCurveTo(width*.49,height*(.95-.64*n),width*.53,height*(.09+.72*n),width*.665,height*(.48-drift));
      ctx.bezierCurveTo(width*.79,height*(1.07-1.23*n+drift),width*.83,height*(-.12+1.10*n),width,height*.44);
      ctx.stroke();
    }
  }
  function animate(now) {
    if (now-last > 40) { draw(now/1850); last=now; }
    frame = requestAnimationFrame(animate);
  }
  function motion() {
    cancelAnimationFrame(frame);
    if (reduce.matches) draw(0);
    else if (visible && !document.hidden) frame = requestAnimationFrame(animate);
  }
  size();
  new ResizeObserver(size).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; motion(); }).observe(canvas);
  reduce.addEventListener('change',motion);
  document.addEventListener('visibilitychange',motion);
})();
