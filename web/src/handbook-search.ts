import {useEffect,useState} from 'react';
import {getJson} from './api';
export interface RankedMatch {id:string; reason:string; rank:number}
export interface SearchConnection {path:string;capture?:string}
export function useHandbookRanking(connection:SearchConnection|undefined,query:string,source=false,short=false) {
  const [result,setResult]=useState<{key:string;rows:RankedMatch[]}>();
  const path=connection?.path;
  const capture=connection?.capture;
  const key=JSON.stringify([path,query,source,short,capture]);
  useEffect(()=>{
    if(!path || !query.trim())return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      const params=new URLSearchParams({q:query,source:String(source),short:String(short)});
      if (capture) params.set('capture',capture);
      getJson<RankedMatch[]>(path+'/context/search?'+params,{signal:controller.signal})
        .then(rows=>{if(!controller.signal.aborted)setResult({key,rows});}).catch(()=>{});
    },100);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[key,path,query,source,short,capture]);
  return result?.key===key ? result.rows : undefined;
}
