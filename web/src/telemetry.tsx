import {useState} from 'react';
import {getJson,errorText} from './api';
interface Events {state:string;range?:string;source?:string;events:{at?:string;status?:number;duration_ms?:number;rule?:string}[]}
export function Telemetry({id,path}:{id:string;path?:string}){
  const [result,setResult]=useState<Events>();
  const [error,fail]=useState('');
  async function read(){
    try{fail('');setResult(await getJson<Events>(path+'/telemetry?id='+encodeURIComponent(id)));}catch(e){fail(errorText(e));}
  }
  return <details className="hb-block"><summary>Runtime diagnostics</summary>
    {path ? <button className="button" onClick={()=>void read()}>Check recent telemetry</button> : <p>No telemetry source connected to this view.</p>}
    {error && <p role="alert">{error}</p>}
    {result && <><p>{result.state} {result.source} {result.range}</p>
      {result.state==='Connected' && !result.events.length && <p>No matching events in this period.</p>}
      <ul>{result.events.map((e,i)=><li key={i}>{e.at} · {e.status ?? 'Unknown status'} · {e.duration_ms==null?'Duration unknown':e.duration_ms+' ms'} {e.rule}</li>)}</ul></>}
  </details>;
}
