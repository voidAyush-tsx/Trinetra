"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function Live({id,sequence,state}:{id:string;sequence:number;state:string}) {
  const router=useRouter();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const terminal=["closed","explained","handoff","needs_identity"].includes(state.toLowerCase());
    if (terminal) {
      // A reply from another context can reopen the case while this view is hidden.
      const revisit=()=>{ if (!document.hidden) router.refresh(); };
      document.addEventListener("visibilitychange",revisit);
      return ()=>document.removeEventListener("visibilitychange",revisit);
    }
    let cursor=sequence, delay=1500, stopped=false, running=false;
    let timer:ReturnType<typeof setTimeout>;
    const controller=new AbortController();
    async function check() {
      if (stopped || document.hidden || running) return;
      running=true;
      try {
        const path=id==="queue"?"/api/ops/queue":`/api/cases/${id}/events`;
        const res=await fetch(`${path}?after=${cursor}`,
          {cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
        if ([401,403,404].includes(res.status)) {
          stopped=true;
          router.refresh();
          return;
        }
        if (!res.ok) throw Error();
        const {events}=await res.json() as {events:{sequence:number}[]};
        if (stopped) return;
        const next=Math.max(cursor,...events.map(e=>e.sequence));
        // Reconstruct from scoped server data. Duplicate sequences never append a second row.
        if (next>cursor) {
          cursor=next;
          router.refresh();
        }
        delay=1500;
        setFailed(false);
      } catch {
        if (!stopped) { setFailed(true); delay=Math.min(30000,delay*2); }
      } finally {
        running=false;
        if (!stopped && !document.hidden) timer=setTimeout(check,delay);
      }
    }
    function visibility() {
      clearTimeout(timer);
      if (!document.hidden) void check();
    }
    timer=setTimeout(check,delay);
    document.addEventListener("visibilitychange",visibility);
    return ()=>{
      stopped=true;
      clearTimeout(timer);
      controller.abort();
      document.removeEventListener("visibilitychange",visibility);
    };
  },[id,sequence,state,router]);
  return failed?<p role="status" className="my-4 text-amber-900">Updates paused. Reconnecting…</p>:null;
}
