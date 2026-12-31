(() => {
  const demo = document.querySelector('.demo');
  if (!demo) return;
  const lcd = demo.querySelector('.lcd'), wheel = demo.querySelector('.wheel');
  const use = document.querySelector('.trybar .use'), touch = demo.querySelector('.touch');
  const hlsSource = new URL('hls.light.min.js', document.currentScript.src);
  const audio = new Audio();
  audio.preload = 'none';
  audio.volume = .7;
  const esc = text => String(text).replace(/[&<>"']/g, c => '&#'+c.charCodeAt(0)+';');
  const time = s => Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
  const clamp = (n, max) => Math.min(max, Math.max(0, n));
  let songs = [], stations = [], queue = [], favorites = new Set();
  let active = false, stack = [], current, status = '', hls, request = 0, timeout;
  let volumeTimer, volumeVisible = false, lastFrame = '', guideTime = 0;
  let loading = true, failed = false;
  const page = () => stack.at(-1);
  const row = (title, action) => ({title, action});
  const moveTo = (title, getRows, kind='menu') => () => {
    stack.push({title,getRows,kind,index:0,query:''});
    render();
  };
  const tracks = list => list.map(item => row(item.title, () => play(item,list)));
  const unique = key => [...new Set(songs.map(s=>s[key]))].map(value =>
    row(value, moveTo(value,()=>tracks(songs.filter(s=>s[key]===value)))));
  const browse = () => [
    row('Artists',moveTo('Artists',()=>unique('artist'))),
    row('Albums',moveTo('Albums',()=>unique('album'))),
    row('Songs',moveTo('Songs',()=>tracks(songs))),
    row('Genres',moveTo('Genres',()=>unique('genre'))),
    row('Shuffle',()=>{if(songs.length) play(songs[Math.floor(Math.random()*songs.length)],songs)})
  ];
  const nowPlaying = () => {
    if(!current) return moveTo('Songs',()=>tracks(songs))();
    if(page()?.kind!=='playing') moveTo('Now playing',null,'playing')();
    else render();
  };
  const menu = () => [
    row('Playlists',moveTo('Playlists',()=>[row('Open Pod Sessions',moveTo('Sessions',()=>tracks(songs)))])),
    row('Browse',moveTo('Browse',browse)),
    row('Favorites',moveTo('Favorites',()=>tracks([...favorites]))),
    row('Radio',moveTo('Radio',()=>tracks(stations))),
    row('Search',moveTo('Search',()=>tracks([...songs,...stations].filter(item=>
      [item.title,item.artist,item.genre,item.album].join(' ').toLowerCase().includes(page().query.toLowerCase()))),'search')),
    row('Now playing',nowPlaying),
    row('Settings',moveTo('Settings',()=>[
      row('Volume',moveTo('Volume',null,'volume')),
      row('About',moveTo('Open Pod',null,'about'))
    ]))
  ];
  // The cover and interior use a single audio element and one library.
  const shell=document.createElement('div');
  shell.id='demo-duo';
  shell.className='play-device';
  demo.before(shell);
  shell.append(demo);
  const duo=window.mountOpenPodDuo(shell);
  const library=duo.flat;
  shell.setAttribute('role','group');shell.setAttribute('aria-label','Open Pod · iPhone Duo');
  const chooser=document.createElement('div');
  chooser.className='display-picker';
  chooser.setAttribute('role','group');
  chooser.setAttribute('aria-label','iPhone Duo');
  const title=document.querySelector('#wheel-title'), description=title.nextElementSibling;
  const captions=[[title.textContent,description.textContent],
    [document.querySelector('#library h2').textContent,document.querySelector('#library .intro').textContent]];
  let isInside=false, source='Navidrome', query='', field='', ascending=true, artist='', album='';
  let visible=[], recent=[], counts=new Map(), repeat=false, shuffle=false, guideItem=null;
  const sources=['Navidrome','Radio','Play Queue','Favorites','Recently Played','Most Played'];
  const glyphs=['♫','◉','☷','♥','◷','▥'];
  const controls=['closed','open'].map((pose,i)=>{
    const original=document.querySelector('.duo-tools [data-angle="'+pose+'"]');
    const key=original.cloneNode(true);
    key.removeAttribute('data-angle');key.dataset.display=pose;
    key.setAttribute('aria-controls',shell.id);
    key.append(document.createTextNode(original.title));
    chooser.append(key);
    key.onclick=()=>{
      const resume=!active;
      if(active && !!i===isInside)return;
      enter(resume);
      if(i && !isInside){
        const p=page();
        source=p.title==='Radio'||(p.kind==='playing'&&current?.streamUrl)?'Radio':p.title==='Favorites'?'Favorites':'Navidrome';
        query=p.query||'';artist=album=field='';
        library.querySelector('input[type=search]').value=query;
      }
      if(!i && current)nowPlaying();
      if(!i && !current && isInside){
        reset();
        if(source==='Radio'||source==='Favorites')menu().find(item=>item.title===source).action();
        else render();
      }
      drawLibrary();
      showSide(!!i);
      duo.change(!!i);
    };
    return key;
  });
  document.querySelector('.trybar').before(chooser);
  function showSide(open){
    if(open!==isInside){
      isInside=open;
      title.textContent=captions[+open][0];
      description.textContent=captions[+open][1];
    }
    for(const [index,key] of controls.entries())key.setAttribute('aria-pressed',String(index===+open));
  }
  showSide(false);
  const icon=path=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="'+path+'"/></svg>';
  const pauseIcon=icon('M5 4h5v16H5zM14 4h5v16h-5z');
  const playIcon=icon('M6 3l15 9-15 9z');
  const skipIcon=icon('M2 5l10 7V5l10 7-10 7v-7L2 19z');
  library.innerHTML=`
    <div class="music-head">
      <div class="transport">
        <div><button aria-label="Previous" data-cmd="previous">${skipIcon}</button>
        <button aria-label="Play or pause" data-cmd="toggle">${playIcon}</button>
        <button aria-label="Next" data-cmd="forward">${skipIcon}</button></div>
        <input aria-label="Volume" type="range" min="0" max="100" data-level value="70">
      </div>
      <div class="readout"><strong>Open Pod</strong><span>Open Pod Sessions</span>
      <input type="range" min="0" max="24" value="0" aria-label="Playback position" data-position></div>
      <label class="find"><span>⌕</span><input type="search" placeholder="Search" aria-label="Search library"></label>
    </div>
    <div class="library-grid">
      <div class="sources" data-scroll="sources"><div class="strip">Source</div>${sources.map((s,i)=>
        (i===3?'<div class="playlist-label">PLAYLISTS</div>':'')+'<button data-source="'+i+'"><i>'+glyphs[i]+'</i><span>'+s+'</span></button>').join('')}</div>
      <div class="catalog"><div class="browsers"></div><div class="music-table"><div class="columns"></div>
      <div class="entries" data-scroll="entries"></div></div></div>
    </div>
    <div class="library-foot">
      <button data-cmd="shuffle" aria-label="Shuffle" title="Shuffle">${icon('M3 5h4c4 0 7 12 10 12h1v-3l5 4-5 4v-3h-1C12 19 10 7 7 7H3zm0 12h4q1 0 3-3l1 2q-2 3-4 3H3zM13 8q2-3 4-3h1V2l5 4-5 4V7h-1q-1 0-3 3z')}</button>
      <button data-cmd="repeat" aria-label="Repeat" title="Repeat">${icon('M16 1l5 4-5 4V6H7Q4 6 4 9v4H2V9q0-5 5-5h9zM8 23l-5-4 5-4v3h9q3 0 3-3v-4h2v4q0 5-5 5H8z')}</button>
      <span></span><b>Open Pod</b></div>`;
  const inner=sel=>library.querySelector(sel);
  const setTime=(item,sec)=>{
    const seek=inner('[data-position]');
    if(!item||item.streamUrl||seek.matches(':active'))return;
    seek.max=item.duration;seek.value=sec;
    if(!active||!status)inner('.readout span').textContent=time(sec)+' / '+time(item.duration);
  };
  function updateDeck(){
    const item=active?current:guideItem;
    const running=active?!audio.paused:!!item;
    inner('[data-cmd=toggle]').innerHTML=running?pauseIcon:playIcon;
    inner('.readout strong').textContent=item?.title||'Open Pod';
    inner('.readout span').textContent=status||(item?.streamUrl?'Live radio':'Open Pod Sessions');
    inner('[data-position]').hidden=!item||!!item.streamUrl;
    inner('[data-level]').value=Math.round(audio.volume*100);
    setTime(item,active?audio.currentTime:Math.max(0,guideTime%20-7.85));
    for(const key of ['shuffle','repeat'])inner('[data-cmd='+key+']').setAttribute('aria-pressed',String(key==='repeat'?repeat:shuffle));
  }
  function drawLibrary(){
    updateDeck();
    const item=active?current:guideItem;
    const radio=source==='Radio';
    const data=[songs,stations,queue,[...favorites],recent,[...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a))][sources.indexOf(source)]||[];
    for(const key of library.querySelectorAll('[data-source]'))key.setAttribute('aria-pressed',String(sources[+key.dataset.source]===source));
    const filters=inner('.browsers');
    filters.hidden=source!=='Navidrome';
    if(!filters.hidden){
      filters.innerHTML=['artist','album'].map((key,i)=>{
        const choice=i?album:artist;
        const values=[...new Set(songs.filter(s=>!i||!artist||s.artist===artist).map(s=>s[key]))];
        return '<div><div class="strip">'+(i?'Album':'Artist')+'</div>'+['',...values].map(v=>'<button data-filter="'+key+'" data-value="'+esc(v)+'" aria-pressed="'+(choice===v)+'">'+esc(v||'All')+'</button>').join('')+'</div>';
      }).join('');
    }
    visible=data.filter(s=>(filters.hidden||((!artist||artist===s.artist)&&(!album||album===s.album)))&&
      [s.title,s.artist,s.album,s.genre,s.name].join(' ').toLowerCase().includes(query.toLowerCase()));
    if(field)visible.sort((a,b)=>(ascending?1:-1)*String(a[field]||'').localeCompare(String(b[field]||''),undefined,{numeric:true}));
    const table=inner('.music-table');
    table.classList.toggle('radio-list',radio);
    const cols=radio?[['title','Station'],['genre','Format']]:[['title','Song'],['duration','Time'],['artist','Artist'],['album','Album'],['genre','Genre']];
    inner('.columns').innerHTML=cols.map(([name,label])=>'<button data-sort="'+name+'">'+label+(field===name?(ascending?' ↑':' ↓'):'')+'</button>').join('')+'<span>♡</span>';
    inner('.entries').innerHTML=visible.map((song,i)=>{
      const genre=song.name?.match(/\[(.+)\]/)?.[1]||song.genre||'';
      const cells=radio?[song.title,genre]:[song.title,song.streamUrl?'Live':time(song.duration),song.artist,song.album,genre];
      return '<div class="entry" data-selected="'+(song===item)+'"><button class="song-row" data-track="'+i+'" title="'+esc(song.title)+'">'+cells.map(v=>'<span>'+esc(v||'')+'</span>').join('')+'</button>'+
        '<button class="save" aria-label="Favorite '+esc(song.title)+'" aria-pressed="'+favorites.has(song)+'" data-save="'+i+'">'+(favorites.has(song)?'♥':'♡')+'</button></div>';
    }).join('')||'<div class="empty">'+(loading?'Loading…':failed?'<button data-cmd="retry">Offline · Retry</button>':query?'No matches':source==='Favorites'?'Tap ♡ to save a favorite.':'Choose a song or radio station.')+'</div>';
    inner('.library-foot span').textContent=visible.length+(radio?' stations':visible.some(x=>x.streamUrl)?' items':(visible.length===1?' song':' songs')+' · '+time(visible.reduce((sum,s)=>sum+s.duration,0))+' total time');
  }
  function nextFrom(list){
    if(!list.length)return;
    const copy=list.slice();
    if(shuffle)for(let i=copy.length-1;i>0;i--){
      const r=Math.floor(Math.random()*(i+1));[copy[i],copy[r]]=[copy[r],copy[i]];
    }
    return copy;
  }
  library.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button)return;
    const {source:index,filter,value,sort,track,save,cmd}=button.dataset;
    const clicked=visible[+(track??save)];
    enter(true);
    if(index!==undefined){
      source=sources[+index];query=field=artist=album='';
      inner('.find input').value='';
    }else if(filter){
      if(filter==='artist'){artist=value;album=''}else album=value;
    }else if(sort){ascending=sort!==field||!ascending;field=sort}
    else if(save!==undefined&&clicked){
      if(favorites.has(clicked))favorites.delete(clicked);else favorites.add(clicked);
      render();
    }else if(track!==undefined&&clicked){
      if(clicked===current)toggle();else play(clicked,nextFrom(visible));
    }else if(cmd==='retry')load();
    else if(cmd==='toggle'&&!current&&visible.length){
      const list=nextFrom(visible);play(list[0],list);
    }else if(cmd==='shuffle')shuffle=!shuffle;
    else if(cmd==='repeat')repeat=!repeat;
    else if(cmd)press(cmd);
    if(index!==undefined||filter||sort)inner('.entries').scrollTop=0;
    drawLibrary();
  });
  library.addEventListener('input',e=>{
    enter(true);
    const f=e.target;
    if(f.type==='search'){
      query=f.value;inner('.entries').scrollTop=0;drawLibrary();
    }else if(f.hasAttribute('data-level'))audio.volume=f.value/100;
    else if(f.hasAttribute('data-position')&&current&&!current.streamUrl)audio.currentTime=+f.value;
  });
  library.addEventListener('focusin',e=>{if(e.target.type==='search'&&!active){enter(true);drawLibrary()}});
  library.addEventListener('keydown',e=>{
    if(e.target.tagName==='INPUT'||e.target.tagName==='BUTTON')return;
    if(e.key===' '){e.preventDefault();enter(true);toggle()}
  });
  drawLibrary();

  function reset() {stack=[{title:'Open Pod',getRows:menu,index:0,kind:'menu'}]}
  reset();
  async function getLibrary(name) {
    const response = await fetch('/listen/'+name);
    if(!response.ok) throw Error('Library unavailable');
    return (await response.json())['subsonic-response'];
  }
  async function load() {
    loading=true;
    const [album,radio] = await Promise.allSettled([getLibrary('tracks'),getLibrary('stations')]);
    songs = (album.value?.album?.song || []).filter(s=>Number.isInteger(s.track)).sort((a,b)=>a.track-b.track);
    stations = (radio.value?.internetRadioStations?.internetRadioStation || [])
      .filter(s=>/^https:\/\//i.test(s.streamUrl))
      .map(s=>({...s, title:s.name.replace('_',' · ').replace(/\s*\[.*$/,'')}));
    loading=false;
    failed=!songs.length||!stations.length;
    drawLibrary();
    lastFrame='';
    if(active) render(); else demo.showStep(guideTime);
  }
  function bar(title,icon='<i aria-hidden="true"></i>') {
    return '<div class="bar"><small>9:41</small><span>'+esc(title)+'</span>'+icon+'</div>';
  }
  function list(rows,index,empty) {
    if(!rows.length) return '<div class="notice">'+(loading?'Loading…':empty|| (failed?'<button data-retry>Offline · Retry</button>':'No results'))+'</div>';
    return rows.map(({title},i)=>'<button data-row="'+i+'" class="'+(index===i?'marked':'')+'"><span>'+esc(title)+'</span>›</button>').join('');
  }
  function reveal() {
    const selected = lcd.querySelector('.marked');
    if(!selected)return;
    const box = selected.parentElement;
    const y = selected.offsetTop - box.offsetTop;
    if(y<box.scrollTop)box.scrollTop=y;
    if(y+selected.offsetHeight>box.scrollTop+box.clientHeight)
      box.scrollTop=y+selected.offsetHeight-box.clientHeight;
  }
  function volume() {
    return '<small>Volume · '+Math.round(audio.volume*100)+'%</small><input type="range" min="0" max="100" value="'+Math.round(audio.volume*100)+'" aria-label="Volume" data-volume>';
  }
  function playing(item,guide=false) {
    const radio=!!item.streamUrl;
    const heart='<button data-heart aria-label="Favorite" aria-pressed="'+favorites.has(item)+'">'+(favorites.has(item)?'♥':'♡')+'</button>';
    const detail = radio?'Live radio':esc(item.artist);
    const info = !guide&&status ? esc(status) : detail;
    const position = guide?0:audio.currentTime;
    const seek = '<input aria-label="Seek" type="range" data-seek min="0" max="'+item.duration+'" value="'+position+'">';
    const transport = '<small class="time"><span>'+(guide||!audio.paused?'Ⅱ':'▶')+'</span> '+(radio?'Live':time(position)+' / '+time(item.duration))+'</small>';
    const link = radio && status && /^https:\/\//i.test(item.homePageUrl) ?
      '<a target="_blank" rel="noopener noreferrer" href="'+esc(item.homePageUrl)+'">Station website ↗</a>':'';
    lcd.innerHTML=bar('Now playing',heart)+'<div class="playing"><div class="art '+(radio?'radio':item.track===2?'sea':item.track===3?'city':'')+'"></div><strong>'+esc(item.title)+'</strong><small>'+info+'</small>'+
      (volumeVisible&&!guide?volume():((radio?link:seek)+transport))+'</div>';
  }
  function render() {
    const p=page();
    if(p.kind==='playing')return playing(current);
    if(p.kind==='volume'){lcd.innerHTML=bar(p.title)+'<div class="playing">'+volume()+'</div>';return}
    if(p.kind==='about'){lcd.innerHTML=bar(p.title)+'<div class="notice">Open Pod for iPhone Duo<br>Browser demo<br><br>'+songs.length+' songs · '+stations.length+' stations</div>';return}
    const rows=p.getRows();
    p.index=clamp(p.index,Math.max(0,rows.length-1));
    const search=p.kind==='search';
    const empty=p.title==='Favorites'?'Tap ♡ while listening to save a favorite.':'';
    if(search && lcd.querySelector('input[type=search]')) lcd.querySelector('.list').innerHTML=list(rows,p.index,empty);
    else lcd.innerHTML=bar(p.title)+(search?'<input type="search" aria-label="Search music and radio" placeholder="Songs and radio" value="'+esc(p.query)+'">':'')+'<div class="list">'+list(rows,p.index,empty)+'</div>';
    reveal();
    if(search && !p.query && !p.index)lcd.querySelector('input').focus({preventScroll:true});
  }
  function refresh() {if(active&&page().kind==='playing') render();if(active) updateDeck()}
  function stop(){
    ++request;
    clearTimeout(timeout); clearTimeout(volumeTimer);
    volumeVisible=false; status='';
    current=null; queue=[];
    hls?.destroy(); hls=null;
    audio.pause();audio.removeAttribute('src');audio.load();
  }
  function unavailable(id) {
    if(id!==request||!current) return;
    clearTimeout(timeout);
    status='Unavailable · Try next';
    refresh();
  }
  async function play(item,items) {
    if(!item)return;
    stop();
    current=item;queue=items;
    recent=[item,...recent.filter(x=>x!==item)];
    counts.set(item,(counts.get(item)||0)+1);
    const id=request;
    status='Connecting…';
    drawLibrary();
    nowPlaying();
    timeout=setTimeout(()=>unavailable(id),14000);
    try {
      if(/\.m3u8(?:$|\?)/i.test(item.streamUrl)&&!audio.canPlayType('application/vnd.apple.mpegurl')){
        if(!window.Hls) await new Promise((resolve,reject)=>{
          const script=document.createElement('script');
          script.onload=resolve;script.onerror=reject;script.src=hlsSource;document.head.append(script);
        });
        if(id!==request)return;
        if(!window.Hls?.isSupported())throw Error('HLS unsupported');
        hls=new window.Hls({maxBufferLength:15});
        hls.on(window.Hls.Events.ERROR,(_,data)=>{if(data.fatal)unavailable(id)});
        hls.loadSource(item.streamUrl);
        hls.attachMedia(audio);
      } else audio.src=item.streamUrl||'/listen/track/'+item.track;
      await audio.play();
    } catch (e) {
      if(e.name!=='AbortError')unavailable(id);
    }
  }
  function skip(delta) {
    if(!current&&isInside&&visible.length)return play(visible[delta>0?0:visible.length-1],visible);
    if(!current)return play(songs[0],songs);
    if(shuffle&&queue.length>1&&delta>0){
      const other=queue.filter(x=>x!==current);
      return play(other[Math.floor(Math.random()*other.length)],queue);
    }
    play(queue[(queue.indexOf(current)+delta+queue.length)%queue.length],queue);
  }
  function toggle() {
    if(!current&&page().title==='Songs')return play(songs[page().index],songs);
    if(!current)return play(songs[0],songs);
    if(status.startsWith('Unavailable'))return play(current,queue);
    if(audio.paused){
      const id=request;
      audio.play().catch(()=>unavailable(id));
    }else audio.pause();
  }
  audio.onplaying=()=>{clearTimeout(timeout);status='';refresh()};
  audio.onpause=()=>{if(audio.paused&&current){clearTimeout(timeout);status='Paused';refresh()}};
  audio.onerror=()=>{if(audio.hasAttribute('src'))unavailable(request)};
  audio.onended=()=>{if(current&&!current.streamUrl&&(queue.indexOf(current)<queue.length-1||repeat))skip(1);else refresh()};
  audio.ontimeupdate=()=>{
    if(active && isInside)setTime(current,audio.currentTime);
    if(!active||!current||current.streamUrl||page().kind!=='playing')return;
    const input=lcd.querySelector('[data-seek]');
    if(!input||input.matches(':active'))return;
    input.value=audio.currentTime;
    lcd.querySelector('.time').textContent=(audio.paused?'▶ ':'Ⅱ ')+time(audio.currentTime)+' / '+time(current.duration);
  };
  function enter(resume=false) {
    if(active)return;
    active=true;
    if(isInside||shell.dataset.posture==='moving')duo.change(isInside);
    guideItem=null;
    updateDeck();
    demo.classList.add('interactive');
    use.textContent=use.dataset.watch;
    wheel.querySelector('.pressed')?.classList.remove('pressed');
    // When the user takes over mid-tour, preserve the highlighted selection.
    if(resume===true && lastFrame){
      const [step,index]=lastFrame.split('-').map(Number);
      page().index=step?1:index;
      if(step>0){
        stack.push({title:'Browse',kind:'menu',getRows:browse,index:step>1?2:index});
        if(step>1)stack.push({title:'Songs',kind:'menu',getRows:()=>tracks(songs),index});
      }
    }
    render();
  }
  function watch() {
    active=false; stop();reset();
    query=field=artist=album='';source='Navidrome';guideItem=null;
    inner('.find input').value='';drawLibrary();
    demo.classList.remove('interactive');
    use.textContent=use.dataset.start;
    lastFrame='';demo.showStep(guideTime);
  }
  use.onclick=()=>{if(active)watch();else {enter();drawLibrary()}};
  document.querySelector('.try').addEventListener('click',()=>{enter();drawLibrary()});
  if(location.hash==='#demo')enter();
  function turn(delta) {
    enter(true);
    const p=page();
    if(p.kind==='playing'||p.kind==='volume'){
      audio.volume=clamp(audio.volume+delta*.05,1);
      volumeVisible=true;
      clearTimeout(volumeTimer);
      volumeTimer=setTimeout(()=>{volumeVisible=false;refresh()},1200);
    }else if(p.getRows)p.index+=delta;
    render();
  }
  function press(key) {
    enter(true);
    const p=page();
    if(key==='back'){ if(stack.length>1)stack.pop(); else if(current)return nowPlaying(); render() }
    if(key==='hub') {
      if(p.kind==='playing')toggle();
      else if(p.getRows)p.getRows()[p.index]?.action();
      else press('back');
    }
    if(key==='previous')skip(-1);
    if(key==='forward')skip(1);
    if(key==='toggle')toggle();
  }
  lcd.onclick=e=>{
    const button=e.target.closest('button');
    if(!button)return;
    if(button.hasAttribute('data-retry')){load();return}
    if(!active)enter(true);
    if(button.hasAttribute('data-heart') && !current){const item=songs[page().index];if(item)favorites.add(item);return}
    if(button.hasAttribute('data-heart') && current){
      if(favorites.has(current))favorites.delete(current);else favorites.add(current);
      render();
    }else if(button.hasAttribute('data-row')){
      page().index=Number(button.dataset.row);press('hub');
    }
  };
  lcd.oninput=e=>{
    if(e.target.type==='search'){page().query=e.target.value;page().index=0;render()}
    if(e.target.hasAttribute('data-volume')){
      audio.volume=e.target.value/100;
      e.target.previousElementSibling.textContent='Volume · '+e.target.value+'%';
    }
    if(e.target.hasAttribute('data-seek')&&current)audio.currentTime=+e.target.value;
  };
  demo.addEventListener('keydown',e=>{
    if(e.target.tagName==='INPUT'&&e.key!=='Escape'&&e.key!=='Enter')return;
    if(e.target.tagName==='BUTTON'&&(e.key===' '||e.key==='Enter')&&!wheel.contains(e.target))return;
    if(wheel.contains(e.target)&&e.target!==wheel&&e.key==='Enter')return;
    const action={ArrowUp:-1,ArrowDown:1,ArrowLeft:'previous',ArrowRight:'forward',Escape:'back',Enter:'hub',' ':'toggle'}[e.key];
    if(!action)return;
    e.preventDefault();
    if(typeof action==='number')turn(action);else press(action);
  });
  let drag, suppress=false, wheelTime=-Infinity;
  wheel.addEventListener('wheel',e=>{
    if(!active||e.ctrlKey)return;
    e.preventDefault();
    if(e.timeStamp-wheelTime>95){turn(Math.sign(e.deltaY));wheelTime=e.timeStamp}
  },{passive:false});
  function angle(e){
    const box=wheel.getBoundingClientRect();
    return Math.atan2(e.clientY-box.top-box.height/2,e.clientX-box.left-box.width/2);
  }
  wheel.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    enter(true);suppress=false;
    if(e.target.closest('button'))return;
    wheel.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,angle:angle(e),sum:0};
  };
  wheel.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const a=angle(e), diff=a-drag.angle;
    drag.angle=a;
    drag.sum+=Math.atan2(Math.sin(diff),Math.cos(diff));
    const steps=Math.trunc(drag.sum/.48);
    if(steps){turn(steps);drag.sum-=steps*.48;suppress=true}
  };
  wheel.onpointerup=wheel.onpointercancel=()=>{drag=null};
  wheel.onclick=e=>{
    const key=e.target.closest('button');
    if(key&&(!suppress||e.detail===0))press(key.classList[0]);
  };
  // The guided tour uses the same screens, selection and wheel geometry as the player.
  demo.showStep=seconds=>{
    guideTime=seconds;
    if(active)return;
    const t=seconds%20;
    const ease=x=>{x=clamp(x,1);return x*x*(3-2*x)};
    const open=ease((t-11.45)/.95)-ease((t-18.05)/.95);
    const next=t>=11&&t<19.1?songs[1]||null:null;
    if(next!==guideItem){
      guideItem=next;drawLibrary();
    }
    if(isInside!==(open>=.5))showSide(open>=.5);
    duo.guide(open);
    if(isInside&&guideItem)setTime(guideItem,t-7.85);
    const a=ease((t-.6)/1.1), b=ease((t-3.1)/1.6), c=ease((t-6.1)/1.1);
    const angle=-Math.PI*.78+.95*a+1.9*b+.95*c+2.48*ease((t-9)/2.3);
    const click=[2.35,5.25,7.85,19.55].find(x=>Math.abs(t-x)<.21);
    touch.style.left=(50+21.08*Math.cos(angle))+'%';
    touch.style.top=(70.4+14.5*Math.sin(angle))+'%';
    touch.style.opacity=t>11.45&&t<19?'0':click?'.28':'1';
    wheel.querySelector('.hub').classList.toggle('pressed',!!click&&click!==19.55);
    wheel.querySelector('.back').classList.toggle('pressed',click===19.55);
    const step=t<2.35?0:t<5.25?1:t<7.85||songs.length<2?2:3;
    const index=[Math.round(a),Math.round(2*b),Math.round(c),1][step];
    const frame=step+'-'+index;
    if(frame!==lastFrame){
      lastFrame=frame;demo.dataset.step=String(Math.min(step,2));
      if(step===3)playing(songs[1],true);
      else {
        const rows=[menu(),browse(),tracks(songs)][step];
        lcd.innerHTML=bar(['Open Pod','Browse','Songs'][step])+'<div class="list">'+list(rows,index)+'</div>';
      }
    }
    if(step===3){
      const elapsed=t-7.85;
      lcd.querySelector('input').value=elapsed;
      lcd.querySelector('.time').textContent=(t>=9&&t<11.7)?'Volume · '+Math.round(40+35*ease((t-9)/2.3))+'%':'Ⅱ '+time(elapsed)+' / '+time(songs[1].duration);
    }
  };
  demo.showStep(0);
  load();
})();
