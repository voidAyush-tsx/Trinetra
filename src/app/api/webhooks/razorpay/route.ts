import {createHmac,timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {binding} from "@/server/adapters/razorpay";
import {getConfig} from "@/server/config";
import {receiveTestEvent} from "@/server/monitor";

export const runtime="nodejs";
const limit=64*1024;
const response=(status:number)=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});
const envelope=z.object({
  entity:z.literal("event"),account_id:z.string(),
  event:z.enum(["payment.captured","payment.authorized","payment.failed","order.paid",
    "refund.created","refund.processed","refund.failed"]),
  payload:z.object({
    payment:z.object({entity:z.object({id:z.string(),order_id:z.string()})}).optional(),
    order:z.object({entity:z.object({id:z.string()})}).optional(),
    refund:z.object({entity:z.object({payment_id:z.string()})}).optional(),
  }),
});

async function raw(request:Request) {
  const reader=request.body?.getReader();
  if(!reader) return Buffer.alloc(0);
  const chunks:Uint8Array[]=[];
  let size=0;
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done) return Buffer.concat(chunks,size);
      size+=value.byteLength;
      if(size>limit) {
        void reader.cancel().catch(()=>{});
        return null;
      }
      chunks.push(value);
    }
  } finally {reader.releaseLock();}
}

export async function POST(request:Request) {
  const config=getConfig();
  if(config.PAYMENTS_MODE!=="razorpay_test") return response(404);
  const target=binding();
  const signature=request.headers.get("x-razorpay-signature")??"";
  const eventId=request.headers.get("x-razorpay-event-id")??"";
  if(!/^[\w-]{1,100}$/.test(eventId)) return response(400);
  if(!/^[a-f0-9]{64}$/i.test(signature)) return response(401);
  if(Number(request.headers.get("content-length"))>limit) return response(413);
  let event:z.infer<typeof envelope>;
  try {
    const bytes=await raw(request);
    if(!bytes) return response(413);
    const mac=createHmac("sha256",config.RAZORPAY_WEBHOOK_SECRET!).update(bytes).digest();
    if(!timingSafeEqual(mac,Buffer.from(signature,"hex"))) return response(401);
    event=envelope.parse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)));
  } catch {return response(400);}
  const {payment,order,refund}=event.payload;
  if(event.account_id!==target.account ||
    (event.event.startsWith("refund.")?!refund:!payment) ||
    (payment && (payment.entity.id!==target.paymentRef || payment.entity.order_id!==target.orderRef)) ||
    (order && order.entity.id!==target.orderRef) ||
    (refund && refund.entity.payment_id!==target.paymentRef)) return response(403);
  try {
    await receiveTestEvent(eventId);
    return response(200);
  } catch {return response(503);}
}
