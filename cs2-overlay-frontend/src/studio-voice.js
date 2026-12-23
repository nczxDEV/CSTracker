// Decode recorded Opus packets locally, only after an explicit user gesture.
function StudioVoice(){
  const button=document.getElementById('voice-toggle'), menu=document.getElementById('voice-speaker');
  let audio,enabled=false,clips=[],cursor=0,last=null,pace=1,generation=0;
  const channels=new Map(),sources=new Set();
  function stop(){
    if(last===null && !channels.size && !sources.size)return;
    generation++;
    for(const c of channels.values())if(c.decoder.state!=='closed')c.decoder.close();
    for(const s of sources)s.stop();
    channels.clear();sources.clear();last=null;
  }
  function toggle(on){
    enabled=on;
    stop();
    button.textContent=on?'Voice on':'Voice off';
    button.setAttribute('aria-pressed',String(on));
    menu.hidden=!on;
  }
  button.onclick=()=>{
    audio??=new AudioContext();
    audio.resume().catch(()=>toggle(false));
    toggle(!enabled);
  };
  menu.onchange=stop;
  function open(round,names){
    stop();
    clips=round.voice||[];
    const previous=menu.value;
    menu.replaceChildren(new Option('All voices',''));
    for(const id of new Set(clips.map(c=>c.speaker)))menu.add(new Option(names.get(id)?.name||id,id));
    menu.value=previous;
    if(menu.selectedIndex<0)menu.selectedIndex=0;
    button.disabled=!clips.length||!window.AudioDecoder;
    if(button.disabled){
      toggle(false);
      button.textContent='Voice unavailable';
      button.title=clips.length?'Opus decoding unavailable':'No recorded Opus voice. Re-import older demos to check for audio.';
    }else button.title='Recorded demo communications · local playback';
  }
  function channel(key){
    const token=generation;
    const c={end:0};
    const decoder=new AudioDecoder({
      output(frame){
        try {
          if(token!==generation)return;
          const b=audio.createBuffer(1,frame.numberOfFrames,frame.sampleRate);
          frame.copyTo(b.getChannelData(0),{planeIndex:0,format:'f32-planar'});
          const s=audio.createBufferSource();
          s.buffer=b;s.playbackRate.value=pace;s.connect(audio.destination);
          const time=frame.timestamp/1e6;
          // Group packets received at the same tick without mixing their samples.
          const at=Math.max(audio.currentTime,Math.abs(c.end-time)<.09?c.end:time);
          c.end=at+b.duration/pace;
          s.start(at);sources.add(s);s.onended=()=>sources.delete(s);
        }finally{frame.close();}
      },
      error(){if(token===generation){toggle(false);button.textContent='Audio decode failed';}}
    });
    decoder.configure({codec:'opus',sampleRate:48000,numberOfChannels:1});
    c.decoder=decoder;channels.set(key,c);return c;
  }
  function sync(tick,rate,speed){
    if(!enabled)return;
    if(last===null||tick<last||tick-last>rate*.4*speed||pace!==speed){
      stop();pace=speed;cursor=0;
      while(cursor<clips.length && clips[cursor].tick<tick)cursor++;
    }
    last=tick;
    try{
      while(cursor<clips.length && clips[cursor].tick<=tick+.14*rate*speed){
        const p=clips[cursor++];
        if(menu.value && menu.value!==p.speaker)continue;
        const c=channels.get(p.speaker)||channel(p.speaker);
        const data=Uint8Array.from(atob(p.data),x=>x.charCodeAt(0));
        c.decoder.decode(new EncodedAudioChunk({type:'key',data,
          timestamp:Math.round((audio.currentTime+.04+(p.tick-tick)/rate/speed)*1e6)}));
      }
    }catch{toggle(false);button.textContent='Audio decode failed';}
  }
  return {open,stop,sync,toggle};
}
