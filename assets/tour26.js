(() => {
  const demo = document.querySelector('.demo');
  if (!demo) return;
  const lcd = demo.querySelector('.lcd'), wheel = demo.querySelector('.wheel');
  const use = document.querySelector('.trybar .use'), touch = demo.querySelector('.touch');
  let immersive=false, regular=false;
  const phoneCaption=document.querySelector('.device-note')?.textContent || '';
  const audio = new Audio();
  audio.preload = 'auto';
  audio.setAttribute('playsinline','');
  audio.hidden=true;
  document.body.append(audio);
  audio.volume = .7;
  const esc = text => String(text).replace(/[&<>"']/g, c => '&#'+c.charCodeAt(0)+';');
  const time = s => Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
  const clamp = (n, max) => Math.min(max, Math.max(0, n));
  let songs = [], stations = [], queue = [], favorites = new Set();
  let active = false, stack = [], current, status = '', hls, request = 0, timeout;
  let volumeTimer, volumeVisible = false, lastFrame = '', guideTime = 0;
  let loading = true, failed = false;
  // The cover and inner guide share a clock, including the two five-second seeks.
  const coverEnd=20.65, insideStart=coverEnd+.99, tourEnd=coverEnd+8.55;
  const volumeStart=12.7, volumeStop=15.3;
  const volumeStep=.05, wheelStep=.26, volumeTimeout=1500;
  const forwardAt=8.85, previousAt=11.05, holdLength=1.1;
  // Stretch the approach to each long-press action only in the guided tour.
  // Live controls keep their normal timing. All subsequent cues use the same
  // clock, including volume, the fold prompt and the interior sequence.
  const extraHold=.8;
  const guideHolds=[[forwardAt,.45],[previousAt,.45],[17.53,.72],[insideStart+.86,.8]];
  const coverDuration=coverEnd+3*extraHold, insideOffset=insideStart+3*extraHold;
  function guideClock(seconds){
    let t=seconds%(tourEnd+guideHolds.length*extraHold);
    for(const [start,length] of guideHolds){
      if(t<start)break;
      if(t<start+length+extraHold)return start+(t-start)*length/(length+extraHold);
      t-=extraHold;
    }
    return t;
  }
  function guidePosition(t){
    // Use the same 450 ms hold threshold and 250 ms repeat as the real buttons.
    const ticks=start=>clamp(Math.floor((t-start-.45+1e-6)/.25)+1,3);
    return clamp(t-7.85+5*(ticks(forwardAt)-ticks(previousAt)),songs[1]?.duration||24);
  }
  const page = () => stack.at(-1);
  const row = (title, action) => ({title, action});
  const moveTo = (title, getRows, kind='menu') => () => {
    stack.push({title,getRows,kind,index:0,query:''});
    render();
  };
  const tracks = list => list.map(item => ({...row(item.title, () => play(item,list)),item}));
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
    row('Playlists',moveTo('Playlists',()=>[row('Open Pod Sessions',moveTo('Sessions',()=>tracks(songs))), ...lists.map(l=>row(l.title,moveTo(l.title,()=>tracks(l.items))))])),
    row('Browse',moveTo('Browse',browse)),
    row('Favorites',moveTo('Favorites',()=>tracks([...favorites]))),
    row('Radio',()=>{country='';moveTo('Radio',directory)()}),
    row('Search',moveTo('Search',()=>tracks([...songs,...stations].filter(item=>
      [item.title,item.artist,item.genre,item.album].join(' ').toLowerCase().includes(page().query.toLowerCase()))),'search')),
    row('Now playing',nowPlaying),
    row('AirPlay',()=>{
      if(audio.webkitShowPlaybackTargetPicker&&current)audio.webkitShowPlaybackTargetPicker();
      else if(audio.remote&&current)audio.remote.prompt().catch(()=>{});
      else moveTo('AirPlay',()=>[row(T('Tap the AirPlay icon to choose a speaker.'),()=>press('back'))])();
    }),
    row('Settings',moveTo('Settings',()=>[
      row('Done',()=>press('back')),
      row(window.podFinish?.title||'Skins',()=>window.podFinish?.open()),
      row('Volume',moveTo('Volume',null,'volume')),
      row('About',moveTo('Open Pod',null,'about')),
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
  const sources=['Navidrome','Radio','Play Queue','Downloads','Recently Added','Favorites','Recently Played','Most Played'];

  const controls=['closed','open'].map((pose,i)=>{
    const original=document.querySelector('.duo-tools [data-angle="'+pose+'"]');
    const key=original.cloneNode(true);
    key.querySelector('.pose-label')?.remove();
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
        if(p.kind!=='country')country=p.title==='Radio'?'':country==='favorites'&&favorites.has(current)?country:current?.code||'';
        source=p.kind==='country'||p.title==='Radio'||(p.kind==='playing'&&current?.streamUrl)?'Radio':p.title==='Favorites'?'Favorites':'Navidrome';
        query=p.query||'';artist=album=field='';
        library.querySelector('input[type=search]').value=query;
      }
      if(!i){closePanel();zoom(false)}
      if(!i && source==='Radio' && (!current?.streamUrl||country==='favorites')){
        const code=country;reset();menu().find(item=>item.title==='Radio').action();
        if(code)directory().find(row=>row.title===region(code))?.action();
      }else if(!i && current)nowPlaying();
      if(!i && !current && isInside && source!=='Radio'){
        reset();
        if(source==='Radio'||source==='Favorites')menu().find(item=>item.title===source).action();
        else render();
      }
      drawLibrary();
      showSide(!!i);
      if(regular)duo.guide(i);else duo.change(!!i);
    };
    return key;
  });
  document.querySelector('#demo .stage').before(chooser);
  function showSide(open){
    if(open!==isInside){
      abortGesture();
      isInside=open;
      title.textContent=captions[+open][0];
      description.textContent=regular&&open&&phoneCaption?phoneCaption:captions[+open][1];
    }
    for(const [index,key] of controls.entries())key.setAttribute('aria-pressed',String(index===+open));
  }
  showSide(false);
  const icon=path=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="'+path+'"/></svg>';
  // Match the native 951 × 669 pt viewport. Both halves mirror this same view in motion.
  const glyph={
    previous:'M12 5 2 12l10 7V5m10 0-10 7 10 7z',forward:'M2 5l10 7V5l10 7-10 7v-7L2 19z',
    pause:'M5 4h5v16H5zM14 4h5v16h-5z',play:'M6 3l15 9-15 9z',
    speaker:'M2 9h4l5-5v16l-5-5H2z',sound:'M2 9h4l5-5v16l-5-5H2z M14 8a6 6 0 0 1 0 8l-1-1.6a4 4 0 0 0 0-4.8z M17 5a10 10 0 0 1 0 14l-1.3-1.4a8 8 0 0 0 0-11.2zM20 2a14 14 0 0 1 0 20l-1.4-1.5a12 12 0 0 0 0-17z',
    eye:'M0 12Q12 -4 24 12Q12 28 0 12M7.5 12a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    air:'M4 23l8-10 8 10zM9 14a4 4 0 1 1 6 0l-1.2-1.5a2 2 0 1 0-3.6 0zM6.5 17a8 8 0 1 1 11 0l-1.3-1.6a6 6 0 1 0-8.4 0zM4 20a11.5 11.5 0 1 1 16 0l-1.3-1.5a9.5 9.5 0 1 0-13.4 0z',
    search:'M10 2a8 8 0 1 0 4.8 14.4l6 6 1.6-1.6-6-6A8 8 0 0 0 10 2M4 10a6 6 0 1 1 12 0 6 6 0 1 1-12 0',
    refresh:'M12 3V0l5 4-5 4V5a7.5 7.5 0 1 0 7.5 7.5H21A9 9 0 1 1 12 3',
    shuffle:'M3 5h4c4 0 7 12 10 12h1v-3l5 4-5 4v-3h-1C12 19 10 7 7 7H3zm0 12h4q1 0 3-3l1 2q-2 3-4 3H3zM13 8q2-3 4-3h1V2l5 4-5 4V7h-1q-1 0-3 3z',
    repeat:'M16 1l5 4-5 4V6H7Q4 6 4 9v4H2V9q0-5 5-5h9zM8 23l-5-4 5-4v3h9q3 0 3-3v-4h2v4q0 5-5 5H8z',
    history:'M3 8a10 10 0 1 1 .1 9l1.8-1a8 8 0 1 0 .1-7h3l-4 5-4-5h3zM12 6h1.7v6l4 2.5-1 1.5L12 13z',
    queue:'M2 4h11v2H2zM2 9h11v2H2zM2 14h7v2H2zM15 5l7-2v4l-5 1v10a4 3.5 0 1 1-2-3z',
    gear:'M10 1h4l.6 2.9 2 .8 2.6-1.5 2.6 3-1.6 2.3.8 2 3 .6v3l-3 .5-.8 2 1.4 2.5-2.6 2.6-2.5-1.6-2 .9-.6 3H10l-.6-3-2-.9L5 21.7l-2.6-2.6 1.4-2.5-.8-2-3-.5v-3l3-.6.8-2-1.6-2.3 2.6-3 2.6 1.5 2-.8zM8.2 12.5a3.8 3.8 0 1 0 7.6 0 3.8 3.8 0 1 0-7.6 0',
    house:'M0 11 12 1l12 10-1.6 1.7-2.4-2v11H4v-11l-2.4 2zM12 10v6a2.5 2.2 0 1 0 1.5 2v-6l3-.7V9z',
    radio:'M12 8a3 3 0 0 1 1.2 5.7V22h-2.4v-8.3A3 3 0 0 1 12 8M7 6a7 7 0 0 0 0 10l1-1.5a5 5 0 0 1 0-7zM17 6a7 7 0 0 1 0 10l-1-1.5a5 5 0 0 0 0-7zM5 3a11 11 0 0 0 0 16l1-1.5a9 9 0 0 1 0-13zM19 3a11 11 0 0 1 0 16l-1-1.5a9 9 0 0 0 0-13z',
    pod:'M5 1h14v22H5zM7 3v9h10V3zM8 17a4 4 0 1 0 8 0 4 4 0 1 0-8 0M10 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    down:'M1 12a11 11 0 1 0 22 0 11 11 0 1 0-22 0M11 5v10l-4-4-1.5 1.5L12 19l6.5-6.5L17 11l-4 4V5z',
    spark:'M14 3l2 8 7 2-7 2-2 8-2-8-7-2 7-2zM5 0l1 4 4 1-4 1-1 4-1-4-4-1 4-1zM4 15l1 3 3 1-3 1-1 3-1-3-3-1 3-1z',
    heart:'M12 22 3 13C-5 5 6-2 12 6 18-2 29 5 21 13z',
    bars:'M1 13h4v9H1zM7 10h4v12H7zM13 6h4v16h-4zM19 2h4v20h-4z',
    expand:'M2 2h8v2H4v6H2zM22 2h-8v2h6v6h2zM2 22v-8h2v6h6v2zM22 22h-8v-2h6v-6h2z'
  };
  const pict=name=>icon(glyph[name]).replace('<path ','<path fill-rule="evenodd" ');
  const command=(name,title,shape=name)=>'<button data-cmd="'+name+'" title="'+title+'" aria-label="'+title+'">'+pict(shape)+'</button>';
  const inner=sel=>library.querySelector(sel);
  const lists=[],downloads=new Set(),played=new Map();
  let browsing=true, activePanel='', menuItem=null;
  library.innerHTML=`
    <div class="native-pane">
      <div class="pod-title"><svg aria-hidden="true" style="display:inline-block;width:11px;height:14px;vertical-align:-2px;margin-inline-end:4px" xmlns="http://www.w3.org/2000/svg" width="82" height="110" viewBox="0 -4 82 110" fill="none"><g stroke="currentColor" stroke-width="4.4" stroke-linecap="round"><path d="M10 3H57Q77 3 77 23V83Q77 103 57 103H10Q6 103 6 99V7Q6 3 10 3Z"/><path d="M1 10V96M81 33V46M36 -1H44M49 -1H57" stroke-width="2"/></g><circle cx="64" cy="16" r="3.5" fill="currentColor"/><g transform="translate(41.5 69.8) scale(.084)" stroke="currentColor" opacity=".8"><circle r="260" stroke-width="120"/><circle r="97" stroke-width="94"/></g></svg>Open Pod</div>
      <div class="music-head">
        <div class="transport">
          <div>${command('previous','Previous')}${command('toggle','Play or pause','play')}${command('forward','Next')}</div>
          <label>${pict('speaker')}<input aria-label="Volume" type="range" min="0" max="100" data-level value="70">${pict('sound')}</label>
        </div>
        <div class="readout"><strong></strong><span></span><small></small>
         <input type="range" min="0" max="24" value="0" aria-label="Playback position" data-position></div>
        <div class="right-tools">
          <label class="find">${pict('search')}<input type="search" aria-label="Search library"></label>
          ${command('browse','Browse','eye')}${command('air','Audio output','air')}
        </div>
      </div>
      <div class="library-grid">
        <div class="sources"><div class="strip">Source</div><div class="source-list" data-scroll="sources"></div></div>
        <div class="catalog"><div class="browsers"></div><div class="music-table"><div class="columns"></div>
          <div class="entries" data-scroll="entries"></div></div></div>
      </div>
      <div class="library-foot">
        ${command('refresh','Refresh')}${command('shuffle','Shuffle')}${command('repeat','Repeat queue')}
        <span></span>
        ${command('history','Recently played')}${command('queue','Play queue')}${command('settings','Settings','gear')}
      </div>
      <div class="pod-panel" hidden></div>
    </div>`;
  const stats=document.createElement('div');
  stats.className='stats';
  const count=inner('.library-foot span');
  count.before(stats);
  stats.append(inner('.pod-title'),count);
  library.addEventListener('change',event=>{
    const f=event.target;
    if(!f.matches('select[data-filter]'))return;
    enter(true);
    if(f.dataset.filter==='artist'){artist=f.value;album=''}else album=f.value;
    drawLibrary();
  });
  const sourceSymbols=['house','radio','pod','down','spark','heart','history','bars'];
  function drawSources(){
    const pos=inner('.source-list').scrollTop;
    inner('.source-list').innerHTML=[...sources,...lists.map(l=>l.title)].map((s,i)=>
      (i===4?'<div class="playlist-label">'+esc(T('Playlists').toLocaleUpperCase())+'<button data-cmd="new" aria-label="New playlist">+</button></div>':'')+
      '<button data-source="'+i+'" aria-pressed="'+(s===source)+'"><i>'+pict(sourceSymbols[i]||'queue')+'</i><span>'+esc(T(s))+'</span></button>').join('');
    inner('.source-list').scrollTop=pos;
  }
  function choose(name){
    source=name;country='';artist=album=query=field='';ascending=true;
    inner('.find input').value='';inner('.entries').scrollTop=0;
  }
  function setTime(item,sec){
    if(!item||item.streamUrl||inner('[data-position]').matches(':active'))return;
    const seek=inner('[data-position]');
    seek.max=item.duration;seek.value=sec;
    seek.style.setProperty('--level',100*sec/item.duration+'%');
    inner('.readout small').textContent=status&&status!=='Paused'?status:regular?time(sec)+' / '+time(item.duration):'Elapsed Time: '+time(sec);
  }
  function updateDeck(){
    const item=active?current:guideItem;
    const running=active?!audio.paused:!!item;
    inner('[data-cmd=toggle]').innerHTML=pict(running?'pause':'play');
    inner('.readout').classList.toggle('idle',!item);
    inner('.readout strong').textContent=item?.name||item?.title||'♫';
    inner('.readout span').textContent=item&&!item.streamUrl?(regular?item.artist:[item.artist,item.album].filter(Boolean).join(' — ')):'';
    inner('.readout small').textContent=item?.streamUrl?status||T('Live radio'):'';
    if(item?.streamUrl&&status.startsWith('Unavailable'))inner('.readout small').innerHTML='<button data-retry-radio>'+esc(T('Try again'))+'</button>';
    inner('[data-position]').hidden=!item||!!item.streamUrl;
    inner('[data-level]').value=Math.round(audio.volume*100);
    inner('[data-level]').style.setProperty('--level',audio.volume*100+'%');
    setTime(item,active?audio.currentTime:guidePosition(guideClock(guideTime)));
    for(const [key,value] of Object.entries({repeat,shuffle,browse:browsing,history:source==='Recently Played',queue:source==='Play Queue'}))
      inner('[data-cmd='+key+']').setAttribute('aria-pressed',String(value));
  }
  const lastPlayed=s=>played.has(s)?new Date(played.get(s)).toLocaleString('en',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'}):'—';
  function drawLibrary(){
    updateDeck();drawSources();
    const item=active?current:guideItem;
    const radio=source==='Radio';
    const history=source==='Recently Played';
    const data=[songs,stations,queue,[...downloads],songs.slice().reverse(),[...favorites],recent,[...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a))][sources.indexOf(source)]||lists.find(l=>l.title===source)?.items||[];
    const matched=data.filter(s=>[s.title,s.artist,s.album,s.genre,s.name,s.country,s.tags].join(' ').toLowerCase().includes(query.toLowerCase()));
    const filters=inner('.browsers');
    filters.hidden=radio||!browsing||(!loading&&!data.length&&source!=='Play Queue');
    if(!filters.hidden){
      filters.innerHTML=['artist','album'].map((key,i)=>{
        const choice=i?album:artist;
        const values=[...new Set(matched.filter(s=>!i||!artist||s.artist===artist).map(s=>s[key]).filter(Boolean))].sort();
        if(regular){
          const label=esc(T(i?'Album':'Artist'));
          const options=['',...values].map(v=>'<option value="'+esc(v)+'"'+(choice===v?' selected':'')+'>'+esc(v||T('All'))+'</option>');
          return '<div><div class="strip">'+label+'</div><select aria-label="'+label+'" data-filter="'+key+'" aria-pressed="true">'+options.join('')+'</select></div>';
        }
        return '<div><div class="strip">'+esc(T(i?'Album':'Artist'))+'</div>'+['',...values].map(v=>'<button data-filter="'+key+'" data-value="'+esc(v)+'" aria-pressed="'+(choice===v)+'">'+esc(v||T('All'))+'</button>').join('')+'</div>';
      }).join('');
    }
    visible=matched.filter(s=>radio||((!artist||artist===s.artist)&&(!album||album===s.album)));
    if(radio)visible.sort((a,b)=>Number(favorites.has(b))-Number(favorites.has(a)));
    else if(field)visible.sort((a,b)=>(ascending?1:-1)*(field==='played'?(played.get(a)||0)-(played.get(b)||0):String(a[field]||'').localeCompare(String(b[field]||''),undefined,{numeric:true})));
    const table=inner('.music-table');
    table.classList.toggle('radio-list',radio);
    if(radio){drawRadio(matched,item);return}
    const cols=[['title','Song'],['duration','Time'],['artist','Artist'],['album','Album'],history?['played','Last played']:['genre','Genre']];
    inner('.columns').innerHTML=radio?'Radio':cols.map(([name,label])=>'<button data-sort="'+name+'" aria-pressed="'+(field===name)+'">'+esc(T(label))+(field===name?(ascending?' ↑':' ↓'):'')+'</button>').join('')+'<span>'+pict('heart')+'</span>';
    inner('.columns').hidden=!radio&&!data.length&&source!=='Play Queue';
    inner('.entries').innerHTML=visible.map((song,i)=>{
      const on=song===item;
      const cells=radio?[song.name]:[song.title,song.streamUrl?'Live':time(song.duration),song.artist,song.album,history?lastPlayed(song):song.genre];
      const symbol=on&&(!radio||!audio.paused)?pict('sound'):radio?pict('play'):'';
      return '<div class="entry" data-selected="'+on+'"><button class="song-row" data-track="'+i+'" title="'+esc(song.name||song.title)+'">'+cells.map((v,k)=>'<span title="'+esc(v||'')+'">'+(k===0?symbol:'')+esc(v||'')+'</span>').join('')+'</button>'+
        '<button class="save" aria-label="Favorite '+esc(song.title)+'" aria-pressed="'+favorites.has(song)+'" data-save="'+i+'">'+pict('heart')+'</button></div>';
    }).join('')||'<div class="empty">'+(loading?'Loading…':failed?'<button data-cmd="refresh">Offline · Retry</button>':query?'No matches':source==='Downloads'?'Hold a song and choose Download original.':source==='Favorites'?'Tap ♡ to save a favorite.':lists.some(l=>l.title===source)?'Hold a song to add it to this playlist.':'No songs here yet')+'</div>';
    inner('.library-foot span').textContent=visible.length+' '+T(visible.length===1?'Song':'Songs')+' · '+time(visible.reduce((sum,s)=>sum+(s.duration||0),0));
  }
  function nextFrom(list){
    const copy=list.slice();
    if(shuffle)for(let i=copy.length-1;i>0;i--){
      const r=Math.floor(Math.random()*(i+1));[copy[i],copy[r]]=[copy[r],copy[i]];
    }
    return copy;
  }
  const panel=inner('.pod-panel');
  function closePanel(){activePanel='';menuItem=null;panel.hidden=true;panel.replaceChildren()}
  function sheet(name,title,content){
    activePanel=name;
    panel.innerHTML='<section role="dialog" aria-label="'+esc(title)+'"><header>'+esc(title)+'<button data-cmd="done">Done</button></header>'+content+'</section>';
    panel.hidden=false;
  }
  function createList(){
    const title=inner('.pod-panel input').value.trim();
    if(!title||[...sources,...lists.map(l=>l.title)].some(s=>s.toLowerCase()===title.toLowerCase())){
      inner('.pod-panel small').textContent='Enter a unique name.';return;
    }
    lists.push({title,items:menuItem?[menuItem]:[]});
    closePanel();choose(title);drawLibrary();
  }
  const magnify=document.createElement('button');
  magnify.className='enlarge-pod';magnify.title='Enlarge library';magnify.setAttribute('aria-label',magnify.title);
  magnify.innerHTML=pict('expand');
  chooser.after(magnify);
  const viewer=document.createElement('dialog');
  viewer.className='pod-zoom';
  viewer.innerHTML='<div class="large-frame"><button class="exit-pod" aria-label="Close enlarged view">×</button></div>';
  document.body.append(viewer);
  const holder=library.parentElement;
  const large=viewer.querySelector('.large-frame');
  const fit=()=>{
    if(!viewer.open)return;
    const portrait=innerWidth<innerHeight&&innerWidth<700;
    const w=portrait?viewer.clientHeight:viewer.clientWidth,h=portrait?viewer.clientWidth:viewer.clientHeight;
    const fw=regular?956:951,fh=regular?440:669;
    const factor=Math.min((w-52)/fw,(h-12)/fh,1.55);
    large.style.setProperty('--open-scale',factor);
    large.style.width=fw*factor+'px';large.style.height=fh*factor+'px';
    large.style.left=portrait?'50%':'calc(50% - 18px)';
    large.style.top=portrait?'calc(50% - 18px)':'50%';
    large.style.transform='translate(-50%,-50%) rotate('+(portrait?90:0)+'deg)';
  };
  function zoom(open){
    if(open&&regular){launch(true);forcedInside=true;followDisplay(true);return}
    if(open&&!viewer.open){
      enter(true);drawLibrary();large.append(library);viewer.showModal();fit();
    }else if(!open&&viewer.open)viewer.close();
  }
  viewer.onclose=()=>{holder.prepend(library);magnify.focus({preventScroll:true})};
  viewer.onclick=e=>{if(e.target===viewer||e.target.closest('.exit-pod'))zoom(false)};
  window.addEventListener('resize',fit);
  magnify.onclick=()=>zoom(true);
  const native=location.pathname==='/tour.html';
  const requested=native?new URLSearchParams(location.search).get('lang'):document.documentElement.lang;
  const lang=Object.hasOwn(window.podStrings||{},requested)?requested:'en';
  demo.lang=library.lang=lang;
  if(native)document.documentElement.lang=lang;
  if(lang==='ar'){toolDirection()}
  function toolDirection(){lcd.dir='rtl'}
  const T=key=>Object.hasOwn(window.podStrings?.[lang]||{},key)?window.podStrings[lang][key]:key;
  inner('.sources>.strip').textContent=T('Source');
  const physical=demo.querySelector('.physical');
  function appearance(){
    const dark=document.body.dataset.look==='dark';
    const file=(regular?'phone':'radio15')+(dark?'-dark.webp':'-light.webp');
    if(!physical.src.endsWith(file))physical.src=new URL(file,physical.src).href;
    document.documentElement.style.colorScheme=dark?'dark':'light';
  }
  new MutationObserver(appearance).observe(document.body,{attributes:true,attributeFilter:['data-look']});
  appearance();
  const regions=new Set('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' '));
  const names=new Intl.DisplayNames(lang,{type:'region'});
  const region=code=>code==='favorites'?T('Favorites'):code?names.of(code):'';
  const members=(list,code)=>list.filter(s=>code==='favorites'?favorites.has(s):s.code===code);
  const folders=list=>['favorites',...countries(list)];
  let country='';
  function stationInfo(station){
    let title=station.name.trim(), code='', tags=[];
    const match=title.match(/^([a-z]{2})_\s*(.+)$/i);
    if(match&&regions.has(match[1].toUpperCase())){code=match[1].toUpperCase(); title=match[2]}
    while(title.endsWith(']')&&title.lastIndexOf('[')>0){
      const start=title.lastIndexOf('[');
      tags.unshift(...title.slice(start+1,-1).split(/[,;|]/).map(s=>s.trim()).filter(Boolean));
      title=title.slice(0,start).trim();
    }
    return {...station,name:title,title,code,country:region(code),tags:[...new Set(tags)]};
  }
  const countries=list=>[...new Set(list.map(s=>s.code).filter(Boolean))].sort((a,b)=>region(a).localeCompare(region(b),lang));
  function directory(){
    return [...folders(stations).map(code=>({...row(region(code),()=>{
      country=code;
      moveTo(region(code),()=>tracks(members(stations,code)),'country')();
    }),saved:code==='favorites'})),...tracks(stations.filter(s=>!s.code))];
  }
  function drawRadio(matched,item){
    const groups=country?[]:folders(matched).filter(c=>c!=='favorites'||!query||members(matched,c).length);
    visible=members(matched,country).sort((a,b)=>Number(favorites.has(b))-Number(favorites.has(a)));
    inner('.columns').hidden=false;
    inner('.columns').innerHTML=country?'<button data-country="">‹ '+esc(T('Radio'))+'</button>'+esc(region(country)):esc(T('Radio'));
    inner('.entries').innerHTML=groups.map(code=>'<button class="country" data-country="'+code+'">'+esc(region(code))+'<span>'+(code==='favorites'?'♥ ':'')+'›</span></button>').join('')+visible.map((song,i)=>
      '<div class="entry" data-selected="'+(song===item)+'"><button class="song-row" data-track="'+i+'"><span>'+pict(song===item&&!audio.paused?'sound':'play')+esc(song.name)+song.tags.map(t=>'<small>'+esc(T(t))+'</small>').join('')+'</span></button><button class="save" aria-label="Favorite '+esc(song.name)+'" aria-pressed="'+favorites.has(song)+'" data-save="'+i+'">'+pict('heart')+'</button></div>').join('')||'<div class="empty">'+esc(country==='favorites'&&!query?'♡ '+T('Add to favorites'):T('No matching stations'))+'</div>';
    inner('.library-foot span').textContent=(country?visible:matched).length+' '+T('Radio stations');
  }
  const ratings=new Map();
  const toolSheet=document.createElement('dialog');
  toolSheet.className='tool-sheet';toolSheet.dir=lang==='ar'?'rtl':'ltr';
  toolSheet.setAttribute('aria-label',T('Track tools'));
  document.body.append(toolSheet);
  const preview=document.createElement('div');
  preview.className='guide-tools';preview.dir=toolSheet.dir;preview.hidden=true;preview.setAttribute('aria-hidden','true');
  document.querySelector('#demo .stage').append(preview);
  function toolContent(song,illustration=false){
    return '<header>'+esc(T('Track tools'))+'<button data-action="done">'+esc(T('Done'))+'</button></header>'+
      '<section><strong>'+esc(song.title)+'</strong><small>'+esc(song.artist)+' · '+esc(song.album)+'</small><div class="rating-stars">'+[1,2,3,4,5].map(i=>'<button data-rating="'+i+'" aria-label="'+i+' ★">'+(i<=(illustration?4:ratings.get(song)||0)?'★':'☆')+'</button>').join('')+'</div></section>'+
      '<section><button data-action="playlist">＋ '+esc(T('Add to playlist'))+'</button>'+
      (native?'':'<a data-download href="/listen/track/'+song.track+'" download="'+esc(song.title)+'.mp3">↓ '+esc(T('Download original'))+'</a>')+
      '<button data-action="related">♫ '+esc(T('Related songs'))+'</button></section><div class="more-tools"></div>';
  }
  function tools(song){
    if(!song||song.streamUrl)return;
    menuItem=song;toolSheet.innerHTML=toolContent(song);
    if(!toolSheet.open)toolSheet.showModal();
  }
  toolSheet.onclose=()=>{menuItem=null};
  toolSheet.onclick=e=>{
    const button=e.target.closest('button,a');
    if(e.target===toolSheet){toolSheet.close();return}
    if(!button||!menuItem)return;
    const {action,rating,add,playIndex}=button.dataset;
    const more=toolSheet.querySelector('.more-tools');
    if(action==='done'){toolSheet.close();return}
    if(rating){
      ratings.set(menuItem,ratings.get(menuItem)===+rating?0:+rating);
      tools(menuItem);return;
    }
    if(action==='playlist'){
      more.innerHTML='<section>'+lists.map((l,i)=>'<button data-add="'+i+'">'+esc(l.title)+'</button>').join('')+'<input maxlength="42" aria-label="'+esc(T('New playlist'))+'" placeholder="'+esc(T('New playlist'))+'"><button data-action="create">'+esc(T('Add to playlist'))+'</button><small></small></section>';return;
    }
    if(action==='related'){
      more.innerHTML='<section>'+songs.map((s,i)=>s===menuItem?'':'<button data-play-index="'+i+'">'+esc(s.title)+'</button>').join('')+'</section>';return;
    }
    if(action==='create'){
      const title=more.querySelector('input').value.trim();
      if(!title||[...sources,...lists.map(l=>l.title)].some(s=>s.toLowerCase()===title.toLowerCase())){more.querySelector('small').textContent=T('Enter a unique name.');return}
      lists.push({title,items:[menuItem]});
    }else if(add!==undefined){
      if(!lists[+add].items.includes(menuItem))lists[+add].items.push(menuItem);
    }else if(playIndex!==undefined)play(songs[+playIndex],songs);
    else if(button.hasAttribute('data-download'))downloads.add(menuItem);
    toolSheet.close();drawLibrary();
  };
  function bindHold(area,lookup){
    let timer, held=false;
    const cancel=()=>clearTimeout(timer);
    area.addEventListener('contextmenu',e=>{
      const song=lookup(e.target);
      if(song&&!song.streamUrl){e.preventDefault();cancel();enter(true);tools(song)}
    });
    area.addEventListener('pointerdown',e=>{
      cancel();held=false;
      const song=lookup(e.target);
      if(!song||song.streamUrl||e.button!==0)return;
      timer=setTimeout(()=>{held=true;enter(true);tools(song)},450);
    });
    for(const name of ['pointerup','pointercancel','pointerleave','scroll'])area.addEventListener(name,cancel,true);
    area.addEventListener('click',e=>{if(held&&e.detail){e.preventDefault();e.stopImmediatePropagation();held=false}},true);
  }
  bindHold(library,target=>visible[target.closest('[data-track]')?.dataset.track]||(target.closest('.readout strong')?current:null));
  bindHold(demo,target=>{
    const button=target.closest('[data-row]');
    if(target.closest('.playing strong,.playing .art'))return current||songs[1];
    if(!button&&!target.closest('.hub'))return;
    if(!active)return lastFrame.startsWith('2-')?songs[button?.dataset.row??1]:lastFrame.startsWith('3-')?songs[1]:null;
    return page().getRows?.()[button?.dataset.row??page().index]?.item||(!button&&page().kind==='playing'?current:null);
  });
  library.addEventListener('click',e=>{
    if(e.target.closest('[data-retry-radio]')){toggle();return}
    if(e.target.closest('.readout strong')&&current&&!current.streamUrl){tools(current);return}
    if(e.target===panel){closePanel();return}
    if(e.target.closest('[data-download]')){downloads.add(menuItem);setTimeout(()=>{closePanel();drawLibrary()},50);return}
    const button=e.target.closest('button');
    if(!button)return;
    const {source:index,filter,value,sort,track,save,cmd,add}=button.dataset;
    if(button.hasAttribute('data-country')){
      enter(true);country=button.dataset.country;inner('.entries').scrollTop=0;drawLibrary();return
    }
    const clicked=visible[+(track??save)];
    enter(true);
    if(index!==undefined)choose(sources[+index]||lists[+index-sources.length].title);
    else if(filter){
      if(filter==='artist'){artist=value;album=''}else album=value;
    }else if(sort){ascending=sort!==field||!ascending;field=sort}
    else if(save!==undefined&&clicked){
      if(favorites.has(clicked))favorites.delete(clicked);else favorites.add(clicked);
      render();
    }else if(track!==undefined&&clicked){
      if(clicked===current)toggle();else play(clicked,nextFrom(visible));
    }else if(cmd==='refresh'){load();return}
    else if(cmd==='toggle'&&source==='Radio'&&visible.length===1&&current!==visible[0]){play(visible[0],visible)
    }else if(cmd==='toggle'&&!current){
      if(source==='Radio'&&!country&&!query&&!visible.length&&stations.length){country=stations[0].code;play(stations[0],stations)}
      else if(visible.length){const list=nextFrom(visible);play(list[0],list)}
    }else if(cmd==='shuffle')shuffle=!shuffle;
    else if(cmd==='repeat')repeat=!repeat;
    else if(cmd==='history')choose('Recently Played');
    else if(cmd==='queue')choose('Play Queue');
    else if(cmd==='browse')browsing=!browsing;
    else if(cmd==='done')closePanel();
    else if(cmd==='air'){
      if(audio.webkitShowPlaybackTargetPicker&&current)audio.webkitShowPlaybackTargetPicker();
      else if(audio.remote&&current)audio.remote.prompt().catch(()=>sheet('air','Audio output','<p>Choose an output device in your system audio settings.</p>'));
      else sheet('air','Audio output','<p>Play a song in a browser with wireless playback support, or choose an output device in your system settings.</p>');
    }else if(cmd==='skins'){closePanel();window.podFinish?.open()}
    else if(cmd==='settings'&&native)sheet('settings',T('Settings'),'<button data-cmd="skins">'+esc(window.podFinish?.title||'Skins')+'</button>'+'<p>'+esc(T('System'))+'</p>');
    else if(cmd==='settings')sheet('settings','Settings','<button data-cmd="skins">'+esc(window.podFinish?.title||'Skins')+'</button>'+'<p>Appearance</p><button data-cmd="light">Light</button><button data-cmd="dark">Dark</button><p>Demo favorites and playlists last until you reload this page.</p>');
    else if(cmd==='light'||cmd==='dark'){document.querySelector('.duo-tools [data-look='+cmd+']').click();closePanel()}
    else if(cmd==='new'){
      sheet('new','New playlist','<input type="text" aria-label="Playlist name" placeholder="Playlist name" maxlength="42"><small>Saved for this demo session.</small><button data-cmd="create">Create</button>');
      inner('.pod-panel input').focus({preventScroll:true});
    }else if(cmd==='create'){createList();return}
    else if(add!==undefined&&menuItem){const list=lists[+add];if(!list.items.includes(menuItem))list.items.push(menuItem);closePanel()}
    else if(cmd)press(cmd);
    if(index!==undefined||filter||sort)inner('.entries').scrollTop=0;
    drawLibrary();
  });
  library.addEventListener('input',e=>{
    enter(true);
    const f=e.target;
    if(f.type==='search'){
      query=f.value;artist=album='';inner('.entries').scrollTop=0;drawLibrary();
    }else if(f.hasAttribute('data-level')){audio.volume=f.value/100;f.style.setProperty('--level',f.value+'%')}
    else if(f.hasAttribute('data-position')&&current&&!current.streamUrl)audio.currentTime=+f.value;
  });
  library.addEventListener('focusin',e=>{if(e.target.type==='search'&&!active){enter(true);drawLibrary()}});
  library.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&activePanel){e.preventDefault();closePanel()}
    if(e.key==='Enter'&&activePanel==='new'&&e.target.tagName==='INPUT'){e.preventDefault();createList()}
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
    const known=new Map([...songs,...stations].map(s=>[s.streamUrl||s.id,s]));
    const merge=s=>{
      for (const field of ['album','artist','displayArtist','displayAlbumArtist']) {
        if(typeof s[field]==='string') s[field]=s[field].replace(/^openPod (Studio|Sessions)$/,'Open Pod $1');
      }
      return Object.assign(known.get(s.streamUrl||s.id)||{},s);
    };
    songs = (album.value?.album?.song || []).filter(s=>Number.isInteger(s.track)).sort((a,b)=>a.track-b.track).map(merge);
    stations = (radio.value?.internetRadioStations?.internetRadioStation || [])
      .filter(s=>/^https:\/\//i.test(s.streamUrl))
      .map(stationInfo).map(merge);
    loading=false;
    failed=!songs.length||!stations.length;
    if(native&&!songs.length)window.webkit?.messageHandlers?.tour.postMessage('unavailable');
    drawLibrary();
    lastFrame='';
    if(active)render();else if(!immersive&&!native)demo.showStep(guideTime);
  }
  function bar(title,icon='<i aria-hidden="true"></i>') {
    return '<div class="bar"><small>9:41</small><span>'+(title==='Open Pod'?"<svg class=\"player-mark\" aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" width=\"82\" height=\"110\" viewBox=\"0 -4 82 110\" fill=\"none\"><g stroke=\"currentColor\" stroke-width=\"4.4\" stroke-linecap=\"round\"><path d=\"M10 3H57Q77 3 77 23V83Q77 103 57 103H10Q6 103 6 99V7Q6 3 10 3Z\"/><path d=\"M1 10V96M81 33V46M36 -1H44M49 -1H57\" stroke-width=\"2\"/></g><circle cx=\"64\" cy=\"16\" r=\"3.5\" fill=\"currentColor\"/><g transform=\"translate(41.5 69.8) scale(.084)\" stroke=\"currentColor\" opacity=\".8\"><circle r=\"260\" stroke-width=\"120\"/><circle r=\"97\" stroke-width=\"94\"/></g></svg>":'')+esc(T(title))+'</span>'+icon+'</div>';
  }
  function list(rows,index,empty) {
    if(!rows.length) return '<div class="notice">'+(loading?'Loading…':empty|| (failed?'<button data-retry>Offline · Retry</button>':'No results'))+'</div>';
    return rows.map(({title,item,saved},i)=>'<button data-row="'+i+'" class="'+(index===i?'marked ':'')+(item?.tags?.length?'tagged':'')+'"><span>'+esc(item?title:T(title))+(item?.tags?.length?'<small>'+item.tags.map(t=>esc(T(t))).join(' · ')+'</small>':'')+'</span>'+(saved?'♥ ':'')+(!item&&title==='Done'?'':'›')+'</button>').join('');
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
    return '<small>'+esc(T('Volume'))+' · '+Math.round(audio.volume*100)+'%</small><input type="range" min="0" max="100" value="'+Math.round(audio.volume*100)+'" aria-label="Volume" data-volume>';
  }
  function playing(item,guide=false,showLevel=false) {
    const radio=!!item.streamUrl;
    const heart='<button data-heart aria-label="Favorite" aria-pressed="'+favorites.has(item)+'">'+(favorites.has(item)?'♥':'♡')+'</button>';
    const detail = radio?esc(T('Live radio')):esc(item.artist);
    const info = !guide&&status ? esc(status) : detail;
    const position = guide?0:audio.currentTime;
    const seek = '<input aria-label="Seek" type="range" data-seek min="0" max="'+item.duration+'" value="'+position+'">';
    const meter=showLevel?'<div class="guide-volume">'+pict('sound')+
      '<progress max="100" aria-label="'+esc(T('Volume'))+'"></progress><bdi></bdi></div>':'';
    const transport = '<small class="time"><span>'+(guide||!audio.paused?'Ⅱ':'▶')+'</span> '+(radio?'Live':time(position)+' / '+time(item.duration))+'</small>';
    const retry=radio&&status.startsWith('Unavailable')?'<button data-retry-radio>'+esc(T('Try again'))+'</button>':'';
    lcd.innerHTML=bar('Now playing',heart)+'<div class="playing"><div class="art '+(radio?'radio':item.track===2?'sea':item.track===3?'city':'')+'"></div><strong>'+esc(item.title)+'</strong><small>'+info+'</small>'+
      (meter||(volumeVisible&&!guide?volume():((radio?retry:seek)+transport)))+'</div>';
  }
  function render() {
    const p=page();
    if(p.kind==='playing')return playing(current);
    if(p.kind==='volume'){lcd.innerHTML=bar(p.title)+'<div class="playing">'+volume()+'</div>';return}
    if(p.kind==='about'){lcd.innerHTML=bar(p.title)+'<div class="notice">Open Pod · iPhone &amp; iPhone Duo<br>Browser demo<br><br>'+songs.length+' songs · '+stations.length+' stations</div>';return}
    const rows=p.getRows();
    p.index=clamp(p.index,Math.max(0,rows.length-1));
    const search=p.kind==='search';
    const empty=p.kind==='country'&&country==='favorites'?'♡ '+esc(T('Add to favorites')):p.title==='Favorites'?'Tap ♡ while listening to save a favorite.':'';
    if(search && lcd.querySelector('input[type=search]')) lcd.querySelector('.list').innerHTML=list(rows,p.index,empty);
    else lcd.innerHTML=bar(p.title)+(search?'<input type="search" aria-label="Search music and radio" placeholder="Songs and radio" value="'+esc(p.query)+'">':'')+'<div class="list">'+list(rows,p.index,empty)+'</div>';
    reveal();
    if(search && !p.query && !p.index)lcd.querySelector('input').focus({preventScroll:true});
  }
  function refresh() {if(active&&page().kind==='playing') render();if(active) updateDeck()}
  function stop(){
    abortGesture();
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
    status=current.streamUrl?'Unavailable':'Unavailable · Try next';
    refresh();
  }
  async function play(item,items) {
    if(!item)return;
    stop();
    current=item;queue=items;
    played.set(item, Date.now());
    recent=[item,...recent.filter(x=>x!==item)];
    counts.set(item,(counts.get(item)||0)+1);
    const id=request;
    status='Connecting…';
    drawLibrary();
    nowPlaying();
    timeout=setTimeout(()=>unavailable(id),item.streamUrl?25000:14000);
    try {
      const playlist=/\.m3u8(?:$|[?#])/i.test(item.streamUrl||'');
      const nativeHLS=audio.canPlayType('application/vnd.apple.mpegurl')||audio.canPlayType('application/x-mpegURL');
      if(playlist&&!nativeHLS){
        if(!window.Hls?.isSupported())throw Error('HLS unsupported');
        const player=hls=new window.Hls({maxBufferLength:18,lowLatencyMode:false});
        let recovered=false;
        player.on(window.Hls.Events.ERROR,(_,data)=>{
          if(!data.fatal||request!==id||player!==hls)return;
          if(!recovered&&data.type===window.Hls.ErrorTypes.MEDIA_ERROR){
            recovered=true;player.recoverMediaError();return;
          }
          unavailable(id);
        });
        player.attachMedia(audio);
        player.loadSource(item.streamUrl);
      }else{
        audio.src=item.streamUrl||'/listen/track/'+item.track;
        audio.load();
      }
      await audio.play();
    } catch (e) {
      if(e.name!=='AbortError')unavailable(id);
    }
  }
  function skip(delta) {
    if(!current&&isInside&&visible.length)return play(visible[delta>0?0:visible.length-1],visible);
    if(!current)return play(songs[0],songs);
    if(current.streamUrl&&stations.length){
      const pool=country==='favorites'?members(stations,country):stations;
      if(!pool.length)return;
      const n=pool.indexOf(current);
      return play(pool[n<0?0:(n+delta+pool.length)%pool.length],pool);
    }
    if(shuffle&&queue.length>1&&delta>0){
      const other=queue.filter(x=>x!==current);
      return play(other[Math.floor(Math.random()*other.length)],queue);
    }
    const next=queue.indexOf(current)+delta;
    if(next>=queue.length&&!repeat){audio.pause();if(Number.isFinite(audio.duration))audio.currentTime=audio.duration;return}
    play(queue[Math.max(0,next)%queue.length],queue);
  }
  function toggle() {
    if(!isInside && (page().kind==='country'||page().title==='Radio')){
      const selected=page().getRows()[page().index];
      if(selected?.item?.streamUrl&&selected.item!==current)return selected.action();
      if(!current)return selected?.action();
    }
    if(isInside&&source==='Radio'&&visible.length&&!current)return play(visible[0],visible);
    if(!current&&!isInside&&page().title==='Songs')return play(songs[page().index],songs);
    if(!current)return play(songs[0],songs);
    if(audio.ended)return play(current,queue);
    if(status.startsWith('Unavailable')||audio.error||(audio.paused&&current.streamUrl))return play(current,queue);
    if(audio.paused){
      const id=request;
      audio.play().catch(()=>unavailable(id));
    }else audio.pause();
  }
  audio.onplaying=()=>{if(!current)return;clearTimeout(timeout);status='';refresh();if(current.streamUrl)drawLibrary()};
  audio.onpause=()=>{if(audio.paused&&current&&!audio.error&&!audio.ended&&!status.startsWith('Unavailable')&&status!=='Connecting…'){clearTimeout(timeout);status='Paused';refresh()}};
  audio.onerror=()=>{if(audio.hasAttribute('src'))unavailable(request)};
  audio.onended=()=>{if(!audio.ended||!current)return;if(current.streamUrl){unavailable(request);return}const index=queue.indexOf(current);if(index>=0&&(index+1<queue.length||repeat))skip(1);else {status='';refresh()}};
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
    active=true;window.podFinish?.guide(0);preview.hidden=true;inner('.illustrate-hold')?.classList.remove('illustrate-hold');
    if(isInside||shell.dataset.posture==='moving')regular?duo.guide(Number(isInside)):duo.change(isInside);
    guideItem=null;
    updateDeck();
    demo.classList.add('interactive');
    use.textContent=use.dataset.watch;
    wheel.querySelector('.pressed')?.classList.remove('pressed');touch.classList.remove('holding','seeking');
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
    closePanel();zoom(false);
    active=false; stop();reset();
    query=field=artist=album='';source='Navidrome';guideItem=null;
    inner('.find input').value='';drawLibrary();
    demo.classList.remove('interactive');
    use.textContent=use.dataset.start;
    lastFrame='';demo.showStep(guideTime);
  }
  function turn(delta) {
    enter(true);
    const p=page();
    if(p.kind==='playing'||p.kind==='volume'){
      audio.volume=clamp(audio.volume+delta*volumeStep,1);
      volumeVisible=true;
      clearTimeout(volumeTimer);
      volumeTimer=setTimeout(()=>{volumeVisible=false;refresh()},volumeTimeout);
    }else if(p.getRows)p.index+=delta;
    render();
  }
  function press(key) {
    enter(true);
    const p=page();
    if(key==='back'){ if(p.kind==='country')country='';if(stack.length>1)stack.pop(); render() }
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
    if(e.target.closest('.playing strong,.playing .art')&&current&&!current.streamUrl){tools(current);return}
    if(!button)return;
    if(button.hasAttribute('data-retry-radio')){toggle();return}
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
      e.target.previousElementSibling.textContent=T('Volume')+' · '+e.target.value+'%';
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
  // Delay distinguishes a tap from a hold. A turn beginning on a button cancels both.
  let drag, scrub, wheelTime=-Infinity;
  function cancelScrub(){
    if(!scrub)return;
    clearTimeout(scrub.timer);
    scrub.key.classList.remove('pressed');
    scrub=null;
  }
  function beginScrub(key,id){
    cancelScrub();
    const direction=key.matches('.forward,[data-cmd=forward]')?1:-1;
    const state=scrub={key,id,track:current};
    const step=()=>{
      if(scrub!==state)return;
      state.held=true;
      key.classList.add('pressed');
      if(!current||current!==state.track||current.streamUrl||audio.error)return;
      const duration=Number.isFinite(audio.duration)?audio.duration:current.duration;
      if(!(duration>0)||audio.readyState<1)return;
      if(volumeVisible){volumeVisible=false;clearTimeout(volumeTimer);refresh()}
      // Stay on this track while holding the button, even near its end.
      const end=Math.max(0,duration-.35);
      const position=clamp(audio.currentTime+direction*5,end);
      audio.currentTime=position;
      audio.ontimeupdate();
      if(position>0&&position<end)state.timer=setTimeout(step,250);
      else if(position===end&&!audio.paused){
        audio.pause();state.resume=true;
      }
    };
    state.timer=setTimeout(step,450);
  }
  const seekButtons='.previous,.forward,[data-cmd=previous],[data-cmd=forward]';
  let consumed;
  function finishGesture(e){
    if(drag?.id===e.pointerId){
      if(drag.turned)consumed=drag.key;
      drag=null;
    }
    if(scrub?.id===e.pointerId){
      const {held,key,track,resume}=scrub;
      if(held)consumed=key;
      cancelScrub();
      if(resume&&track===current&&e.type==='pointerup')audio.play().catch(()=>{});
    }
  }
  for(const area of [library,wheel]){
    area.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      consumed=null;
      const key=e.target.closest(seekButtons);
      if(!key)return;
      key.setPointerCapture(e.pointerId);
      beginScrub(key,e.pointerId);
    });
    area.addEventListener('contextmenu',e=>{if(e.target.closest(seekButtons))e.preventDefault()});
    area.addEventListener('click',e=>{
      if(consumed?.contains(e.target)&&e.detail){e.preventDefault();e.stopImmediatePropagation()}
      consumed=null;
    },true);
    area.addEventListener('lostpointercapture',finishGesture);
  }
  for(const event of ['pointerup','pointercancel'])window.addEventListener(event,finishGesture,true);
  function abortGesture(){drag=null;cancelScrub()}
  window.addEventListener('blur',abortGesture);
  window.addEventListener('pagehide',abortGesture);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)abortGesture()});
  wheel.addEventListener('wheel',e=>{
    if(!active||e.ctrlKey)return;
    e.preventDefault();
    if(e.timeStamp-wheelTime>95){turn(Math.sign(e.deltaY));wheelTime=e.timeStamp}
  },{passive:false});
  function angle(e){
    const box=wheel.getBoundingClientRect();
    const x=e.clientX-box.left-box.width/2,y=e.clientY-box.top-box.height/2;
    return Math.hypot(x,y)>box.width*.21?Math.atan2(y,x):null;
  }
  wheel.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    enter(true);
    const key=e.target.closest('button');
    if(key?.matches('.hub'))return;
    (key||wheel).setPointerCapture(e.pointerId);
    drag={id:e.pointerId,key,angle:angle(e),sum:0};
  };
  wheel.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId||scrub?.held)return;
    const a=angle(e),old=drag.angle;
    drag.angle=a;
    if(a===null||old===null)return;
    drag.sum+=Math.atan2(Math.sin(a-old),Math.cos(a-old));
    const steps=Math.trunc(drag.sum/wheelStep);
    if(steps){
      cancelScrub();drag.turned=true;
      turn(steps);drag.sum-=steps*wheelStep;
    }
  };
  wheel.onclick=e=>{
    const key=e.target.closest('button');
    if(key)press(key.classList[0]);
  };
  // The guided tour uses the same screens, selection and wheel geometry as the player.
  demo.showStep=(seconds,fromDevice=false)=>{
    if((immersive||native)&&!fromDevice)return;
    guideTime=seconds;
    if(active)return;
    const t=guideClock(seconds);
    // Leave room between rewind and Track tools for the circular volume gesture.
    const showLevel=t>=volumeStart&&t<volumeStop+volumeTimeout/1000;
    const toolsVisible=songs[1] && ((t>=18.25&&t<coverEnd-.07)||(t>=insideStart+1.66&&t<insideStart+4.31));
    if(toolsVisible&&preview.hidden)preview.innerHTML=toolContent(songs[1],true);
    preview.hidden=!toolsVisible;
    const dismissAt=t<coverEnd?coverEnd-.07:insideStart+4.31;
    preview.classList.toggle('pressing',!!toolsVisible && t>=dismissAt-.63);
    window.podFinish?.guide(t);
    const nextSource=t>=insideStart+4.36&&t<insideStart+5.61?'Radio':'Navidrome';
    if(source!==nextSource){source=nextSource;country='';drawLibrary()}
    const ease=x=>{x=clamp(x,1);return x*x*(3-2*x)};
    const open=ease((t-coverEnd)/.95)-ease((t-insideStart-5.61)/.95);
    const next=t>=coverEnd-.45&&t<tourEnd-.9?songs[1]||null:null;
    if(next!==guideItem){
      guideItem=next;drawLibrary();
    }
    if(isInside!==(open>=.5))showSide(open>=.5);
    duo.guide(regular?Number(open>=.5):open);
    const elapsed=guidePosition(t);
    if(isInside&&guideItem)setTime(guideItem,elapsed);
    inner('[data-track="1"]')?.classList.toggle('illustrate-hold',isInside&&t>=insideStart+.86&&t<insideStart+1.66);
    const a=ease((t-.6)/1.1), b=ease((t-3.1)/1.6), c=ease((t-6.1)/1.1);
    const click=[2.35,5.25,7.85,tourEnd-.45].find(x=>Math.abs(t-x)<.21);
    const center=t>=17.53&&t<18.25;
    const fast=t>=forwardAt&&t<forwardAt+holdLength;
    const rewind=t>=previousAt&&t<previousAt+holdLength;
    const angle=-Math.PI*.78+.95*a+1.9*b+.95*c;
    const reach=1-ease((t-7.35)/.31);
    // Keep the pointer over the actual button centers while down, then lift
    // and follow the lower part of the ring between the two controls.
    const across=ease((t-10.12)/.77);
    const ontoRing=ease((t-12.31)/.39);
    const side=ease((t-8.28)/.48)-ontoRing;
    // Ten clockwise ticks, then four back. Illustrate the level without
    // changing the listener's audio or their interactive volume preference.
    const ticks=10*ease((t-volumeStart)/1.45)-4*ease((t-14.48)/(volumeStop-14.48));
    const volumeAngle=Math.PI+ticks*wheelStep;
    const ring=ontoRing-ease((t-16.62)/.6);
    const x=21.08*(reach*Math.cos(angle)+ring*Math.cos(volumeAngle))+35.3*side*Math.cos(Math.PI*across);
    const y=14.5*(reach*Math.sin(angle)+ring*Math.sin(volumeAngle)+side*Math.sin(Math.PI*across));
    touch.style.left=(50+x*(regular?1.117:1))+'%';
    touch.style.top=(regular?74.44+y*.747:70.3+y)+'%';
    touch.style.opacity=toolsVisible||t>coverEnd-.07&&t<tourEnd-1?'0':click?'.28':'1';
    touch.classList.toggle('holding',center||fast||rewind);
    touch.classList.toggle('seeking',fast||rewind);
    if(fast||rewind||center){
      const start=center?17.53:fast?forwardAt:previousAt;
      touch.style.setProperty('--held',clamp((t-start)/(center ? .72 : .45),1)*360+'deg');
    }
    wheel.querySelector('.forward').classList.toggle('pressed',fast);
    wheel.querySelector('.previous').classList.toggle('pressed',rewind);
    wheel.querySelector('.hub').classList.toggle('pressed',center||!!click&&click!==tourEnd-.45);
    wheel.querySelector('.back').classList.toggle('pressed',click===tourEnd-.45);
    const step=t<2.35?0:t<5.25?1:t<7.85||songs.length<2?2:3;
    const index=[Math.round(a),Math.round(2*b),Math.round(c),1][step];
    const frame=step+'-'+index+(showLevel?'-volume':'');
    if(frame!==lastFrame){
      lastFrame=frame;demo.dataset.step=String(Math.min(step,2));
      if(step===3)playing(songs[1],true,showLevel);
      else {
        const rows=[menu(),browse(),tracks(songs)][step];
        lcd.innerHTML=bar(['Open Pod','Browse','Songs'][step])+'<div class="list">'+list(rows,index)+'</div>';
      }
    }
    if(step===3&&showLevel){
      const level=40+Math.round(ticks)*Math.round(volumeStep*100);
      const meter=lcd.querySelector('.guide-volume');
      meter.querySelector('progress').value=level;
      meter.querySelector('bdi').textContent=level+'%';
    }else if(step===3){
      const seek=lcd.querySelector('[data-seek]');
      if(!seek)return;
      seek.value=elapsed;
      const line=lcd.querySelector('.time');
      const direction=fast?'▶▶':rewind?'◀◀':'Ⅱ';
      line.classList.toggle('shuttle',fast||rewind);
      line.textContent=direction+' '+time(elapsed)+' / '+time(songs[1].duration);
    }
  };
  const stage=document.querySelector('#demo .stage'), area=document.querySelector('#demo');
  const posture=matchMedia('(horizontal-viewport-segments: 2), (vertical-viewport-segments: 2)');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function onDuo(){
    const w=Math.min(screen.width,screen.height),h=Math.max(screen.width,screen.height);
    return posture.matches || /iPhone Duo/i.test(navigator.userAgent) ||
      (/iPhone/i.test(navigator.userAgent) && ((Math.abs(w-466)<4&&Math.abs(h-678)<5)||
        (Math.abs(w-669)<5&&Math.abs(h-951)<6)||[466,669,951].includes(innerWidth)));
  }
  function insideScreen(){
    if(regular)return innerWidth>innerHeight;
    return posture.matches || (innerWidth>550 && (innerHeight>480||innerWidth>745) &&
      (Math.min(screen.height,screen.width)>520 || innerWidth>745 || innerHeight>690));
  }
  // Reuse both live surfaces when switching models, preserving audio and selection.
  const hingeLeaf=demo.parentElement;
  const models=document.createElement('div');
  models.className='model-picker';
  models.dir='ltr';
  const originalLabels=controls.map(key=>key.innerHTML);
  const rotateTitle=document.querySelector('[data-angle=rotate]').title;
  const layouts=['iPhone','iPhone Duo'].map((name,i)=>{
    const button=document.createElement('button');
    button.type='button';
    button.textContent=name;
    button.setAttribute('aria-controls',shell.id);
    button.onclick=()=>{setPhone(i===0);if(!active)enter(true);drawLibrary()};
    models.append(button);
    return button;
  });
  const fitPhone=()=>{
    if(regular) shell.style.setProperty('--phone-scale',String(shell.getBoundingClientRect().width/956));
  };
  new ResizeObserver(fitPhone).observe(shell);
  function setPhone(phone){
    if(regular===phone && shell.hasAttribute('data-model'))return;
    if(viewer.open)zoom(false);
    regular=phone;
    shell.dataset.model=phone?'iPhone':'iPhone Duo';
    shell.classList.toggle('regular',phone);
    shell.setAttribute('aria-label','Open Pod · '+shell.dataset.model);
    chooser.setAttribute('aria-label',shell.dataset.model);
    (phone?shell:hingeLeaf).append(demo);
    layouts.forEach((b,i)=>b.setAttribute('aria-pressed',String((i===0)===phone)));
    controls.forEach((b,i)=>{
      if(phone){
        const label=i?T('Browse'):T('Menu');
        b.textContent=(i?'▭  ':'▯  ')+label;
        b.title=rotateTitle+' · '+label;
        b.setAttribute('aria-label',b.title);
      }else{
        b.innerHTML=originalLabels[i];
        b.title=document.querySelector('.duo-tools [data-angle="'+b.dataset.display+'"]').title;
        b.setAttribute('aria-label',b.title);
      }
    });
    if(phone)browsing=true;
    duo.guide(Number(isInside));
    appearance();
    fitPhone();
    lastFrame='';
    if(active)render();
    if(!loading)drawLibrary();
    if(isInside)description.textContent=regular?phoneCaption:captions[1][1];
  }
  if(!native)chooser.before(models);
  setPhone(!onDuo());
  const header=document.createElement('div'), prompt=document.createElement('div');
  header.className='duo-head';prompt.className='duo-prompt';prompt.hidden=true;
  header.innerHTML='<button class="leave" aria-label="'+esc(T('Close'))+'">×</button><b>Open Pod</b><button class="skip-guide">'+esc(T('Skip'))+'</button>';
  prompt.setAttribute('role','status');
  prompt.innerHTML='<span>'+esc(T('Unfold your iPhone Duo to continue the demo.'))+'</span><button>'+esc(controls[1].title)+' ›</button>';
  area.prepend(header);stage.after(prompt);
  const skipGuide=header.querySelector('.skip-guide');
  const expand=document.createElement('button');
  expand.className='duo-expand';expand.innerHTML=pict('expand');
  expand.setAttribute('aria-label',T('Enlarge')+' · Open Pod');
  chooser.before(expand);
  let foldedGuide=true,elapsed=0,sent=false,timer,usedFull=false,forcedInside=false;
  function showPrompt(show){
    prompt.hidden=!show;
    if(show)skipGuide.textContent=T('Skip');
  }
  function done(){
    if(sent)return;
    sent=true;
    if(native&&window.webkit?.messageHandlers?.tour)window.webkit.messageHandlers.tour.postMessage('coverFinished');
    else if(native){enter(true);drawLibrary()}
    else if(immersive&&foldedGuide&&!active){if(regular){enter(true);drawLibrary()}else showPrompt(true)}
  }
  // Only the on-device tour needs time for the hinge and viewport to settle.
  // Count visible ticks so loading or backgrounding the app cannot eat the pause.
  const extended=native && !!window.webkit?.messageHandlers?.tour && new URLSearchParams(location.search).get('guide')==='2';
  const tickMs=50, settleTicks=2500/tickMs;
  let settling=0;
  window.addEventListener('resize',()=>{
    if(settling && !active && (native||immersive))settling=settleTicks;
  });
  // Illustrate taps separately from the longer next/previous holds on the wheel.
  let extraFrame = -1;
  function showTaps(seconds){
    const index=Math.min(6,Math.floor(seconds/1.35));
    const key=['forward','previous','toggle','toggle','hub','hub','back'][index];
    const dt=seconds-index*1.35;
    const button=wheel.querySelector('.'+key);
    const pressed=dt>.3 && dt<.65;
    wheel.querySelector('.pressed')?.classList.remove('pressed');
    button.classList.toggle('pressed',pressed);
    touch.style.left=(key==='previous'?(regular?10.5:16.8):key==='forward'?(regular?89.5:83.2):50)+'%';
    touch.style.top=(regular?(key==='back'?56.25:key==='toggle'?92.6:74.44):(key==='back'?47.45:key==='toggle'?93.15:70.3))+'%';
    touch.style.opacity=dt>1.17?'0':pressed?'.35':'1';
    const frame=index-(dt<.32?1:0);
    if(frame===extraFrame)return;
    extraFrame=frame;
    if(frame===6){
      lcd.innerHTML=bar('Songs')+'<div class="list">'+list(tracks(songs),1)+'</div>';
      reveal();
    }else if(frame>=0){
      const item=(frame===0?songs[2]:songs[1])||songs[0];
      if(!item)return;
      playing(item,true);
      const sec=frame===0?0:1+Math.floor(frame/2);
      lcd.querySelector('[data-seek]').value=sec;
      lcd.querySelector('.time').textContent=(frame===2||frame===4?'▶ ':'Ⅱ ')+time(sec)+' / '+time(item.duration);
    }
  }
  function runGuide(){
    if(active){
      if(foldedGuide&&native)done();
      if(immersive){showPrompt(false);skipGuide.textContent=use.dataset.watch}
      clearInterval(timer);return;
    }
    if(foldedGuide&&sent||document.hidden||loading)return;
    if(extended&&reduced.matches&&foldedGuide){demo.showStep(0,true);touch.style.opacity='0';done();return}
    if(settling>0){
      if(settling===settleTicks)demo.showStep(insideOffset,true);
      settling--;
      return;
    }
    if(extended&&reduced.matches&&!foldedGuide)elapsed=5.6+extraHold;
    elapsed+=tickMs/1000;
    if(!foldedGuide){
      if(elapsed>=5.6+extraHold){
        if(extended){
          clearInterval(timer);
          window.webkit?.messageHandlers?.tour.postMessage('insideReady');
        }else{enter();choose('Navidrome');drawLibrary()}
        return;
      }
      demo.showStep(insideOffset+elapsed,true);
    }else{
      if(extended && elapsed>=coverDuration){
        showTaps(elapsed-coverDuration);
        if(elapsed>=coverDuration+9.45){touch.style.opacity='0';done()}
        return;
      }
      demo.showStep(Math.min(coverDuration-.03,elapsed),true);
      if(elapsed>=coverDuration){
        touch.style.opacity='0';
        const line=lcd.querySelector('.time');
        if(line&&songs[1])line.textContent='▶ '+time(guidePosition(coverEnd-.03))+' / '+time(songs[1].duration);
        done();
      }
    }
  }
  function followDisplay(open){
    if(open===!foldedGuide)return;
    if(extended){
      extraFrame=-1;
      lastFrame='';
      wheel.querySelector('.pressed')?.classList.remove('pressed');
    }
    foldedGuide=!open;
    settling=open&&!active ? settleTicks : 0;
    elapsed=0;sent=false;showPrompt(false);
    if(active){
      controls[+open].click();
      duo.guide(Number(open));
      return;
    }
    showSide(open);duo.guide(+open);
    demo.showStep(open?insideOffset:0,true);
  }
  function startGuide(open){
    clearInterval(timer);elapsed=0;sent=false;showPrompt(false);
    if(active)watch();
    lastFrame='';foldedGuide=open;
    skipGuide.textContent=T('Skip');
    followDisplay(open);
    timer=setInterval(runGuide,tickMs);
    if(reduced.matches&&!extended){enter();if(!open)done()}
  }
  function adapt(){
    area.style.setProperty('--small-scale',Math.min(1,innerWidth/670));
    if(!immersive)return;
    if(insideScreen())forcedInside=false;
    followDisplay(insideScreen()||forcedInside);
  }
  function leave(){
    if(!immersive)return;
    clearInterval(timer);showPrompt(false);
    immersive=false;forcedInside=false;
    if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});
    document.documentElement.classList.remove('duo-live');
    if(!active)enter();
    if(isInside)controls[0].click();
    if(!audio.paused)audio.pause();
    requestAnimationFrame(()=>{window.dispatchEvent(new Event('resize'));expand.focus({preventScroll:true})});
  }
  function launch(gesture){
    if(native||immersive)return;
    immersive=true;usedFull=true;
    document.documentElement.classList.add('duo-live');
    if(gesture&&document.fullscreenEnabled&&document.documentElement.requestFullscreen)
      document.documentElement.requestFullscreen({navigationUI:'hide'}).catch(()=>{});
    area.style.setProperty('--small-scale',Math.min(1,innerWidth/670));
    if(active&&current){foldedGuide=isInside;adapt();skipGuide.textContent=use.dataset.watch}
    else startGuide(insideScreen());
    header.querySelector('.leave').focus({preventScroll:true});
  }
  // Inside lessons use the real controls and renderer, without dispatching input.
  let lessonFrame = 0;
  function demonstrate(action) {
    if (!native) return;
    cancelAnimationFrame(lessonFrame);
    inner('.lesson-target')?.classList.remove('lesson-target','lesson-press');
    if (active) { library.inert = false; return }
    const sidebar = inner('.source-list');
    sidebar.scrollTop = 0;
    preview.hidden = true;
    library.inert = action !== 'reset';
    if (action === 'reset' || !songs.length) {
      browsing = true;
      repeat = shuffle = false;
      choose('Navidrome');
      guideItem = null;
      drawLibrary();
      return;
    }

    const song = songs[1] || songs[0];
    const station = stations.find(s => s.code) || stations[0];
    const sections = {
      favorite:'Favorites', added:'Recently Added', played:'Recently Played', most:'Most Played',
      downloads:'Downloads', radio:'Radio', station:'Radio', stationHeart:'Radio', radioFavorites:'Radio',
      history:'Recently Played', queue:'Play Queue'
    };
    choose(sections[action] || 'Navidrome');
    guideItem = action === 'next' ? songs[2] || songs[0] : song;
    if (action === 'search') inner('.find input').value = query = song.title.split(' ')[0];
    const holding = action.startsWith('hold');
    const control = holding ? action.slice(4).toLowerCase() : action;
    if (control === 'artist' || control === 'album') artist = song.artist || '';
    if (control === 'album') album = song.album || '';
    if (action === 'sort' || action === 'reverse') {
      field = 'title';
      ascending = action === 'sort';
    }
    if (source === 'Radio' && action !== 'radio' && station) {
      country = action === 'radioFavorites' ? '' : station.code;
      guideItem = station;
    }
    browsing = action !== 'browse';
    repeat = action === 'repeat';
    shuffle = action === 'shuffle';

    // Only the synchronous draw sees illustrative playlists, favorites and listening data.
    const saved = {favorites, recent, counts, queue};
    const copy = {...song};
    const history = source === 'Recently Played';
    const playlist = {title:T('New playlist'), items:[]};
    try {
      if (action === 'heart' || action === 'favorite') favorites = new Set([song]);
      if (station && (action === 'stationHeart' || action === 'radioFavorites')) favorites = new Set([station]);
      if (action === 'new') lists.push(playlist);
      if (action === 'downloads') downloads.add(copy);
      if (action === 'queue') queue = songs.slice();
      if (action === 'most') counts = new Map(songs.map((item, i) => [item, i + 1]));
      if (history) {
        recent = [copy];
        played.set(copy, Date.now() - 60000);
      }
      drawLibrary();
    } finally {
      ({favorites, recent, counts, queue} = saved);
      if (lists.at(-1) === playlist) lists.pop();
      downloads.delete(copy);
      played.delete(copy);
    }

    const track = visible.indexOf(guideItem);
    const selected = '.source-list [aria-pressed=true]';
    const targets = {
      play:'[data-cmd=toggle]', next:'[data-cmd=forward]', volume:'[data-level]',
      position:'[data-position]', search:'.find', artist:'[data-filter=artist][aria-pressed=true]',
      album:'[data-filter=album][aria-pressed=true]', sort:'[data-sort=title]', reverse:'[data-sort=title]',
      heart:'[data-save="' + track + '"]', stationHeart:'[data-save="' + track + '"]',
      station:'[data-track="' + track + '"]', radioFavorites:'[data-country=favorites]',
      favorite:selected, added:selected, played:selected, most:selected, downloads:selected, radio:selected
    };
    const target = inner(targets[control] || '[data-cmd="' + control + '"]') || inner(selected);
    if (sidebar.contains(target)) {
      const row = target.getBoundingClientRect(), box = sidebar.getBoundingClientRect();
      if (row.bottom > box.bottom) sidebar.scrollTop = (row.bottom - box.bottom) * sidebar.clientHeight / box.height;
    }
    target.classList.add('lesson-target');
    if (holding) target.classList.add('lesson-press');
    if (source !== 'Radio') {
      inner('.library-foot span').textContent = visible.length + ' ' + T(visible.length === 1 ? 'Song' : 'Songs') +
        ' · ' + time(visible.reduce((sum, item) => sum + (item.duration || 0), 0));
    } else if (track >= 0) {
      inner('[data-track="' + track + '"] svg').outerHTML = pict('sound');
    }
    if (guideItem.streamUrl) return;
    const progress = fraction => {
      const seconds = Math.round(guideItem.duration * fraction);
      setTime(guideItem, seconds);
      if(!regular)inner('.readout small').textContent = T('Elapsed Time') + ' ' + time(seconds);
    };
    progress(action === 'next' || action === 'previous' ? .05 : .25);
    const seeking = action === 'holdNext' || action === 'holdPrevious';
    if (!seeking && action !== 'volume' && action !== 'position') return;
    const start = performance.now();
    function slide(now) {
      const t = reduced.matches ? 1 : seeking ? clamp((now - start - 650) / 2150, 1) : clamp((now - start) / 850, 1);
      const value = .25 + .5 * t * t * (3 - 2 * t);
      if (seeking) progress(action === 'holdPrevious' ? 1 - value : value);
      else if (action === 'position') progress(value);
      else {
        target.value = Math.round(value * 100);
        target.style.setProperty('--level', target.value + '%');
      }
      if (t < 1) lessonFrame = requestAnimationFrame(slide);
    }
    slide(start);
  }

  if(native){
    window.openPodGuideVersion=2;
    let lastLesson='';
    window.setDuoDisplay=(open,dark,lesson='intro',phone=!onDuo())=>{
      setPhone(phone);
      document.documentElement.dataset.theme=document.body.dataset.look=dark?'dark':'light';
      if(!extended || lesson==='intro'){
        followDisplay(open);
        return;
      }
      if(lesson==='free'){
        if(!active){
          demonstrate('reset');
          enter();
          drawLibrary();
        }
        followDisplay(open);
        return;
      }
      // Only the app controls the additional chapters. Never restart an
      // animation for a redraw of the same SwiftUI view or a theme change.
      const id=open?lesson:'cover';
      if(lastLesson===id)return;
      lastLesson=id;
      clearInterval(timer);
      if(!open)demonstrate('reset');
      followDisplay(open);
      if(open){
        demonstrate(lesson);
      }else{
        demo.showStep(coverDuration-.04,true);
        touch.style.opacity='0';
      }
    };
    window.stopTour=()=>{clearInterval(timer);cancelAnimationFrame(lessonFrame);stop()};
    startGuide(regular?insideScreen():false);
    window.addEventListener('resize',()=>followDisplay(insideScreen()));
  }else{
    header.querySelector('.leave').onclick=leave;
    prompt.querySelector('button').onclick=()=>{forcedInside=true;followDisplay(true)};
    skipGuide.onclick=()=>{
      if(active){startGuide(isInside);return}
      enter();drawLibrary();showPrompt(false);skipGuide.textContent=use.dataset.watch;
    };
    expand.onclick=()=>launch(true);
    window.addEventListener('resize',adapt);
    posture.addEventListener?.('change',adapt);
    window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!toolSheet.open&&!activePanel)leave()});
    document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)leave()});
    const tryLink=document.querySelector('.try');
    tryLink.addEventListener('click',e=>{
      if(!onDuo()){enter();drawLibrary();return}
      e.preventDefault();launch(true);
    });
    use.onclick=()=>{if(onDuo())launch(true);else if(active)watch();else {enter();drawLibrary()}};
    if(location.hash==='#demo'){
      if(onDuo())launch(false);else enter();
    }
    if(onDuo())new IntersectionObserver(([entry])=>{
      if(entry.intersectionRatio>.83&&!usedFull&&!active)launch(false);
    },{threshold:[.84]}).observe(stage);
  }
  if(!native&&!immersive)demo.showStep(0);
  load();
})();
