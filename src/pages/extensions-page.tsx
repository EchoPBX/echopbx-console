import { useRef, useState, type FormEvent } from 'react'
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
import { FxoLineForm, type LineSaved } from '@/components/fxo-line-form'
import { SipPasswordDialog } from '@/components/sip-password-dialog'
import { isLine } from '@/lib/lines'
import { gatewayFetch } from '@/services/gateway'
import type { ExtensionItem, SipAccount, SIPTrunkItem } from '@/types'

export function ExtensionsPage({ view }: { view: 'internal'|'trunks' }){
  const queryClient = useQueryClient()
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
  const [number,setNumber]=useState(''),[extensionName,setExtensionName]=useState('')
  const [editingTrunkID,setEditingTrunkID]=useState('')
  const [trunkName,setTrunkName]=useState(''),[provider,setProvider]=useState<SIPTrunkItem['provider']>('twilio'),[sipDomain,setSipDomain]=useState(''),[outboundProxy,setOutboundProxy]=useState('')
  const [authType,setAuthType]=useState<'ip_acl'|'credentials'>('ip_acl'),[authUsername,setAuthUsername]=useState(''),[password,setPassword]=useState('')
  const [formOpen,setFormOpen]=useState(false)
  const [pendingExtension,setPendingExtension]=useState<ExtensionItem|null>(null),[pendingTrunk,setPendingTrunk]=useState<SIPTrunkItem|null>(null)
  const [editingLine,setEditingLine]=useState<SIPTrunkItem|null>(null),[passwordFor,setPasswordFor]=useState<SIPTrunkItem|null>(null)
  // The line just added, offered a password until it has one.
  const [addedLine,setAddedLine]=useState<SIPTrunkItem|null>(null)
  // Held in component state only, for the open dialog. Not in the query cache or storage.
  const [lineAccount,setLineAccount]=useState<{name:string;account:SipAccount}|null>(null)
  const addButton=useRef<HTMLButtonElement>(null)

  const extensionsQuery=useQuery({queryKey:['extensions'],enabled:view==='internal',queryFn:async()=>{const response=await gatewayFetch('/v1/extensions',{credentials:'same-origin'});if(!response.ok)throw new Error('Could not load extensions.');return response.json() as Promise<ExtensionItem[]>}})
  const trunksQuery=useQuery({queryKey:['sipTrunks'],enabled:view==='trunks',queryFn:async()=>{const response=await gatewayFetch('/v1/sip-trunks',{credentials:'same-origin'});if(!response.ok)throw new Error('Could not load SIP trunks.');return response.json() as Promise<SIPTrunkItem[]>}})
  const extensions=extensionsQuery.data??[]
  const trunks=trunksQuery.data??[]
  const lines=trunks.filter(isLine),carriers=trunks.filter(trunk=>!isLine(trunk))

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
    catch(e){setError(e instanceof Error?e.message:'Could not delete this extension.');await queryClient.invalidateQueries({queryKey:['extensions']})}finally{setBusy(false)}
  }
  const provisionExtension=async(id:string)=>{
    setBusy(true);setError('');setNotice('')
    try{const response=await gatewayFetch(`/v1/extensions/${id}/provision`,{method:'POST',credentials:'same-origin'});if(!response.ok)throw new Error((await response.text()).trim()||'Could not provision extension.');setNotice('Extension provisioned in Asterisk Realtime.');await queryClient.invalidateQueries({queryKey:['extensions']})}
    catch(e){setError(e instanceof Error?e.message:'Could not provision extension.');await queryClient.invalidateQueries({queryKey:['extensions']})}finally{setBusy(false)}
  }
  const resetTrunkForm=()=>{setEditingLine(null);setEditingTrunkID('');setTrunkName('');setProvider('twilio');setSipDomain('');setOutboundProxy('');setAuthType('ip_acl');setAuthUsername('');setPassword('')}
  const editTrunk=(trunk:SIPTrunkItem)=>{setEditingLine(isLine(trunk)?trunk:null);setEditingTrunkID(trunk.id);setTrunkName(trunk.name);setProvider(trunk.provider);setSipDomain(trunk.sipDomain);setOutboundProxy(trunk.outboundProxy);setAuthType(trunk.authType);setAuthUsername(trunk.authUsername||'');setPassword('');setError('');setNotice('');setAddedLine(null);setFormOpen(true)}
  const saveTrunk=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setBusy(true);setError('');setNotice('')
    try{
      const payload={name:trunkName,provider,sipDomain,outboundProxy,authType,authUsername:authType==='credentials'?authUsername:'',password:authType==='credentials'?password:''}
      const response=await gatewayFetch(editingTrunkID?`/v1/sip-trunks/${editingTrunkID}`:'/v1/sip-trunks',{method:editingTrunkID?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
      if(!response.ok)throw new Error((await response.text()).trim()||'Could not save SIP trunk.')
      resetTrunkForm();setFormOpen(false);setNotice('SIP trunk saved. It remains pending until Asterisk Realtime projection is configured.');await queryClient.invalidateQueries({queryKey:['sipTrunks']})
    }catch(e){setError(e instanceof Error?e.message:'Could not save SIP trunk.')}finally{setBusy(false)}
  }
  const deleteTrunk=async(trunk:SIPTrunkItem)=>{
    setBusy(true);setError('')
    try{const response=await gatewayFetch(`/v1/sip-trunks/${trunk.id}`,{method:'DELETE',credentials:'same-origin'});if(!response.ok)throw new Error((await response.text()).trim()||'Could not delete SIP trunk.');setPendingTrunk(null);if(editingTrunkID===trunk.id)resetTrunkForm();if(addedLine?.id===trunk.id)setAddedLine(null);setNotice('');toast.success(isLine(trunk)?`Line ${trunk.name} deleted.`:'SIP trunk deleted.')}
    catch(e){setError(e instanceof Error?e.message:'Could not delete SIP trunk.')}finally{await queryClient.invalidateQueries({queryKey:['sipTrunks']});setBusy(false)}
  }
  const lineSaved=async({created,problem}:LineSaved)=>{
    setFormOpen(false);resetTrunkForm();setError(problem??'');setAddedLine(created?.provisioningState==='active'?created:null)
    setNotice(!created?(problem?'':'Line saved.'):created.provisioningState==='active'?`Line ${created.name} added. Create its password, then enter it on the GXW4108.`:'')
    if(created?.provisioningState==='error')setError(`Line ${created.name} was added, but Asterisk could not be updated. Retry it from the list.`)
    if(created?.provisioningState==='pending')setNotice(`Line ${created.name} saved. It is not in Asterisk yet: lines need tenant contexts switched on in the gateway.`)
    await queryClient.invalidateQueries({queryKey:['sipTrunks']})
  }
  const retryLine=async(line:SIPTrunkItem)=>{
    setBusy(true);setError('');setNotice('');setAddedLine(null)
    try{const response=await gatewayFetch(`/v1/sip-trunks/${line.id}/provision`,{method:'POST'});if(!response.ok)throw new Error((await response.text()).trim()||'Could not provision the line.');toast.success(`Asterisk updated for ${line.name}.`)}
    catch(e){setError(e instanceof Error?e.message:'Could not provision the line.')}finally{await queryClient.invalidateQueries({queryKey:['sipTrunks']});setBusy(false)}
  }
  // The row's menu button, or "Add trunk", takes focus back when the password dialog closes.
  const returnTo=useRef<HTMLButtonElement|null>(null)
  const askPassword=(line:SIPTrunkItem)=>{returnTo.current=document.querySelector<HTMLButtonElement>(`[aria-label="${CSS.escape(`Actions for ${line.name}`)}"]`)??addButton.current;setError('');setPasswordFor(line)}
  const createLinePassword=async(line:SIPTrunkItem)=>{
    setBusy(true);setError('')
    try{const response=await gatewayFetch(`/v1/sip-trunks/${line.id}/sip-account`,{method:'POST',headers:{Accept:'application/json'}});if(!response.ok)throw new Error((await response.text()).trim()||'Could not create a password for this line. Try again.');setLineAccount({name:line.name,account:await response.json() as SipAccount});setPasswordFor(null);setAddedLine(null);setNotice('')}
    catch(e){setError(e instanceof Error?e.message:'Could not create a password for this line. Try again.')}finally{await queryClient.invalidateQueries({queryKey:['sipTrunks']});setBusy(false)}
  }

  const loadError=extensionsQuery.error?.message||trunksQuery.error?.message
  const openCreate=()=>{if(view==='trunks')resetTrunkForm();setError('');setNotice('');setAddedLine(null);setFormOpen(true)}
  const stateBadge=(extension:ExtensionItem)=><Badge variant="outline" className={extension.provisioningState==='active'?'border-connected/30 text-connected':extension.provisioningState==='error'?'border-fault/30 text-fault':'text-muted-foreground'}>{extension.provisioningState||'active'}</Badge>
  const trunkAuth=(trunk:SIPTrunkItem)=>trunk.authType==='ip_acl'?'IP allowlist':trunk.hasCredentials?'Credentials set':'Credentials missing'
  const trunkState=(trunk:SIPTrunkItem)=><Badge variant="outline" className={trunk.provisioningState==='active'?'border-connected/30 text-connected':trunk.provisioningState==='error'?'border-fault/30 text-fault':'text-muted-foreground'}>{trunk.provisioningState}</Badge>
  const lineActions=(line:SIPTrunkItem)=><RowActions label={line.name} actions={[
    {label:'Edit',disabled:busy,onSelect:()=>editTrunk(line)},
    {label:'New password',disabled:busy,onSelect:()=>askPassword(line)},
    // A pending line is published by the same request, once tenant contexts are on.
    ...(line.provisioningState!=='active'?[{label:'Retry',disabled:busy,onSelect:()=>void retryLine(line)}]:[]),
    {label:'Delete',destructive:true,disabled:busy,onSelect:()=>{setError('');setPendingTrunk(line)}},
  ]}/>
  const loading=<div role="status" aria-label="Loading" className="space-y-3"><Skeleton className="h-9 w-full"/><Skeleton className="h-9 w-full"/></div>

  // A line cannot become another kind of trunk, or the reverse, so editing never offers it.
  const providerField=<div><label htmlFor="trunk-provider" className="mb-2 block text-sm font-medium">Provider</label><Select value={provider} onValueChange={value=>{setProvider(value as SIPTrunkItem['provider']);setError('')}}><SelectTrigger id="trunk-provider" className="w-full" disabled={busy}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="twilio">Twilio SIP Domain</SelectItem><SelectItem value="generic">Other SIP provider</SelectItem>{!editingTrunkID&&<SelectItem value="gxw4108">GXW4108 line</SelectItem>}</SelectContent></Select></div>

  return <section className="py-6">
    <PageHeader title={view==='internal'?'Extensions':'SIP trunks'} description={view==='internal'?'Internal phone numbers that can be assigned to members.':'GXW4108 phone lines, and connections to a carrier or SIP domain.'} action={<Button ref={addButton} onClick={openCreate}>{view==='internal'?'Add extension':'Add trunk'}</Button>}/>
    {(loadError||(error&&!formOpen&&!pendingExtension&&!pendingTrunk&&!passwordFor))&&<p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{loadError||error}</p>}{notice&&<div role="status" className="mt-5 flex flex-col items-start gap-3 rounded-lg border border-connected/30 bg-connected/5 p-3 text-sm text-connected sm:flex-row sm:items-center"><p className="min-w-0 sm:flex-1">{notice}</p>{addedLine&&<Button size="sm" variant="outline" className="text-foreground" disabled={busy} onClick={()=>askPassword(addedLine)}>New password</Button>}</div>}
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
        {!trunksQuery.isPending&&!trunks.length&&<p className="py-6 text-sm text-muted-foreground">No trunk yet. Add a GXW4108 line, or the domain your carrier gave you.</p>}
        {lines.length>0&&<div>
          {carriers.length>0&&<h2 className="mb-1 text-sm font-semibold">GXW4108 lines</h2>}
          <DataList label="GXW4108 lines" rows={lines} rowKey={line=>line.id}
            columns={[{header:'Name',cell:line=><span className="font-medium">{line.name}</span>},{header:'SIP user',cell:line=><span className="font-mono text-xs">{line.authUsername}</span>},{header:'Incoming calls ring',cell:line=><span className="font-mono">{line.inboundNumber}</span>},{header:'State',cell:trunkState}]}
            title={line=>line.name}
            details={line=><><span className="basis-full">SIP user <span className="font-mono">{line.authUsername}</span></span><span>Rings <span className="font-mono">{line.inboundNumber}</span></span>{trunkState(line)}</>}
            actions={lineActions}/>
          <div className="mt-3 space-y-1 text-xs leading-5 text-muted-foreground">
            {lines.some(line=>line.provisioningState==='error')&&<p>A line in error may not match what is shown here. Retry each one.</p>}
            {lines.some(line=>line.provisioningState==='pending')&&<p>A pending line is saved but not in Asterisk. Switch tenant contexts on in the gateway, then retry it.</p>}
            <p>Active means Asterisk has the line. It does not show whether the GXW4108 is connected.</p>
          </div>
        </div>}
        {carriers.length>0&&<div className={lines.length>0?'mt-8':''}>
          {lines.length>0&&<h2 className="mb-1 text-sm font-semibold">Carrier and SIP domain trunks</h2>}
          <DataList label="SIP trunks" rows={carriers} rowKey={trunk=>trunk.id}
            columns={[{header:'Name',cell:trunk=><><span className="font-medium">{trunk.name}</span><span className="ml-2 text-xs uppercase text-muted-foreground">{trunk.provider}</span></>},{header:'SIP domain',cell:trunk=><span className="font-mono text-xs">{trunk.sipDomain}</span>},{header:'Auth',cell:trunk=><span className="text-muted-foreground">{trunkAuth(trunk)}</span>},{header:'State',cell:trunkState}]}
            title={trunk=>trunk.name}
            details={trunk=><><span className="basis-full break-all font-mono">{trunk.sipDomain}</span><span>{trunkAuth(trunk)}</span>{trunkState(trunk)}</>}
            actions={trunk=><RowActions label={trunk.name} actions={[
              {label:'Edit',disabled:busy,onSelect:()=>editTrunk(trunk)},
              {label:'Delete',destructive:true,disabled:busy,onSelect:()=>{setError('');setPendingTrunk(trunk)}},
            ]}/>}/>
        </div>}
      </>}
    </CardContent></Card>
    <Sheet open={formOpen} onOpenChange={open=>{if(!busy)setFormOpen(open)}}>
      <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="pr-16">
          <SheetTitle>{view==='internal'?'Add extension':editingLine?'Edit GXW4108 line':editingTrunkID?'Edit SIP trunk':provider==='gxw4108'?'Add GXW4108 line':'Add SIP trunk'}</SheetTitle>
          <SheetDescription>{view==='internal'?'Choose a unique number and a clear display name.':editingLine?'Change the name or the number that incoming calls ring.':provider==='gxw4108'?'One analog phone line on a Grandstream GXW4108 port.':editingTrunkID?'Leave the password blank to keep the stored one.':'Use the domain your carrier gave you, such as a Twilio SIP Domain.'}</SheetDescription>
        </SheetHeader>
        {error&&<p role="alert" className="mx-6 mb-4 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
        {view==='internal'?
        <form className="space-y-4 px-6 pb-6" onSubmit={event=>void createExtension(event)}>
          <div><label htmlFor="new-extension-number" className="mb-2 block text-sm font-medium">Extension number</label><Input id="new-extension-number" value={number} onChange={event=>setNumber(event.target.value.replace(/\D/g,'').slice(0,12))} inputMode="numeric" placeholder="1001" required minLength={2}/></div>
          <div><label htmlFor="new-extension-name" className="mb-2 block text-sm font-medium">Display name</label><Input id="new-extension-name" value={extensionName} onChange={event=>setExtensionName(event.target.value)} placeholder="Front desk" required maxLength={100}/></div>
          <Button className="w-full" disabled={busy||number.length<2||!extensionName.trim()}>{busy?'Creating…':'Create extension'}</Button>
          <p className="text-xs leading-5 text-muted-foreground">SIP credentials are generated automatically. Extensions stay unavailable to the web phone until Asterisk Realtime provisioning succeeds.</p>
        </form>
        :provider==='gxw4108'?
        <div className="space-y-4 px-6 pb-6">
          {!editingLine&&providerField}
          <FxoLineForm line={editingLine} name={trunkName} onNameChange={setTrunkName} busy={busy} onBusyChange={setBusy} onSaved={lineSaved} onCancel={()=>setFormOpen(false)}/>
        </div>
        :
        <form className="space-y-4 px-6 pb-6" onSubmit={event=>void saveTrunk(event)}>
          <div><label htmlFor="trunk-name" className="mb-2 block text-sm font-medium">Connection name</label><Input id="trunk-name" value={trunkName} onChange={event=>setTrunkName(event.target.value)} placeholder="Twilio Support" required maxLength={100}/></div>
          {providerField}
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
    <ConfirmDialog open={pendingTrunk!==null} onOpenChange={open=>{if(!open)setPendingTrunk(null)}} busy={busy} error={error} title={pendingTrunk&&isLine(pendingTrunk)?`Delete line ${pendingTrunk.name}?`:'Delete this SIP trunk?'} description={pendingTrunk&&isLine(pendingTrunk)?'It is removed from EchoPBX and from Asterisk, with its SIP password. The GXW4108 port stops making and receiving calls.':'Its configuration and stored SIP credential are removed. Calls routed through this trunk will stop working.'} confirmLabel={pendingTrunk&&isLine(pendingTrunk)?'Delete line':'Delete trunk'} onConfirm={()=>{if(pendingTrunk)void deleteTrunk(pendingTrunk)}}/>
    <ConfirmDialog open={passwordFor!==null} onOpenChange={open=>{if(!open){setPasswordFor(null);setError('')}}} busy={busy} error={error} title={`New password for ${passwordFor?.name??''}?`} description="Any password it had stops working at once, and the GXW4108 port stays offline until you enter the new one. It is shown only once." confirmLabel="Create password" onConfirm={()=>{if(passwordFor)void createLinePassword(passwordFor)}}/>
    <SipPasswordDialog account={lineAccount?.account??null} line={lineAccount?.name} returnFocus={returnTo} onClose={()=>setLineAccount(null)}/>
  </section>
}
