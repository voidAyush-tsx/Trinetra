"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Props = {id:string; version:number; remaining:number; allowed:boolean; age:number};

export default function Decision({id,version,remaining,allowed,age}:Props) {
  const router = useRouter();
  const [seconds,setSeconds] = useState(Math.floor(remaining/1000));
  const [message,setMessage] = useState("");
  const busy = useRef(false);
  useEffect(()=>{
    const end=performance.now()+remaining;
    const timer=setInterval(()=>{
      const left=Math.max(0,Math.floor((end-performance.now())/1000));
      setSeconds(left);
      if (!left) {
        clearInterval(timer);
        router.refresh();
      }
    },500);
    return ()=>clearInterval(timer);
  },[remaining,router]);
  const disabled = !allowed || seconds<=0 || !!message;
  return <form className="mt-4" onSubmit={async event=>{
    event.preventDefault();
    if (disabled || busy.current) return;
    const action=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const reason=String(new FormData(event.currentTarget).get("reason")).trim();
    if (!action || !reason) return;
    busy.current=true;
    setMessage("Checking the current records…");
    try {
      const response=await fetch(`/api/ops/approvals/${id}/decision`,{
        method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},
        body:JSON.stringify({action,expectedVersion:version,reason}),
      });
      setMessage(response.ok ? "Decision recorded. Refreshing…" : response.status===409 ?
        "The review changed. Refreshing…" : "Decision unavailable. Reload to check the case.");
    } catch {
      setMessage("Decision unconfirmed. Reload to check the case.");
    }
    router.refresh();
  }}>
    <div className="mb-5 flex flex-wrap justify-between gap-2 text-sm">
      <span>Evidence checked {age+Math.max(0,Math.floor(remaining/1000)-seconds)} seconds ago</span>
      <strong className="text-amber-900 tabular-nums">{seconds>0 ?
        `Expires in ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}` : "Expired"}</strong>
    </div>
    <fieldset disabled={disabled}>
      <label className="font-semibold">Decision reason
        <input name="reason" required maxLength={500} pattern=".*\S.*"
          className="mt-2 block w-full rounded-xl border border-slate-300 bg-white p-3 font-normal"
          placeholder="What did you check? Omit private details." />
      </label>
      <div className="mt-4 flex gap-3">
        <button type="submit" value="APPROVE" className="action cursor-pointer disabled:opacity-50">Approve once</button>
        <button type="submit" value="DECLINE" className="cursor-pointer rounded-xl border border-slate-300 px-5 py-3 font-bold disabled:opacity-50">Decline</button>
      </div>
    </fieldset>
    <p role="status" className="mt-3">{message}</p>
  </form>;
}
