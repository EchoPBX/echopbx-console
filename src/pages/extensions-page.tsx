import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { toast } from 'sonner'
import { gatewayFetch } from '@/services/gateway'
import type { ExtensionItem, SIPTrunkItem } from '@/types'

export function ExtensionsPage({ view }: { view: 'internal'|'trunks' }){
  const queryClient = useQueryClient()
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
  const [number,setNumber]=useState(''),[extensionName,setExtensionName]=useState('')
  const [editingTrunkID,setEditingTrunkID]=useState('')
  const [trunkName,setTrunkName]=useState(''),[provider,setProvider]=useState<'generic'|'twilio'>('twilio'),[sipDomain,setSipDomain]=useState(''),[outboundProxy,setOutboundProxy]=useState('')
  const [authType,setAuthType]=useState<'ip_acl'|'credentials'>('ip_acl'),[authUsername,setAuthUsername]=useState(''),[password,setPassword]=useState('')
  const [pendingExtension,setPendingExtension]=useState<ExtensionItem|null>(null),[pendingTrunk,setPendingTrunk]=useState<SIPTrunkItem|null>(null)

  const extensionsQuery=useQuery({queryKey:['extensions'],enabled:view==='internal',queryFn:async()=>{const response=await gatewayFetch('/v1/extensions',{credentials:'same-origin'});if(!response.ok)throw new Error('Could not load extensions.');return response.json() as Promise<ExtensionItem[]>}})
  const trunksQuery=useQuery({queryKey:['sipTrunks'],enabled:view==='trunks',queryFn:async()=>{const response=await gatewayFetch('/v1/sip-trunks',{credentials:'same-origin'});if(!response.ok)throw new Error('Could not load SIP trunks.');return response.json() as Promise<SIPTrunkItem[]>}})
  const extensions=extensionsQuery.data??[]
  const trunks=trunksQuery.data??[]

  const createExtension=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setBusy(true);setError('');setNotice('')
    try{
      const response=await gatewayFetch('/v1/extensions',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({number,name:extensionName})})
      if(!response.ok)throw new Error((await response.text()).trim()||'Could not create extension.')
      const created=await response.json() as ExtensionItem
      setNumber('');setExtensionName('');setNotice(created.provisioningState==='active'?'Internal extension created and provisioned.':'Internal extension created. Retry provisioning from the extension list when Asterisk Realtime is available.');await queryClient.invalidateQueries({queryKey:['extensions']})
    }catch(e){setError(e instanceof Error?e.message:'Could not create extension.')}finally{setBusy(false)}
  }
  const deleteExtension=async(extension:ExtensionItem)=>{
    setBusy(true);setError('')
    try{const response=await gatewayFetch(`/v1/extensions/${extension.id}`,{method:'DELETE',credentials:'same-origin'});if(!response.ok)throw new Error((await response.text()).trim()||'Could not delete this extension.');setPendingExtension(null);toast.success(`Extension ${extension.number} deleted.`);await queryClient.invalidateQueries({queryKey:['extensions']})}
    catch(e){setError(e instanceof Error?e.message:'Could not delete this extension.')}finally{setBusy(false)}
  }
  const provisionExtension=async(id:string)=>{
    setBusy(true);setError('');setNotice('')
    try{const response=await gatewayFetch(`/v1/extensions/${id}/provision`,{method:'POST',credentials:'same-origin'});if(!response.ok)throw new Error((await response.text()).trim()||'Could not provision extension.');setNotice('Extension provisioned in Asterisk Realtime.');await queryClient.invalidateQueries({queryKey:['extensions']})}
    catch(e){setError(e instanceof Error?e.message:'Could not provision extension.');await queryClient.invalidateQueries({queryKey:['extensions']})}finally{setBusy(false)}
  }
  const resetTrunkForm=()=>{setEditingTrunkID('');setTrunkName('');setProvider('twilio');setSipDomain('');setOutboundProxy('');setAuthType('ip_acl');setAuthUsername('');setPassword('')}
  const editTrunk=(trunk:SIPTrunkItem)=>{setEditingTrunkID(trunk.id);setTrunkName(trunk.name);setProvider(trunk.provider);setSipDomain(trunk.sipDomain);setOutboundProxy(trunk.outboundProxy);setAuthType(trunk.authType);setAuthUsername(trunk.authUsername||'');setPassword('');setNotice('Enter a new password only if you want to rotate the stored SIP credential.')}
  const saveTrunk=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setBusy(true);setError('');setNotice('')
    try{
      const payload={name:trunkName,provider,sipDomain,outboundProxy,authType,authUsername:authType==='credentials'?authUsername:'',password:authType==='credentials'?password:''}
      const response=await gatewayFetch(editingTrunkID?`/v1/sip-trunks/${editingTrunkID}`:'/v1/sip-trunks',{method:editingTrunkID?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
      if(!response.ok)throw new Error((await response.text()).trim()||'Could not save SIP trunk.')
      resetTrunkForm();setNotice('SIP trunk saved. It remains pending until Asterisk Realtime projection is configured.');await queryClient.invalidateQueries({queryKey:['sipTrunks']})
    }catch(e){setError(e instanceof Error?e.message:'Could not save SIP trunk.')}finally{setBusy(false)}
  }
  const deleteTrunk=async(id:string)=>{
    setBusy(true);setError('')
    try{const response=await gatewayFetch(`/v1/sip-trunks/${id}`,{method:'DELETE',credentials:'same-origin'});if(!response.ok)throw new Error('Could not delete SIP trunk.');setPendingTrunk(null);if(editingTrunkID===id)resetTrunkForm();toast.success('SIP trunk deleted.');await queryClient.invalidateQueries({queryKey:['sipTrunks']})}catch(e){setError(e instanceof Error?e.message:'Could not delete SIP trunk.')}finally{setBusy(false)}
  }

  return <section className="py-8">
    <h1 className="text-3xl font-semibold tracking-tight">{view==='internal'?'Extensions':'SIP trunks'}</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">{view==='internal'?'Manage internal phone extensions.':'Connect EchoPBX to a carrier or SIP domain. Trunks are not assigned to users.'}</p>
    {(error||extensionsQuery.error||trunksQuery.error)&&<p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error||extensionsQuery.error?.message||trunksQuery.error?.message}</p>}{notice&&<p role="status" className="mt-5 rounded-lg border border-connected/30 bg-connected/5 p-3 text-sm text-connected">{notice}</p>}
    {view==='internal'?<div className="mt-7 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Card className="shadow-none"><CardHeader><CardTitle className="text-base">Internal extensions</CardTitle><CardDescription>Internal endpoints can be assigned to users after they are provisioned in Asterisk Realtime.</CardDescription></CardHeader><CardContent>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="pb-3 font-medium">Number</th><th className="pb-3 font-medium">Name</th><th className="pb-3 font-medium">Provisioning</th><th className="pb-3 text-right font-medium">Actions</th></tr></thead><tbody className="divide-y divide-border">{extensions.map(extension=><tr key={extension.id}><td className="py-3 font-mono">{extension.number}</td><td className="py-3">{extension.name}</td><td className="py-3"><Badge variant="outline" className={extension.provisioningState==='active'?'border-connected/30 text-connected':extension.provisioningState==='error'?'border-fault/30 text-fault':'text-muted-foreground'}>{extension.provisioningState||'active'}</Badge></td><td className="py-2 text-right"><div className="inline-flex items-center gap-2">{extension.provisioningState!=='active'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void provisionExtension(extension.id)}>Retry provisioning</Button>}<Link className="text-sm font-medium text-connected hover:underline" to={`/extensions/${extension.id}`}>Details</Link><Button size="sm" variant="ghost" className="text-fault" disabled={busy} onClick={()=>{setError('');setPendingExtension(extension)}}>Delete</Button></div></td></tr>)}</tbody></table></div>
        {extensionsQuery.isPending&&<p className="py-6 text-sm text-muted-foreground">Loading extensions…</p>}
        {!extensions.length&&!extensionsQuery.isPending&&<p className="py-6 text-sm text-muted-foreground">No internal extensions yet.</p>}
      </CardContent></Card>
      <Card className="shadow-none"><CardHeader><CardTitle className="text-base">Create an internal extension</CardTitle><CardDescription>Choose a unique number and a clear display name.</CardDescription></CardHeader><CardContent>
        <form className="space-y-4" onSubmit={event=>void createExtension(event)}>
          <div><label htmlFor="new-extension-number" className="mb-2 block text-sm font-medium">Extension number</label><Input id="new-extension-number" value={number} onChange={event=>setNumber(event.target.value.replace(/\D/g,'').slice(0,12))} inputMode="numeric" placeholder="1001" required minLength={2}/></div>
          <div><label htmlFor="new-extension-name" className="mb-2 block text-sm font-medium">Display name</label><Input id="new-extension-name" value={extensionName} onChange={event=>setExtensionName(event.target.value)} placeholder="Front desk" required maxLength={100}/></div>
          <Button className="w-full" disabled={busy||number.length<2||!extensionName.trim()}>{busy?'Creating…':'Create extension'}</Button>
          <p className="text-xs leading-5 text-muted-foreground">SIP credentials are generated automatically. Extensions stay unavailable to the web phone until Asterisk Realtime provisioning succeeds.</p>
        </form>
      </CardContent></Card>
      </div>:<div className="mt-7 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
      <Card className="shadow-none"><CardHeader><CardTitle className="text-base">Carrier SIP domains</CardTitle><CardDescription>Configure Twilio SIP Domains or another SIP provider. Credentials are encrypted and never returned to the browser.</CardDescription></CardHeader><CardContent>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="pb-3 font-medium">Name</th><th className="pb-3 font-medium">SIP domain</th><th className="pb-3 font-medium">Auth</th><th className="pb-3 font-medium">State</th><th className="pb-3 text-right font-medium">Actions</th></tr></thead><tbody className="divide-y divide-border">{trunks.map(trunk=><tr key={trunk.id}><td className="py-3"><span className="font-medium">{trunk.name}</span><span className="ml-2 text-xs uppercase text-muted-foreground">{trunk.provider}</span></td><td className="py-3 font-mono text-xs">{trunk.sipDomain}</td><td className="py-3 text-muted-foreground">{trunk.authType==='ip_acl'?'IP allowlist':trunk.hasCredentials?'Credentials set':'Credentials missing'}</td><td className="py-3"><Badge variant="outline">{trunk.provisioningState}</Badge></td><td className="py-3 text-right"><Button size="sm" variant="ghost" disabled={busy} onClick={()=>editTrunk(trunk)}>Edit</Button><Button size="sm" variant="ghost" className="text-fault" disabled={busy} onClick={()=>{setError('');setPendingTrunk(trunk)}}>Delete</Button></td></tr>)}</tbody></table></div>
        {trunksQuery.isPending&&<p className="py-6 text-sm text-muted-foreground">Loading SIP trunks…</p>}
        {!trunks.length&&!trunksQuery.isPending&&<p className="py-6 text-sm text-muted-foreground">No SIP trunk configured yet.</p>}
      </CardContent></Card>
      <Card className="shadow-none"><CardHeader><CardTitle className="text-base">{editingTrunkID?'Edit SIP trunk':'Add a SIP trunk'}</CardTitle><CardDescription>Use the domain provided by your carrier, such as a Twilio SIP Domain.</CardDescription></CardHeader><CardContent>
        <form className="space-y-4" onSubmit={event=>void saveTrunk(event)}>
          <div><label htmlFor="trunk-name" className="mb-2 block text-sm font-medium">Connection name</label><Input id="trunk-name" value={trunkName} onChange={event=>setTrunkName(event.target.value)} placeholder="Twilio Support" required maxLength={100}/></div>
          <div><label htmlFor="trunk-provider" className="mb-2 block text-sm font-medium">Provider</label><Select value={provider} onValueChange={value=>setProvider(value as 'generic'|'twilio')}><SelectTrigger id="trunk-provider" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="twilio">Twilio SIP Domain</SelectItem><SelectItem value="generic">Other SIP provider</SelectItem></SelectContent></Select></div>
      <div><label htmlFor="trunk-domain" className="mb-2 block text-sm font-medium">SIP domain</label><Input id="trunk-domain" value={sipDomain} onChange={event=>setSipDomain(event.target.value)} placeholder="example.sip.twilio.com" required autoComplete="off"/><p className="mt-1 text-xs text-muted-foreground">Enter a hostname only, without sip:, port, or path.</p></div>
          <div><label htmlFor="trunk-proxy" className="mb-2 block text-sm font-medium">Outbound proxy <span className="font-normal text-muted-foreground">(optional)</span></label><Input id="trunk-proxy" value={outboundProxy} onChange={event=>setOutboundProxy(event.target.value)} placeholder="proxy.example.com" autoComplete="off"/></div>
          <div><label htmlFor="trunk-auth" className="mb-2 block text-sm font-medium">Authentication</label><Select value={authType} onValueChange={value=>setAuthType(value as 'ip_acl'|'credentials')}><SelectTrigger id="trunk-auth" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ip_acl">IP allowlist</SelectItem><SelectItem value="credentials">Username and password</SelectItem></SelectContent></Select></div>
          {authType==='credentials'&&<><div><label htmlFor="trunk-username" className="mb-2 block text-sm font-medium">Authentication username</label><Input id="trunk-username" value={authUsername} onChange={event=>setAuthUsername(event.target.value)} required autoComplete="off"/></div><div><label htmlFor="trunk-password" className="mb-2 block text-sm font-medium">{editingTrunkID?'New password (optional)':'Password'}</label><Input id="trunk-password" type="password" value={password} onChange={event=>setPassword(event.target.value)} required={!editingTrunkID} autoComplete="new-password" minLength={12} placeholder={editingTrunkID?'Leave blank to keep current password':'12 or more characters'}/></div></>}
          <div className="flex gap-2"><Button className="flex-1" disabled={busy||!trunkName.trim()||!sipDomain.trim()||authType==='credentials'&&(!authUsername.trim()||!editingTrunkID&&password.length<12)}>{busy?'Saving…':editingTrunkID?'Save trunk':'Create trunk'}</Button>{editingTrunkID&&<Button type="button" variant="outline" disabled={busy} onClick={resetTrunkForm}>Cancel</Button>}</div>
          <p className="text-xs leading-5 text-muted-foreground">A new trunk stays pending until its Asterisk Realtime projection and routing rules are configured.</p>
        </form>
      </CardContent></Card>
      </div>}
    <ConfirmDialog open={pendingExtension!==null} onOpenChange={open=>{if(!open)setPendingExtension(null)}} busy={busy} error={error} title={`Delete extension ${pendingExtension?.number??''}?`} description="It is removed from EchoPBX and from Asterisk, including its dialplan route." confirmLabel="Delete extension" onConfirm={()=>{if(pendingExtension)void deleteExtension(pendingExtension)}}/>
    <ConfirmDialog open={pendingTrunk!==null} onOpenChange={open=>{if(!open)setPendingTrunk(null)}} busy={busy} error={error} title="Delete this SIP trunk?" description="Its configuration and stored SIP credential are removed. Calls routed through this trunk will stop working." confirmLabel="Delete trunk" onConfirm={()=>{if(pendingTrunk)void deleteTrunk(pendingTrunk.id)}}/>
  </section>
}
