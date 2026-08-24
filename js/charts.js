(function(){
  function setup(canvas){
    const rect=canvas.getBoundingClientRect();
    const ratio=window.devicePixelRatio||1;
    canvas.width=Math.max(300,Math.floor(rect.width*ratio));
    canvas.height=Math.floor((canvas.dataset.height?Number(canvas.dataset.height):220)*ratio);
    const ctx=canvas.getContext('2d'); ctx.scale(ratio,ratio);
    const cs=getComputedStyle(document.documentElement);
    ctx.fillStyle=cs.getPropertyValue('--ink').trim()||'#222';
    ctx.strokeStyle=cs.getPropertyValue('--ink').trim()||'#222';
    return {ctx,w:canvas.width/ratio,h:canvas.height/ratio,ink:cs.getPropertyValue('--ink').trim()||'#222',card:cs.getPropertyValue('--card').trim()||'#fff'};
  }

  function empty(ctx,w,h,text='Nessun dato'){
    ctx.clearRect(0,0,w,h); ctx.font='14px Georgia, serif'; ctx.textAlign='center'; ctx.fillText(text,w/2,h/2);
  }

  function line(canvas,points,label,unit){
    const {ctx,w,h,ink}=setup(canvas); ctx.clearRect(0,0,w,h); ctx.fillStyle=ink; ctx.strokeStyle=ink;
    if(!points || points.length<1){ empty(ctx,w,h); return; }
    const pad={l:44,r:14,t:18,b:32}; const values=points.map(p=>Number(p.value));
    let min=Math.min(...values), max=Math.max(...values); if(min===max){min-=1;max+=1;} const spread=max-min; min-=spread*.08; max+=spread*.08;
    const x=i=>pad.l+(i*(w-pad.l-pad.r)/Math.max(1,points.length-1));
    const y=v=>pad.t+(max-v)*(h-pad.t-pad.b)/(max-min);
    ctx.font='12px Georgia, serif'; ctx.textAlign='right'; ctx.textBaseline='middle';
    const tickStep=(max-min)/3; const tickDecimals=tickStep<0.01?3:(tickStep<0.1?2:1);
    for(let i=0;i<4;i++){ const v=min+(max-min)*i/3; const yy=y(v); ctx.globalAlpha=.18; ctx.beginPath();ctx.moveTo(pad.l,yy);ctx.lineTo(w-pad.r,yy);ctx.stroke();ctx.globalAlpha=1;ctx.fillText(v.toFixed(tickDecimals),pad.l-6,yy); }
    ctx.lineWidth=2.5; ctx.beginPath(); points.forEach((p,i)=>{const xx=x(i),yy=y(p.value); if(i===0)ctx.moveTo(xx,yy); else ctx.lineTo(xx,yy);}); ctx.stroke();
    points.forEach((p,i)=>{ctx.beginPath();ctx.arc(x(i),y(p.value),3,0,Math.PI*2);ctx.fill();});
    ctx.textAlign='left'; ctx.fillText(points[0].label,pad.l,h-10); ctx.textAlign='right'; ctx.fillText(points[points.length-1].label,w-pad.r,h-10);
    ctx.textAlign='left';ctx.font='600 13px Georgia, serif';ctx.fillText(`${label} (${unit})`,pad.l,12);
  }

  function pie(canvas,parts){
    const {ctx,w,h,ink,card}=setup(canvas);ctx.clearRect(0,0,w,h); const total=parts.reduce((s,p)=>s+Math.max(0,p.value),0);
    if(!total){empty(ctx,w,h,'Nessun macronutriente registrato');return;}
    const cx=Math.min(w*.34,120),cy=h/2,r=Math.min(78,h*.36); let a=-Math.PI/2;
    parts.forEach(p=>{const span=p.value/total*Math.PI*2;ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,r,a,a+span);ctx.closePath();ctx.fillStyle=p.color;ctx.fill();a+=span;});
    ctx.fillStyle=card;ctx.beginPath();ctx.arc(cx,cy,r*.56,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=ink;ctx.font='700 18px Georgia, serif';ctx.textAlign='center';ctx.fillText('Macro',cx,cy+5);
    ctx.textAlign='left';ctx.font='13px Georgia, serif'; let yy=42;
    parts.forEach(p=>{ctx.fillStyle=p.color;ctx.fillRect(w*.58,yy-10,12,12);ctx.fillStyle=ink;const pct=Math.round(p.value/total*100);ctx.fillText(`${p.label}: ${pct}%`,w*.58+20,yy);yy+=28;});
  }

  function bars(canvas,points,label){
    const {ctx,w,h,ink}=setup(canvas);ctx.clearRect(0,0,w,h);ctx.fillStyle=ink;if(!points||!points.length){empty(ctx,w,h);return;}
    const pad={l:34,r:12,t:22,b:30}; const max=Math.max(1,...points.map(p=>p.value)); const bw=(w-pad.l-pad.r)/points.length;
    ctx.font='11px Georgia, serif';ctx.textAlign='center';
    points.forEach((p,i)=>{const bh=(p.value/max)*(h-pad.t-pad.b);const x=pad.l+i*bw+bw*.18;const y=h-pad.b-bh;ctx.globalAlpha=.78;ctx.fillRect(x,y,bw*.64,bh);ctx.globalAlpha=1;ctx.fillText(p.short,x+bw*.32,h-10);});
    ctx.textAlign='left';ctx.font='600 13px Georgia, serif';ctx.fillText(label,pad.l,12);
  }

  window.ContacalCharts={line,pie,bars};
})();
