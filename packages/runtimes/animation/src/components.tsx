import React from 'react';
import {stateAt,type Scene,type Element} from './engine';
export const kinds=['Document','ChunkGroup','Vector','VectorSpace','DataFlow','PromptBuilder','StreamingText','TokenSequence','AttentionMatrix','NeuralNetwork','BarChart','Node'] as const;
export function Visual({e,s,t}:{e:Element,s:Scene,t:number}){
 const a=stateAt(e,s.actions,t), w=e.w??160,h=e.h??100,c=e.fill??'#38bdf8',x=e.x??0,y=e.y??0, labels=e.labels??[], values=e.values??[], p=Math.max(0,Math.min(1,(t-(e.start??0))/(e.effectDuration??2))), u=p*p*(3-2*p);
 const text=(xx:number,yy:number,v:string,size=13,color='#e2e8f0',key?:number)=><text key={key} x={xx} y={yy} textAnchor="middle" fontSize={size} fill={color}>{v}</text>;
 const panel=(xx:number,yy:number,ww:number,hh:number)=><rect x={xx} y={yy} width={ww} height={hh} rx={8} fill={c} fillOpacity={.09} stroke={c} strokeOpacity={.7}/>;
 let content:React.ReactNode;
 switch(e.type){
 case 'rect': content=<rect x={0} y={0} width={w} height={h} fill={e.fill??'none'} stroke={e.stroke??'none'}/>;break;
 case 'circle': content=<circle cx={0} cy={0} r={e.r??12} fill={e.fill??'none'} stroke={e.stroke??'none'}/>;break;
 case 'line': content=<line x1={0} y1={0} x2={(e.x2??x)-x} y2={(e.y2??y)-y} stroke={e.stroke??c} strokeWidth={1.5}/>;break;
 case 'path': content=<path d={e.d??''} fill={e.fill??'none'} stroke={e.stroke??c} strokeWidth={1.5}/>;break;
 case 'text': content=text(0,0,e.text??'',e.size??14,e.fill??'#e2e8f0');break;
 case 'Document': content=<>{panel(0,0,w,h)}{text(w/2,22,e.text??'Document',14,c)}{[0,1,2,3].map(i=><path key={i} d={`M18 ${36+i*11} H${w-18-(i%2)*18}`} stroke={c} strokeWidth="2" opacity={.55}/>)}</>;break;
 case 'ChunkGroup': content=<>{labels.map((l,i)=>{let yy=(h/labels.length)*i;return <g key={i} transform={`translate(${(1-u)*-55} ${yy*u})`} opacity={u}>{panel(0,0,w,h/labels.length-5)}{text(w/2,(h/labels.length-5)/2+4,l,12)}</g>})}</>;break;
 case 'Vector': content=<>{text(w/2,15,e.text??'Embedding',14,c)}{values.map((v,i)=>{let ww=w/values.length;return <g key={i}>{panel(i*ww+2,30,ww-4,40)}<rect x={i*ww+5} y={67-32*Math.abs(v)*u} width={ww-10} height={32*Math.abs(v)*u} fill={c} opacity={.45}/>{text(i*ww+ww/2,54,(v*u).toFixed(2),11)}</g>})}</>;break;
 case 'DataFlow': {const dx=(e.x2??x+w)-x,dy=(e.y2??y)-y;content=<><path d={`M0 0 L${dx} ${dy}`} stroke={c} strokeOpacity=".5" strokeWidth="2"/>{Array.from({length:6},(_,i)=>{let f=(t*.65+i/6)%1;return <circle key={i} cx={dx*f} cy={dy*f} r="3" fill={c} opacity={.4+.6*Math.sin(f*Math.PI)}/>})}</>;break;}
 case 'VectorSpace': content=<>{panel(0,0,w,h)}{labels.map((l,i)=>{let px=35+(w-70)*((i*37%97)/97),py=40+(h-70)*((i*53%89)/89),selected=values[i]===1;return <g key={i} opacity={u} transform={`translate(${(1-u)*(w/2-px)} ${(1-u)*(h/2-py)})`}>{selected&&<><line x1={w/2} y1={h/2} x2={px} y2={py} stroke={c} strokeDasharray="4 4"/><circle cx={px} cy={py} r={10+Math.sin(t*5)*3} stroke={c} fill="none"/>{[0,1,2].map(j=>{const f=(t*.8+j/3)%1;return <circle key={j} cx={px+(w/2-px)*f} cy={py+(h/2-py)*f} r="2.5" fill={c}/>})}</>}<circle cx={px} cy={py} r="5" fill={selected?'#34d399':c}/>{text(px,py+15,l,10)}</g>})}{values.includes(1)&&<><circle cx={w/2} cy={h/2} r="6" fill="white"/>{text(w/2,h/2-12,'Query',11)}</>}</>;break;
 case 'PromptBuilder': content=<>{panel(0,0,w,h)}{labels.map((l,i)=><g key={i} opacity={Math.max(0,Math.min(1,p*labels.length-i))} transform={`translate(${(1-u)*(i-1)*70} ${i*32+10})`}>{panel(10,0,w-20,27)}{text(w/2,18,l,12)}</g>)}</>;break;
 case 'StreamingText': content=<>{panel(0,0,w,h)}{labels.map((l,i)=>text(w/2,24+i*21,l.slice(0,Math.max(0,Math.floor((p*labels.length-i)*l.length))),13,undefined,i))}</>;break;
 case 'TokenSequence': content=<>{labels.map((l,i)=>{let ww=w/labels.length;return <g key={i} opacity={Math.max(0,Math.min(1,p*labels.length-i))}>{panel(i*ww+3,0,ww-6,42)}{text(i*ww+ww/2,26,l,14)}</g>})}</>;break;
 case 'AttentionMatrix': {let n=labels.length,cell=Math.min((w-55)/n,(h-35)/n);content=<>{labels.map((l,i)=><g key={i}>{text(55+i*cell+cell/2,18,l,11)}{text(25,30+i*cell+cell/2+4,l,11)}{labels.map((_,j)=>{let v=values[i*n+j]??0;return <g key={j}><rect x={55+j*cell} y={30+i*cell} width={cell-3} height={cell-3} rx="4" fill={c} fillOpacity={.06+v*u*.85}/>{text(55+j*cell+cell/2,30+i*cell+cell/2+4,v===0?'—':Math.round(v*100)+'%',11)}</g>})}</g>)}</>;break;}
 case 'NeuralNetwork': content=<>{[0,1,2].flatMap(i=>[0,1,2].map(j=><line key={i+':'+j} x1={20} y1={20+i*(h-40)/2} x2={w-20} y2={20+j*(h-40)/2} stroke={c} opacity={.15+.5*Math.abs(Math.sin(t*4+i+j))}/>))}{[20,w-20].flatMap((xx,i)=>[0,1,2].map(j=><circle key={i+':'+j} cx={xx} cy={20+j*(h-40)/2} r="8" fill={c}/>))}</>;break;
 case 'BarChart': content=<>{labels.map((l,i)=>{let yy=i*h/labels.length,v=values[i]??0;return <g key={i}>{text(55,yy+15,l,11)}<rect x="115" y={yy+3} width={Math.max(0,(w-155)*v*u)} height="17" rx="4" fill={c}/>{text(w-19,yy+15,v.toFixed(2),11)}</g>})}</>;break;
 default:content=<>{panel(0,0,w,h)}{text(w/2,h/2+4,e.text??'Node',Math.min(14,Math.max(8,(w-12)/Math.max(1,(e.text??'Node').length)*1.65)),c)}</>;
 }
 return <g opacity={a.opacity} style={{
  transform:`translate(${x+a.x}px, ${y+a.y}px) scale(${a.scale}) rotate(${a.rotate}deg)`,
  transformOrigin:'center',
  transformBox:'fill-box',
 }}>{content}</g>;
}
