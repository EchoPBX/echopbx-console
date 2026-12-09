import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { gatewayFetch } from '@/services/gateway'
import type { UserItem } from '@/types'

export function UsersPage({ currentUserID }: { currentUserID: string }){
  const [users,setUsers]=useState<UserItem[]>([])
  const [error,setError]=useState('')
  const [busyID,setBusyID]=useState('')
  const load=()=>{gatewayFetch('/v1/users',{credentials:'same-origin'}).then(async response=>{if(!response.ok)throw new Error('You need an administrator account to view users.');setUsers((await response.json()) as UserItem[])}).catch(e=>setError(e instanceof Error?e.message:'Could not load users.'))}
  useEffect(()=>{let active=true;gatewayFetch('/v1/users',{credentials:'same-origin'}).then(async response=>{if(!response.ok)throw new Error('You need an administrator account to view users.');const items=(await response.json()) as UserItem[];if(active)setUsers(items)}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Could not load users.')});return()=>{active=false}},[])
  const remove=async(user:UserItem)=>{
    if(user.id===currentUserID)return
    if(!window.confirm(`Delete ${user.name}? Their sign-in, address book, and call history are removed. Extensions assigned to them stay available.`))return
    setBusyID(user.id);setError('')
    try{const response=await gatewayFetch(`/v1/users/${user.id}`,{method:'DELETE',credentials:'same-origin'});if(!response.ok)throw new Error((await response.text()).trim()||'Could not delete this user.');load()}
    catch(e){setError(e instanceof Error?e.message:'Could not delete this user.')}finally{setBusyID('')}
  }
  return <section className="py-8"><p className="text-sm font-medium text-connected">Configuration</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Users</h1><p className="mt-2 text-sm text-muted-foreground">Review active accounts and manage which extensions they can use.</p>
    {error&&<p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
    <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">Active users</CardTitle><CardDescription>{users.length} user{users.length===1?'':'s'} in this EchoPBX instance.</CardDescription></CardHeader><CardContent>
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="pb-3 font-medium">Name</th><th className="pb-3 font-medium">Email</th><th className="pb-3 font-medium">Role</th><th className="pb-3 text-right font-medium">Actions</th></tr></thead><tbody className="divide-y divide-border">{users.map(user=><tr key={user.id}><td className="py-3 font-medium">{user.name}</td><td className="py-3 text-muted-foreground">{user.email}</td><td className="py-3 capitalize text-muted-foreground">{user.role}</td><td className="py-3 text-right"><div className="inline-flex items-center gap-2"><Link className="font-medium text-connected hover:underline" to={`/users/${user.id}`}>View details</Link>{user.id!==currentUserID&&<Button size="sm" variant="ghost" className="text-fault" disabled={busyID===user.id} onClick={()=>void remove(user)}>Delete</Button>}</div></td></tr>)}</tbody></table></div>
      {!users.length&&!error&&<p className="py-6 text-sm text-muted-foreground">No active users found.</p>}
    </CardContent></Card>
  </section>
}
