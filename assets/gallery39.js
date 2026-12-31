(()=>{
 const root=new URL('pod37/',document.currentScript.src)
 const asset=(key,thumb=false)=>new URL(key+(thumb?'-sm':'')+'.webp?v=41',root).href
 const names=['Classic','Reimagined','Contemporary']
 function bind(key,change){
  const buttons=document.querySelectorAll('[data-'+key+']')
  for(const button of buttons)button.onclick=()=>{
   buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
   change(Number(button.dataset[key]),button.textContent)
  }
 }
 bind('layout36',(i,title)=>{
   const key='Duo-Inside-Landscape-'+names[i]+(i===2?'-Home':'-Library')
   const images=document.querySelectorAll('#library .wide img:not(.frame)')
   images.forEach(img=>img.src=asset(key+(img.classList.contains('inside-dark')?'-dark':'-light')))
   images[0].alt='Open Pod · '+title
 })
 bind('art36',(i,title)=>{
   const img=document.querySelector('#now-playing img')
   img.src=asset('case-Duo-Inside-Portrait-'+names[i]+'-Player')
   img.alt=title+' · '+names[i]
   img.parentElement.dataset.song=i
 })
 const section=document.querySelector('#screenshots'), tray=section.querySelector('.tray36')
 const count=section.querySelector('output'),arrows=section.querySelectorAll('[data-step36]')
 const viewer=document.createElement('dialog')
 viewer.className='viewer36'
 const labels=['.prev','.next','.dismiss'].map(sel=>document.querySelector('.viewer '+sel).ariaLabel)
 viewer.innerHTML='<img><div dir="ltr"><button>‹</button><span aria-live="polite"></span><button>›</button><button>×</button></div>'
 viewer.setAttribute('aria-label',section.querySelector('h2').textContent)
 document.body.append(viewer)
 const buttons=viewer.querySelectorAll('button')
 buttons.forEach((b,i)=>b.setAttribute('aria-label',labels[i]))
 let items=[],at=0
 const caption=key=>key.replace(/^story-/,'').replace(/-0\d-/,'-').replace(/^Air-/,'iPhone · ').replace(/^Duo-/,'iPhone Duo · ').replaceAll('-',' ')
 function open(n){
  at=(n+items.length)%items.length
  const key=items[at][0],img=viewer.querySelector('img')
  img.alt=caption(key)
  img.src=asset(key.startsWith("story-")?key:"case-"+key)
  viewer.querySelector('span').textContent=(at+1)+' / '+items.length+'   ·   '+img.alt
  if(!viewer.open)viewer.showModal()
 }
 buttons[0].onclick=()=>open(at-1)
 buttons[1].onclick=()=>open(at+1)
 buttons[2].onclick=()=>viewer.close()
 viewer.onclick=e=>{if(e.target===viewer)viewer.close()}
 viewer.onkeydown=e=>{
  if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();open(at+(e.key==='ArrowRight'?1:-1))}
 }
 let start
 viewer.ontouchstart=e=>{start=e.touches.length===1?e.touches[0].clientX:null}
 viewer.ontouchend=e=>{
  if(start==null||e.touches.length)return
  const delta=e.changedTouches[0].clientX-start
  if(Math.abs(delta)>65)open(at+(delta>0?-1:1))
 }
 function update(){
  arrows[0].disabled=tray.scrollLeft<2
  arrows[1].disabled=tray.scrollLeft+tray.clientWidth>=tray.scrollWidth-2
 }
 arrows.forEach(b=>b.onclick=()=>{
  const delta=Number(b.dataset.step36),edge=tray.getBoundingClientRect().left
  const offsets=[...tray.children].map(c=>c.getBoundingClientRect().left-edge)
  const target=delta>0?offsets.find(x=>x>2):offsets.reverse().find(x=>x< -2)
  if(target!=null)tray.scrollBy({left:target,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
 })
 tray.onscroll=update
 new ResizeObserver(update).observe(tray)
 const tabs=section.querySelectorAll('button[data-group]')
 for(const tab of tabs)tab.onclick=()=>{
  tabs.forEach(b=>b.setAttribute('aria-pressed',String(b===tab)))
  items=window.podImages.filter(([key])=>key.startsWith(tab.dataset.group+'-'))
  items.sort(([a,w,h],[b,x,y])=>Number(w>h)-Number(x>y) ||
    (tab.dataset.group==='story'?a.match(/-0(\d)-/)[1]-b.match(/-0(\d)-/)[1]:0))
  if(tab.dataset.group==='story')delete tray.dataset.camera;else tray.dataset.camera=tab.dataset.group
  tray.replaceChildren(...items.map(([key,w,h],i)=>{
    const card=document.createElement('button'),img=new Image(),label=document.createElement('span')
    img.loading='lazy';img.alt='';img.src=asset(key,true);img.width=w;img.height=h
    label.textContent=caption(key)
    card.style.setProperty('--shot-ratio',w/h);card.append(img,label);card.onclick=()=>open(i)
    return card
  }))
  tray.scrollLeft=0;count.textContent=items.length;update()
 }
 tabs[0].click()
 const motion=document.querySelector('#demo .motion-key')
 document.querySelector('#demo .trybar').append(motion)
})()
