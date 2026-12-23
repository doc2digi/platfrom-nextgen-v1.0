import {useId,useMemo} from 'react';
import {motion,useReducedMotion} from 'motion/react';
import type {ExtendedVisualKind} from '../../../../../contracts/interactiveAsset';
import {extendedModelRegistry,extendedVisualRegistry} from '../../../../../domain/src/interactive/extendedModels';
import {colors,round,type FieldSpec,type Metric,type ModelOutput} from '../../../../../domain/src/interactive/extendedTypes';
import type {ExperimentState} from '../../../../../domain/src/interactive/models';
import type {RuntimeSession} from '../registry';
import './extendedVisual.css';
import {useSequenceMotion} from './SequenceMotion';

type Controls=Pick<RuntimeSession,'allows'|'dispatch'>;
function Field({name,field,value,runtime}:{name:string;field:FieldSpec;value:string|number;runtime:Controls}){
 const id=useId(),disabled=!runtime.allows(typeof value==='string'?'text':'parameter');
 const set=(v:string|number)=>void runtime.dispatch(typeof v==='string'?{type:'text',name,value:v}:{type:'parameter',name,value:v});
 if(field.type==='step')return <div className="xv-step-control"><span><b>{field.label}</b><small>Step {value} / {field.max}</small></span><button className="ir-primary" disabled={disabled||Number(value)>=field.max} onClick={()=>set(Number(value)+1)}>{field.label} →</button><button disabled={disabled||Number(value)===field.min} onClick={()=>set(field.min)}>{field.resetLabel??'Reset'}</button></div>;
 return <label className="xv-control" htmlFor={id}><span>{field.label}{field.type==='range'&&<strong>{value}{field.unit?' '+field.unit:''}</strong>}</span>
 {field.type==='text'?(field.multiline?<textarea rows={3} id={id} maxLength={field.maxLength} value={String(value)} readOnly={disabled} onChange={e=>set(e.target.value)}/>:<input type="text" id={id} maxLength={field.maxLength} value={String(value)} readOnly={disabled} onChange={e=>set(e.target.value)}/>):field.type==='select'?<select id={id} value={Number(value)} disabled={disabled} onChange={e=>set(Number(e.target.value))}>{field.options.map((o,i)=><option key={i} value={i}>{o}</option>)}</select>:<input type="range" id={id} min={field.min} max={field.max} step={field.step} value={Number(value)} disabled={disabled} onChange={e=>set(Number(e.target.value))}/>}
 </label>;
}
const Metrics=({items}:{items:Metric[]})=><div className="xv-metrics">{items.map((m,i)=><div key={i}><span>{m.label}</span><strong>{m.value}</strong>{m.detail&&<small>{m.detail}</small>}</div>)}</div>;
function Plot({data}:{data:Extract<ModelOutput,{kind:'plot'}>}){
 const reveal=useSequenceMotion(),reduce=useReducedMotion(),clip=useId().replace(/:/g,''),[xmin,xmax]=data.xDomain,[ymin,ymax]=data.yDomain, X=(x:number)=>78+(x-xmin)/(xmax-xmin)*510,Y=(y:number)=>288-(y-ymin)/(ymax-ymin)*230;
 const ticks=(a:number,b:number)=>Array.from({length:5},(_,i)=>a+(b-a)*i/4);
 return <><div className="xv-board"><svg viewBox="0 0 640 340" role="img" aria-label={data.title+' — '+data.xLabel+' by '+data.yLabel}>
 <defs><clipPath id={clip}><rect x="78" y="58" width="510" height="230"/></clipPath></defs>
 <rect x="78" y="58" width="510" height="230" rx="8" fill="#16243b"/>
 {ticks(ymin,ymax).map((v,i)=><g key={'y'+i}><line x1="78" x2="588" y1={Y(v)} y2={Y(v)} stroke="#364963" strokeDasharray="4 6"/><text x="68" y={Y(v)+4} textAnchor="end" fontSize="13" fill="#d5e1f4">{round(v,2)}</text></g>)}
 {ticks(xmin,xmax).map((v,i)=><g key={'x'+i}><line y1="58" y2="288" x1={X(v)} x2={X(v)} stroke="#364963" strokeDasharray="4 6"/><text x={X(v)} y="306" textAnchor="middle" fontSize="13" fill="#d5e1f4">{round(v,2)}</text></g>)}
 <text x="333" y="331" textAnchor="middle" fontSize="14" fill="#c8d6ef">{data.xLabel}</text><text x="18" y="173" transform="rotate(-90 18 173)" textAnchor="middle" fontSize="14" fill="#c8d6ef">{data.yLabel}</text>
 <g clipPath={'url(#'+clip+')'}>{data.series.map((s,i)=>s.kind==='line'?<path key={i} d={s.points.map((p,j)=>(j?'L':'M')+X(p.x)+' '+Y(p.y)).join(' ')} fill="none" stroke={s.color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1-reveal.stage(i,data.series.length)}/>:<g key={i}>{s.points.map((p,j)=><g key={j} style={{opacity:.16+.84*reveal.stage(i,data.series.length+(s.points.length>1?1:0))*(.25+.75*reveal.stage(j,s.points.length))}}><motion.circle initial={false} animate={{cx:X(p.x),cy:Y(p.y)}} transition={{duration:reduce?0:.24}} r={s.points.length===1?8:s.label==='Centers'?9:5.5} fill={s.color} stroke="#0d172b" strokeWidth="1.5"/>{p.label&&<text x={X(p.x)+7} y={Y(p.y)-7} fill="#fff" fontSize="13">{p.label}</text>}</g>)}</g>)}</g>
 </svg><div className="xv-legend">{data.series.map((s,i)=><span key={i}><i style={{background:s.color}}/>{s.label}</span>)}</div></div>
 <details className="xv-data"><summary>Read chart values</summary>{data.series.map((s,i)=><div key={i}><b>{s.label}</b><p>{s.points.slice(0,12).map(p=>`(${round(p.x,2)}, ${round(p.y,2)})`).join(' · ')}{s.points.length>12?' …':''}</p></div>)}</details></>;
}
function Bars({data}:{data:Extract<ModelOutput,{kind:'bars'}>}){
 const reveal=useSequenceMotion(),reduce=useReducedMotion(),max=Math.max(data.max??0,...data.bars.map(b=>Math.abs(b.value)),1e-9);
 return <div className="xv-board xv-bars">{data.bars.length?data.bars.map((b,i)=><div className="xv-bar-row" key={i} style={reveal.style(i,data.bars.length)}><div><b>{b.label}</b><strong>{round(b.value,3)}{data.unit&&data.unit!=='ratio'?' '+data.unit:''}</strong></div><div className="xv-bar-track"><motion.span initial={false} animate={{width:(Math.abs(b.value)/max*100)+'%'}} transition={{duration:reduce?0:.3}} style={{background:b.color??colors.purple}}/></div>{b.detail&&<small>{b.detail}</small>}</div>):<p>No matches yet. Change the input to see results.</p>}</div>;
}
function Table({data}:{data:Extract<ModelOutput,{kind:'table'}>}){
 const reveal=useSequenceMotion();
 return <div className="xv-table-wrap"><table className="xv-table"><thead><tr>{data.columns.map((c,i)=><th scope="col" key={i}>{c}</th>)}</tr></thead><tbody>{data.rows.map((row,i)=><tr key={i} style={reveal.style(i,data.rows.length)}>{row.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>{!data.rows.length&&<p style={reveal.style(0,1)}>Advance the model to generate its first result.</p>}</div>;
}
function Matrix({data}:{data:Extract<ModelOutput,{kind:'matrix'}>}){
 const reveal=useSequenceMotion(),max=Math.max(1,...data.rows.flatMap(r=>r.values));
 return <div className="xv-board xv-table-wrap"><table className="xv-matrix"><thead><tr><th/><>{data.columns.map((c,i)=><th scope="col" key={i}>{c}</th>)}</></tr></thead><tbody>{data.rows.map((row,i)=><tr key={i} style={reveal.style(i,data.rows.length)}><th scope="row">{row.label}</th>{row.values.map((v,j)=><td key={j} style={{background:i===j?'rgba(64,201,169,'+(.2+v/max*.6)+')':'rgba(232,136,167,'+(.18+v/max*.6)+')'}}>{v}</td>)}</tr>)}</tbody></table></div>;
}
function Flow({data}:{data:Extract<ModelOutput,{kind:'flow'}>}){
 const reveal=useSequenceMotion(),reduce=useReducedMotion();
 return <div className="xv-board xv-flow">{data.nodes.map((node,i)=><div className="xv-node-wrap" key={i} style={reveal.style(i,data.nodes.length)}>{i>0&&<span className="xv-connector" aria-hidden><motion.i initial={false} animate={{x:i<=data.active&&!reduce?[0,18,0]:0,opacity:i<=data.active?1:.28}} transition={{duration:.5}}/>→</span>}<motion.div initial={false} animate={{opacity:i<=data.active?1:.5,scale:i===data.active&&!reduce?1.035:1}} className={'xv-node '+(i===data.active?'active':'')}><small>{i+1}</small><b>{node.label}</b>{node.detail&&<span>{node.detail}</span>}</motion.div></div>)}</div>;
}
function Pieces({data}:{data:Extract<ModelOutput,{kind:'pieces'}>}){
 const reveal=useSequenceMotion();
 return <div className="xv-board xv-pieces">{data.pieces.slice(0,180).map((p,i)=><div key={i+':'+p.label} className="xv-piece" style={{borderColor:p.color??colors.purple,...reveal.style(i,Math.min(180,data.pieces.length))}}><b>{p.label}</b>{p.detail&&<span>{p.detail}</span>}</div>)}{!data.pieces.length&&<p>Enter text or advance the model to generate pieces.</p>}{data.pieces.length>180&&<p>Showing first 180 items.</p>}</div>;
}
function Budget({data}:{data:Extract<ModelOutput,{kind:'budget'}>}){
 const reveal=useSequenceMotion(),reduce=useReducedMotion(),total=data.segments.reduce((a,b)=>a+b.value,0),max=Math.max(data.limit,total,1),marker=30+580*data.limit/max;
 let offset=0;
 return <div className="xv-board"><svg viewBox="0 0 640 158" role="img" aria-label={`Requested ${total} of ${data.limit} tokens`}><rect x="30" y="50" width="580" height="48" rx="8" fill="#334663"/>{data.segments.map((seg,i)=>{const x=30+580*offset/max,w=580*seg.value/max;offset+=seg.value;return <motion.rect key={i} style={reveal.style(i,data.segments.length)} y="50" height="48" fill={seg.color??colors.purple} initial={false} animate={{x,width:w}} transition={{duration:reduce?0:.3}}/>;})}<line x1={marker} x2={marker} y1="37" y2="112" stroke={total>data.limit?'#ff9db0':'#fff'} strokeWidth="3" strokeDasharray="5 3"/><text x="30" y="30" fill="#d6e4f6" fontSize="17">Context capacity</text><text x="610" y="30" textAnchor="end" fill={total>data.limit?'#ffadb9':'#a9efcf'} fontWeight="700" fontSize="18">{total} / {data.limit}</text><text x="30" y="132" fill="#cfdbf0" fontSize="14">Requested input + reserved output</text><text x="610" y="132" textAnchor="end" fill="#cfdbf0" fontSize="14">Window marker</text></svg><div className="xv-legend">{data.segments.map((seg,i)=><span key={i}><i style={{background:seg.color}}/>{seg.label}: {seg.value}</span>)}</div></div>;
}
function Neuron({data}:{data:Extract<ModelOutput,{kind:'neuron'}>}){
 const reveal=useSequenceMotion();
 return <div className="xv-board"><svg viewBox="0 0 640 290" role="img" aria-label={`Weighted sum ${round(data.sum)}; ${data.activation} output ${round(data.output)}`}>
 {data.inputs.map((input,i)=>{const y=70+i*150;return <g key={i} style={reveal.style(0,4)}><motion.path d={`M112 ${y} Q195 ${y} 260 145`} fill="none" stroke={input.weight<0?'#ff99ba':'#79e3cc'} initial={false} animate={{strokeWidth:1.5+Math.abs(input.weight)*2.5}}/><circle cx="78" cy={y} r="32" fill="#34476c" stroke="#a9b7e9" strokeWidth="2"/><text x="78" y={y-6} textAnchor="middle" fill="#cedcff" fontSize="15">{input.label}</text><text x="78" y={y+12} textAnchor="middle" fill="white" fontSize="17" fontWeight="700">{input.value}</text><text x="176" y={y+(i===0?-16:23)} textAnchor="middle" fill="#dce8fc" fontSize="15">w = {input.weight}</text></g>;})}
 <g style={reveal.style(1,4)}><circle cx="312" cy="145" r="52" fill="#403c76" stroke="#baa3ff" strokeWidth="3"/><text x="312" y="133" textAnchor="middle" fill="#dfe1ff" fontSize="19">Σ + bias</text><text x="312" y="161" textAnchor="middle" fill="white" fontSize="23" fontWeight="700">{round(data.sum)}</text><path d="M312 35V90" stroke="#ffc975" strokeWidth="2" strokeDasharray="4 4"/><text x="312" y="24" textAnchor="middle" fill="#ffc975" fontSize="17">bias {data.bias}</text></g>
 <g style={reveal.style(2,4)}><path d="M364 145H430" stroke="#9fe8df" strokeWidth="3"/><circle cy="145" r="5" fill="#9fe8df" cx={367+59*reveal.stage(2,4)}/><rect x="430" y="111" width="100" height="68" rx="12" fill="#2e5960" stroke="#79e3cc"/><text x="480" y="150" textAnchor="middle" fill="#e3fff7" fontSize="16">{data.activation}</text></g><g style={reveal.style(3,4)}><path d="M530 145H562" stroke="#79e3cc" strokeWidth="3"/><circle cx="590" cy="145" r="27" fill="#2e786d" stroke="#9ee9c9"/><text x="590" y="151" textAnchor="middle" fill="white" fontSize="15" fontWeight="700">{round(data.output,2)}</text><text x="590" y="187" textAnchor="middle" fill="#dce8fc" fontSize="13">output</text></g><text x="320" y="277" textAnchor="middle" fill="#c8d6ef" fontSize="15">z = x₁w₁ + x₂w₂ + b</text></svg></div>;
}
function Fraction({data}:{data:Extract<ModelOutput,{kind:'fraction'}>}){
 const reveal=useSequenceMotion();
 return <div className="xv-board"><svg viewBox="0 0 640 180" role="img" aria-label={data.numerator+' out of '+data.denominator+' shaded equal parts'}><text x="320" y="38" textAnchor="middle" fontSize="26" fill="#e8f0ff" fontWeight="700">{data.numerator} / {data.denominator}</text>{Array.from({length:data.denominator},(_,i)=><motion.rect key={i} style={reveal.style(i,data.denominator)} x={30+i*580/data.denominator} y="62" width={580/data.denominator-1} height="64" rx={Math.min(4,200/data.denominator)} initial={false} animate={{fill:i<data.numerator?'#9ee9c9':'#34445f'}} stroke="#7c94b5"/>)}<text x="320" y="153" textAnchor="middle" fill="#c9d7ec" fontSize="15">{data.numerator} shaded · {data.denominator} equal parts</text></svg></div>;
}
function Circuit({data}:{data:Extract<ModelOutput,{kind:'circuit'}>}){
 const reveal=useSequenceMotion();
 return <div className="xv-board"><svg viewBox="0 0 640 300" role="img" aria-label={`Ideal DC circuit: ${data.voltage} volts, ${data.resistance} ohms, ${round(data.current)} amperes`}>
 <path d="M140 100H280 M360 100H500V240H140V172 M140 142V100" stroke="#83cce5" strokeWidth="5" fill="none" strokeLinecap="round"/><path d="M110 142H170 M120 172H160" stroke="#d4e8ff" strokeWidth="6" strokeLinecap="round"/><path d="M280 100l10 -18 15 36 15 -36 15 36 15 -36 10 18" stroke="#ffc975" strokeWidth="4" fill="none"/><text x="140" y="205" textAnchor="middle" fill="#d4e8ff" fontSize="17">{data.voltage} V</text><text x="320" y="65" textAnchor="middle" fill="#ffc975" fontSize="19">{data.resistance} Ω</text><text x="320" y="275" textAnchor="middle" fill="#9ee9c9" fontSize="20">I = {round(data.current)} A</text>
 {data.current>0&&<circle cx={202+58*reveal.stage(1,3)} cy="100" r="7" fill="#9ee9c9" style={reveal.style(1,3)}/>}</svg></div>;
}
function Pendulum({data}:{data:Extract<ModelOutput,{kind:'pendulum'}>}){
 const reveal=useSequenceMotion(),reduce=useReducedMotion(),length=92+data.length*48,rad=data.angle*Math.PI/180,x=320+Math.sin(rad)*length,y=35+Math.cos(rad)*length;
 return <div className="xv-board"><svg viewBox="0 0 640 310" role="img" aria-label={`Pendulum length ${data.length} meters, angle ${round(data.angle,1)} degrees, period ${round(data.period)} seconds`}><path d="M266 35H374" stroke="#91a6c8" strokeWidth="6" strokeLinecap="round"/><line x1="320" x2="320" y1="35" y2="285" stroke="#546783" strokeDasharray="5 6"/><path d={`M${320-Math.sin(Math.PI/12)*length} ${35+Math.cos(Math.PI/12)*length} A${length} ${length} 0 0 0 ${320+Math.sin(Math.PI/12)*length} ${35+Math.cos(Math.PI/12)*length}`} stroke="#647ca2" strokeDasharray="4 5" fill="none"/><motion.line style={reveal.style(0,2)} x1="320" y1="35" initial={false} animate={{x2:x,y2:y}} transition={{duration:reduce?0:.2}} stroke="#d4e8ff" strokeWidth="3"/><motion.circle style={reveal.style(1,2)} initial={false} animate={{cx:x,cy:y}} transition={{duration:reduce?0:.2}} r="17" fill="#ffce76"/><circle cx="320" cy="35" r="7" fill="#bcaaff"/><text x="22" y="40" fill="#c8d6ef" fontSize="16">L = {data.length} m</text><text x="22" y="66" fill="#9ee9c9" fontSize="16">T = {round(data.period)} s</text></svg></div>;
}
export function ExtendedVisual({kind,state,runtime,hiddenControls=[]}:{kind:ExtendedVisualKind;state:ExperimentState;runtime:Controls;hiddenControls?:readonly string[]}){
 const reveal=useSequenceMotion(),spec=extendedVisualRegistry[kind],model=extendedModelRegistry[spec.model];
 const stateKey=JSON.stringify(state);
 const data=useMemo(()=>model.derive(JSON.parse(stateKey))[spec.output],[model,stateKey,spec.output]);
 if(!data)return <p role="alert">This visualization output is unavailable.</p>;
 return <div className="xv">
 {spec.controls.some(key=>!hiddenControls.includes(key))&&<div className="xv-controls">{spec.controls.filter(key=>!hiddenControls.includes(key)).map(key=><Field key={key} name={key} field={model.fields[key]} value={state[key]} runtime={runtime}/>)}</div>}
 <div className="xv-title">{data.title}</div>
 {data.kind==='plot'?<Plot data={data}/>:data.kind==='bars'?<Bars data={data}/>:data.kind==='table'?<Table data={data}/>:data.kind==='matrix'?<Matrix data={data}/>:data.kind==='flow'?<Flow data={data}/>:data.kind==='pieces'?<Pieces data={data}/>:data.kind==='text'?<div className="xv-evidence"><p style={reveal.style(0,(data.sections?.length??0)+1)}>{data.text}</p>{data.sections?.map((s,i)=><section key={i} style={reveal.style(i+1,data.sections!.length+1)}><b>{s.label}</b><p>{s.text}</p></section>)}</div>:data.kind==='budget'?<Budget data={data}/>:data.kind==='neuron'?<Neuron data={data}/>:data.kind==='fraction'?<Fraction data={data}/>:data.kind==='circuit'?<Circuit data={data}/>:data.kind==='pendulum'?<Pendulum data={data}/>:null}
 {data.metrics&&<div style={reveal.style(2,3)}><Metrics items={data.metrics}/></div>}
 {data.note&&<p className="xv-note">{data.note}</p>}<p className="xv-note">{model.limitation}</p>
 </div>;
}
