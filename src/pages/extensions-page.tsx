import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { DataList } from '@/components/data-list'
import { PageHeader } from '@/components/page-header'
import { RowActions } from '@/components/row-actions'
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
  const [formOpen,setFormOpen]=useState(false)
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
      setNumber('');setExtensionName('');setFormOpen(false);setNotice(created.provisioningState==='active'?'Internal extension created and provisioned.':created.provisioningState==='error'?'Internal extension created, but Asterisk could not be updated (database or reload). Retry provisioning from the extension list.':'Internal extension created. Retry provisioning from the extension list when Asterisk Realtime is available.');await queryClient.invalidateQueries({queryKey:['extensions']})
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
  const editTrunk=(trunk:SIPTrunkItem)=>{setEditingTrunkID(trunk.id);setTrunkName(trunk.name);setProvider(trunk.provider);setSipDomain(trunk.sipDomain);setOutboundProxy(trunk.outboundProxy);setAuthType(trunk.authType);setAuthUsername(trunk.authUsername||'');setPassword('');setError('');setNotice('');setFormOpen(true)}
  const saveTrunk=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setBusy(true);setError('');setNotice('')
    try{
      const payload={name:trunkName,provider,sipDomain,outboundProxy,authType,authUsername:authType==='credentials'?authUsername:'',password:authType==='credentials'?password:''}
      const response=await gatewayFetch(editingTrunkID?`/v1/sip-trunks/${editingTrunkID}`:'/v1/sip-trunks',{method:editingTrunkID?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
      if(!response.ok)throw new Error((await response.text()).trim()||'Could not save SIP trunk.')
      resetTrunkForm();setFormOpen(false);setNotice('SIP trunk saved. It remains pending until Asterisk Realtime projection is configured.');await queryClient.invalidateQueries({queryKey:['sipTrunks']})
    }catch(e){setError(e instanceof Error?e.message:'Could not save SIP trunk.')}finally{setBusy(false)}
  }
  const deleteTrunk=async(id:string)=>{
    setBusy(true);setError('')
    try{const response=await gatewayFetch(`/v1/sip-trunks/${id}`,{method:'DELETE',credentials:'same-origin'});if(!response.ok)throw new Error('Could not delete SIP trunk.');setPendingTrunk(null);if(editingTrunkID===id)resetTrunkForm();toast.success('SIP trunk deleted.');await queryClient.invalidateQueries({queryKey:['sipTrunks']})}catch(e){setError(e instanceof Error?e.message:'Could not delete SIP trunk.')}finally{setBusy(false)}
  }

  const loadError=extensionsQuery.error?.message||trunksQuery.error?.message
  const openCreate=()=>{if(view==='trunks')resetTrunkForm();setError('');setNotice('');setFormOpen(true)}
  const stateBadge=(extension:ExtensionItem)=><Badge variant="outline" className={extension.provisioningState==='active'?'border-connected/30 text-connected':extension.provisioningState==='error'?'border-fault/30 text-fault':'text-muted-foreground'}>{extension.provisioningState||'active'}</Badge>
  const trunkAuth=(trunk:SIPTrunkItem)=>trunk.authType==='ip_acl'?'IP allowlist':trunk.hasCredentials?'Credentials set':'Credentials missing'
  const loading=<div role="status" aria-label="Loading" className="space-y-3"><Skeleton className="h-9 w-full"/><Skeleton className="h-9 w-full"/></div>

  return <section className="py-6">
    <PageHeader title={view==='internal'?'Extensions':'SIP trunks'} description={view==='internal'?'Internal phone numbers that can be assigned to members.':'Connections to a carrier or SIP domain.'} action={<Button onClick={openCreate}>{view==='internal'?'Add extension':'Add trunk'}</Button>}/>
    {(loadError||(error&&!formOpen&&!pendingExtension&&!pendingTrunk))&&<p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{loadError||error}</p>}{notice&&<p role="status" className="mt-5 rounded-lg border border-connected/30 bg-connected/5 p-3 text-sm text-connected">{notice}</p>}
    <Card className="mt-6 shadow-none"><CardContent>
      {view==='internal'?<>
        {extensionsQuery.isPending&&loading}
        {!extensionsQuery.isPending&&!extensions.length&&<p className="py-6 text-sm text-muted-foreground">No internal extensions yet. Add one, then assign it to a member.</p>}
        {extensions.length>0&&<DataList label="Internal extensions" rows={extensions} rowKey={extension=>extension.id}
          columns={[{header:'Number',cell:extension=><span className="font-mono">{extension.number}</span>},{header:'Name',cell:extension=>extension.name},{header:'Provisioning',cell:stateBadge}]}
          title={extension=><><span className="shrink-0 font-mono">{extension.number}</span><span className="min-w-0 flex-1">{extension.name}</span></>}
          details={stateBadge}
          actions={extension=><RowActions label={`extension ${extension.number}`} actions={[
            {label:'Details',to:`/extensions/${extension.id}`},
            ...(extension.provisioningState!=='active'?[{label:'Retry provisioning',disabled:busy,onSelect:()=>void provisionExtension(extension.id)}]:[]),
            {label:'Delete',destructive:true,disabled:busy,onSelect:()=>{setError('');setPendingExtension(extension)}},
          ]}/>}/>}
      </>:<>
        {trunksQuery.isPending&&loading}
        {!trunksQuery.isPending&&!trunks.length&&<p className="py-6 text-sm text-muted-foreground">No SIP trunk yet. Add the domain your carrier gave you.</p>}
        {trunks.length>0&&<DataList label="SIP trunks" rows={trunks} rowKey={trunk=>trunk.id}
          columns={[{header:'Name',cell:trunk=><><span className="font-medium">{trunk.name}</span><span className="ml-2 text-xs uppercase text-muted-foreground">{trunk.provider}</span></>},{header:'SIP domain',cell:trunk=><span className="font-mono text-xs">{trunk.sipDomain}</span>},{header:'Auth',cell:trunk=><span className="text-muted-foreground">{trunkAuth(trunk)}</span>},{header:'State',cell:trunk=><Badge variant="outline">{trunk.provisioningState}</Badge>}]}
          title={trunk=>trunk.name}
          details={trunk=><><span className="basis-full break-all font-mono">{trunk.sipDomain}</span><span>{trunkAuth(trunk)}</span><Badge variant="outline">{trunk.provisioningState}</Badge></>}
          actions={trunk=><RowActions label={trunk.name} actions={[
            {label:'Edit',disabled:busy,onSelect:()=>editTrunk(trunk)},
            {label:'Delete',destructive:true,disabled:busy,onSelect:()=>{setError('');setPendingTrunk(trunk)}},
          ]}/>}/>}
      </>}
    </CardContent></Card>
    <Sheet open={formOpen} onOpenChange={open=>{if(!busy)setFormOpen(open)}}>
      <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="pr-16">
          <SheetTitle>{view==='internal'?'Add extension':editingTrunkID?'Edit SIP trunk':'Add SIP trunk'}</SheetTitle>
          <SheetDescription>{view==='internal'?'Choose a unique number and a clear display name.':editingTrunkID?'Leave the password blank to keep the stored one.':'Use the domain your carrier gave you, such as a Twilio SIP Domain.'}</SheetDescription>
        </SheetHeader>
        {error&&<p role="alert" className="mx-6 mb-4 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
        {view==='internal'?
        <form className="space-y-4 px-6 pb-6" onSubmit={event=>void createExtension(event)}>
          <div><label htmlFor="new-extension-number" className="mb-2 block text-sm font-medium">Extension number</label><Input id="new-extension-number" value={number} onChange={event=>setNumber(event.target.value.replace(/\D/g,'').slice(0,12))} inputMode="numeric" placeholder="1001" required minLength={2}/></div>
          <div><label htmlFor="new-extension-name" className="mb-2 block text-sm font-medium">Display name</label><Input id="new-extension-name" value={extensionName} onChange={event=>setExtensionName(event.target.value)} placeholder="Front desk" required maxLength={100}/></div>
          <Button className="w-full" disabled={busy||number.length<2||!extensionName.trim()}>{busy?'Creating…':'Create extension'}</Button>
          <p className="text-xs leading-5 text-muted-foreground">SIP credentials are generated automatically. Extensions stay unavailable to the web phone until Asterisk Realtime provisioning succeeds.</p>
        </form>
        :
        <form className="space-y-4 px-6 pb-6" onSubmit={event=>void saveTrunk(event)}>
          <div><label htmlFor="trunk-name" className="mb-2 block text-sm font-medium">Connection name</label><Input id="trunk-name" value={trunkName} onChange={event=>setTrunkName(event.target.value)} placeholder="Twilio Support" required maxLength={100}/></div>
          <div><label htmlFor="trunk-provider" className="mb-2 block text-sm font-medium">Provider</label><Select value={provider} onValueChange={value=>setProvider(value as 'generic'|'twilio')}><SelectTrigger id="trunk-provider" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="twilio">Twilio SIP Domain</SelectItem><SelectItem value="generic">Other SIP provider</SelectItem></SelectContent></Select></div>
      <div><label htmlFor="trunk-domain" className="mb-2 block text-sm font-medium">SIP domain</label><Input id="trunk-domain" value={sipDomain} onChange={event=>setSipDomain(event.target.value)} placeholder="example.sip.twilio.com" required autoComplete="off"/><p className="mt-1 text-xs text-muted-foreground">Enter a hostname only, without sip:, port, or path.</p></div>
          <div><label htmlFor="trunk-proxy" className="mb-2 block text-sm font-medium">Outbound proxy <span className="font-normal text-muted-foreground">(optional)</span></label><Input id="trunk-proxy" value={outboundProxy} onChange={event=>setOutboundProxy(event.target.value)} placeholder="proxy.example.com" autoComplete="off"/></div>
          <div><label htmlFor="trunk-auth" className="mb-2 block text-sm font-medium">Authentication</label><Select value={authType} onValueChange={value=>setAuthType(value as 'ip_acl'|'credentials')}><SelectTrigger id="trunk-auth" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ip_acl">IP allowlist</SelectItem><SelectItem value="credentials">Username and password</SelectItem></SelectContent></Select></div>
          {authType==='credentials'&&<><div><label htmlFor="trunk-username" className="mb-2 block text-sm font-medium">Authentication username</label><Input id="trunk-username" value={authUsername} onChange={event=>setAuthUsername(event.target.value)} required autoComplete="off"/></div><div><label htmlFor="trunk-password" className="mb-2 block text-sm font-medium">{editingTrunkID?'New password (optional)':'Password'}</label><Input id="trunk-password" type="password" value={password} onChange={event=>setPassword(event.target.value)} required={!editingTrunkID} autoComplete="new-password" minLength={12} placeholder={editingTrunkID?'Leave blank to keep current password':'12 or more characters'}/></div></>}
          <div className="flex gap-2"><Button className="flex-1" disabled={busy||!trunkName.trim()||!sipDomain.trim()||authType==='credentials'&&(!authUsername.trim()||!editingTrunkID&&password.length<12)}>{busy?'Saving…':editingTrunkID?'Save trunk':'Create trunk'}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setFormOpen(false)}>Cancel</Button></div>
          <p className="text-xs leading-5 text-muted-foreground">A new trunk stays pending until its Asterisk Realtime projection and routing rules are configured.</p>
        </form>
        }
      </SheetContent>
    </Sheet>
    <ConfirmDialog open={pendingExtension!==null} onOpenChange={open=>{if(!open)setPendingExtension(null)}} busy={busy} error={error} title={`Delete extension ${pendingExtension?.number??''}?`} description="It is removed from EchoPBX and from Asterisk, including its dialplan route." confirmLabel="Delete extension" onConfirm={()=>{if(pendingExtension)void deleteExtension(pendingExtension)}}/>
    <ConfirmDialog open={pendingTrunk!==null} onOpenChange={open=>{if(!open)setPendingTrunk(null)}} busy={busy} error={error} title="Delete this SIP trunk?" description="Its configuration and stored SIP credential are removed. Calls routed through this trunk will stop working." confirmLabel="Delete trunk" onConfirm={()=>{if(pendingTrunk)void deleteTrunk(pendingTrunk.id)}}/>
  </section>
}
