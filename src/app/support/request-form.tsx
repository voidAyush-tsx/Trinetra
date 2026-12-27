"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Props={courses?:{course:string;title:string}[];hint?:string;caseId?:string;scope:string};
export default function RequestForm({courses,hint,caseId,scope}:Props) {
  const router=useRouter();
  const [message,setMessage]=useState("");
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [sent,setSent]=useState(false);
  const attempt=useRef({body:"",key:"",busy:false});
  return <form className="space-y-6" onSubmit={async e=>{
    e.preventDefault();
    if (attempt.current.busy || pending || !message.trim()) return;
    const courseHint=new FormData(e.currentTarget).get("course");
    const body=JSON.stringify({message:message.trim(),...(!caseId && {courseHint})});
    const cacheKey="request-"+scope+"-"+(caseId??"new");
    const current=attempt.current;
    let navigating=false;
    current.busy=true;
    setPending(true);
    setError("");
    setSent(false);
    try {
      if (current.body!==body) {
        const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body));
        const hash=Array.from(new Uint8Array(bytes)).join(".");
        current.key=crypto.randomUUID();
        try {
          const stored=sessionStorage.getItem(cacheKey)?.split(":");
          if (stored?.[0]===hash && stored[1]) current.key=stored[1];
          sessionStorage.setItem(cacheKey,hash+":"+current.key);
        } catch { /* In-memory retry still works with storage disabled. */ }
        current.body=body;
      }
      const response=await fetch(caseId?`/api/cases/${caseId}/replies`:"/api/cases",{
        method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":current.key},
        body,signal:AbortSignal.timeout(15000),
      });
      if (response.status!==202) {
        setError(response.status===401?"Sign in again before retrying.":response.status===429?
          "Please wait a minute and try again.":"We couldn’t send this. Check your details and try again.");
        return;
      }
      const accepted=await response.json();
      if (!accepted.caseId) throw Error();
      try { sessionStorage.removeItem(cacheKey); } catch {}
      if (!caseId) {
        router.replace("/support/"+accepted.caseId);
        navigating=true;
        return;
      }
      current.body="";
      setMessage("");
      setSent(true);
      router.refresh();
    } catch {
      setError("Delivery unconfirmed. Retry the same text to check without sending twice.");
    } finally {
      if (!navigating) {
        current.busy=false;
        setPending(false);
      }
    }
  }}>
    {courses && <label className="block font-bold">Course
      <select className="field" name="course" disabled={pending} required
        defaultValue={courses.some(c=>c.course===hint)?hint:courses.length===1?courses[0].course:""}>
        <option value="" disabled>Choose your course</option>
        {courses.map(c=><option key={c.course} value={c.course}>{c.title}</option>)}
      </select>
    </label>}
    <label className="block font-bold">{caseId?"Reply to support":"What happened?"}
      <textarea className="field resize-y" disabled={pending} rows={caseId?3:5} required maxLength={2000}
        value={message} aria-describedby="safety" onChange={e=>{setMessage(e.target.value);setSent(false);}}
        placeholder={caseId?"Tell us what you see now.":"For example, I paid for my course but Lesson 1 is locked."}/>
    </label>
    <p id="safety" className="text-sm text-slate-600">Leave out payment details, passwords and one-time codes.</p>
    <button className="action" disabled={pending || !message.trim()}>{pending?"Sending…":caseId?"Send reply":"Send request"}</button>
    <p role="status" className={error?"text-amber-900":""}>{error || (pending?"Sending securely…":sent?"Reply received.":"")}</p>
  </form>;
}
