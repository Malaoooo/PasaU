import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import webpush from 'npm:web-push@3.6.7'
import { deliver } from './delivery.mjs'

Deno.serve(async (req: Request) => {
  const secret = Deno.env.get('PUSH_DISPATCH_SECRET')
  if (req.method !== 'POST' || !secret || req.headers.get('x-pasau-worker') !== secret)
    return new Response(null, {status:403})
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      {auth:{persistSession:false,autoRefreshToken:false}})
    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT'), Deno.env.get('VAPID_PUBLIC_KEY'), Deno.env.get('VAPID_PRIVATE_KEY'))
    const {data, error} = await db.rpc('push_jobs')
    if (error) throw error
    const ack = await deliver(data, webpush.sendNotification.bind(webpush))
    if (data.length) {
      const result = await db.rpc('push_jobs', ack)
      if (result.error) throw result.error
    }
    return Response.json({sent:ack.p_done.length,expired:ack.p_gone.length})
  } catch {
    return Response.json({message:'Delivery unavailable.'}, {status:503})
  }
})
