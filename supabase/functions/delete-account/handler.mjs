// Keep the privileged client separate from the student's JWT. Never accept a target user ID.
const headers = {
  'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'cache-control': 'no-store'
}
const result = (status, message) => Response.json({ message }, { status, headers })
export async function handleDeletion(req, signedClient, serverClient) {
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (req.method !== 'POST') return result(405, 'POST required.')
  const token = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') || '')?.[1]
  if (!token) return result(401, 'Sign in again.')
  const input = await req.json().catch(() => null)
  if (input?.confirm !== 'DELETE' || Object.keys(input).length !== 1) return result(400, 'Confirmation required.')
  try {
    const db = signedClient(token)
    const {data, error} = await db.auth.getUser(token)
    if (error || !data?.user?.id) return result(401, 'Sign in again.')
    const id = data.user.id
    const {data: manifest, error: denied} = await db.rpc('deletion_manifest')
    if (denied || manifest?.uid !== id || !Array.isArray(manifest.files))
      return result(403, 'Sign in again and confirm deletion within 10 minutes.')
    const admin = serverClient()
    for (const bucket of ['avatars', 'listing-photos', 'chat-photos']) {
      const paths = manifest.files.filter(f => f.bucket === bucket).map(f => f.name)
      for (let i=0; i<paths.length; i+=100) {
        const response = await admin.storage.from(bucket).remove(paths.slice(i,i+100))
        if (response.error) return result(503, 'File cleanup was incomplete. Some files may have been removed. Try again.')
      }
    }
    const removed = await admin.auth.admin.deleteUser(id)
    if (removed.error) return result(503, 'Account deletion failed after file cleanup. Try again.')
    return result(200, 'Account deleted.')
  } catch {
    return result(503, 'Deletion was interrupted. Check your account before retrying.')
  }
}
