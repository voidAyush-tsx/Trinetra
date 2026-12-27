"use client";
import {useState} from "react";

const delayed:Record<string,string>={APPROVAL_EXPIRY:"EXPIRE",REFUND_WHILE_WAITING:"REFUND",DUPLICATE:"DUPLICATE"};
export default function Controls({scenarios}:{scenarios:string[]}) {
  const [run,setRun]=useState<{id:string;scenario:string;learnerPath:string}>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const fault=run && delayed[run.scenario];
  async function post(path:string,body:object) {
    setBusy(true);
    try {
      const res=await fetch("/api/demo/runs"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if(!res.ok) throw Error();
      if(!path) setRun(await res.json());
      setMessage(path?"Simulation applied.":"Run ready. Copy the learner link into a private window.");
    } catch {setMessage("Unavailable. Check the run and case state before retrying.");}
    finally {setBusy(false);}
  }
  return <section className="surface mt-6 grid gap-4">
    <h2 className="text-xl font-bold">Manager · Synthetic scenarios</h2>
    <form className="flex flex-wrap gap-3" onSubmit={e=>{
      e.preventDefault();
      void post("",{scenario:new FormData(e.currentTarget).get("scenario")});
    }}>
      <label>Scenario <select name="scenario" className="rounded-lg border p-2">
        {scenarios.map(s=><option key={s} value={s}>{s.toLowerCase().replaceAll("_"," ")}</option>)}
      </select></label>
      <button disabled={busy} className="action">Start scenario</button>
    </form>
    <p role="status">{message}</p>
    {run && <a className="back-link" href={run.learnerPath}>Learner link · {run.scenario.replaceAll("_"," ")}</a>}
    {run && fault && message!=="Simulation applied." && <button className="action" disabled={busy}
      onClick={()=>post("/"+run.id+"/faults",{fault})}>
      {fault==="DUPLICATE"?"Repeat after report":fault==="EXPIRE"?"Expire pending review":"Simulate refund during review"}
    </button>}
  </section>;
}
