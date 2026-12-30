import { MarkerType, type Edge, type Node } from '@xyflow/react'
import type { DialplanStep, DialplanStepKind, ExtensionItem } from '@/types'
import { asteriskEndpoint } from '../../lib/endpoints'

export type RouteNodeData = { extension: string; name: string; detail: string; note?: string; readOnly?: boolean }
export type StepNodeData = { index: number; title: string; detail: string; unreachable?: boolean; fields?: { label: string; value: string }[] }
export type StartNodeData = { context: string; extension: string }
export type RouteFlowNode = Node<RouteNodeData, 'route'>
export type StepFlowNode = Node<StepNodeData, 'step'>
export type StartFlowNode = Node<StartNodeData, 'start'>
export type FlowNode = RouteFlowNode | StepFlowNode | StartFlowNode

const stepLabels: Record<DialplanStepKind, string> = {
  answer: 'Answer',
  dial: 'Ring extension',
  playback: 'Play prompt',
  wait: 'Wait',
  hangup: 'Hang up',
  goto: 'Go to',
  noop: 'Note',
  unknown: 'Asterisk application',
}

export const editableStepKinds: DialplanStepKind[] = ['answer', 'dial', 'playback', 'wait', 'goto', 'noop', 'hangup']

export function stepLabel(kind: DialplanStepKind) {
  return stepLabels[kind]
}

/** The dial target for an extension. Tenants other than 1 carry their number, so endpoints never clash. */
export function endpointID(number: string, tenantNumber: number) {
  return asteriskEndpoint(number, tenantNumber)
}

export function newStep(kind: DialplanStepKind, _context: string, extensions: ExtensionItem[], tenantNumber: number): DialplanStep {
  if (kind === 'dial') return { kind, endpointId: extensions[0] ? endpointID(extensions[0].number, tenantNumber) : '', timeout: 30 }
  if (kind === 'playback') return { kind, media: '' }
  if (kind === 'wait') return { kind, seconds: 1 }
  if (kind === 'goto') return { kind, context: '', extension: '', priority: '' }
  if (kind === 'noop') return { kind, text: '' }
  return { kind }
}

export function stepTitle(step: DialplanStep) {
  if (step.kind === 'unknown') return step.app || 'Asterisk application'
  return stepLabel(step.kind)
}

export function stepDetail(step: DialplanStep, extensions: ExtensionItem[], tenantNumber: number) {
  if (step.kind === 'dial') {
    const match = extensions.find((item) => endpointID(item.number, tenantNumber) === step.endpointId)
    const timeout = step.timeout && step.timeout !== 30 ? ` · ${step.timeout}s` : ''
    return `${match ? `${match.name} · ${match.number}` : step.endpointId || 'Choose an extension'}${timeout}`
  }
  if (step.kind === 'playback') return step.media || 'Choose a prompt'
  if (step.kind === 'wait') return `${step.seconds ?? 1} second${step.seconds === 1 ? '' : 's'}`
  if (step.kind === 'hangup') return step.cause ? `Cause ${step.cause}` : 'End the call'
  if (step.kind === 'goto') {
    const priority = gotoPriority(step)
    return step.context && step.extension && priority ? `${step.context}, ${step.extension}, ${priority}` : 'Context, extension, and priority'
  }
  if (step.kind === 'noop') return step.text || 'Add a note'
  if (step.kind === 'unknown') return step.appData || 'This step stays as it is in Asterisk'
  return 'Pick up the call'
}

export function gotoPriority(step: DialplanStep) {
  const typed = step.priority?.trim()
  if (typed) return typed
  return step.targetStep ? String(step.targetStep) : ''
}

export function isTerminal(step: DialplanStep) {
  return step.kind === 'hangup' || step.kind === 'goto'
}

export function unreachableSteps(steps: DialplanStep[]) {
  const flags = steps.map(() => false)
  let closed = false
  steps.forEach((step, index) => {
    flags[index] = closed
    if (isTerminal(step)) closed = true
  })
  return flags
}

const plainNode = { background: 'transparent', border: 'none', boxShadow: 'none', padding: 0, width: 260 }

export function contextFlow(contextName: string, routes: { extension: string; name: string; steps?: DialplanStep[] | null; readOnly: boolean; readOnlyReason?: string }[] | null | undefined): { nodes: RouteFlowNode[]; edges: Edge[] } {
  const listed = routes ?? []
  const present = new Set(listed.map((route) => route.extension))
  const nodes: RouteFlowNode[] = listed.map((route, index) => {
    const steps = route.steps ?? []
    const outside = [...new Map(steps.flatMap((step) => {
      if (step.kind !== 'goto' || !step.extension || !step.context) return []
      const inside = step.context === contextName && present.has(step.extension)
      return inside ? [] : [[`${step.context}/${step.extension}`, `${step.context} / ${step.extension}`] as const]
    })).values()]
    return {
      id: route.extension,
      type: 'route',
      position: { x: 0, y: index * 138 },
      data: {
        extension: route.extension,
        name: route.name || 'Untitled route',
        detail: route.readOnly ? 'Read only' : `${steps.length} step${steps.length === 1 ? '' : 's'}`,
        note: route.readOnlyReason || (outside.length ? `Goes to ${outside.slice(0, 2).join(' · ')}` : undefined),
        readOnly: route.readOnly,
      },
      style: plainNode,
    }
  })
  const grouped = new Map<string, number[]>()
  listed.forEach((route) => {
    ;(route.steps ?? []).forEach((step, index) => {
      if (step.kind !== 'goto' || !step.extension || step.extension === route.extension) return
      if ((step.context ?? contextName) !== contextName || !present.has(step.extension)) return
      const key = `${route.extension}->${step.extension}`
      grouped.set(key, [...(grouped.get(key) ?? []), index + 1])
    })
  })
  const edges: Edge[] = [...grouped.entries()].map(([key, steps]) => {
    const [source, target] = key.split('->')
    return {
      id: key,
      source: source ?? '',
      target: target ?? '',
      label: steps.map((step) => `step ${step}`).join(', '),
      style: { stroke: '#147d67' },
      markerEnd: { type: MarkerType.ArrowClosed, color: '#147d67', width: 16, height: 16 },
      labelStyle: { fontSize: 11, fill: '#526175' },
      labelBgStyle: { fill: '#ffffff' },
      labelBgPadding: [4, 2] as [number, number],
      labelBgBorderRadius: 4,
    }
  })
  return { nodes, edges }
}

export function routeFlow(steps: DialplanStep[], context: string, extension: string, selectedIndex: number, extensions: ExtensionItem[], tenantNumber: number): { nodes: FlowNode[]; edges: Edge[] } {
  const closed = unreachableSteps(steps)
  const nodes: FlowNode[] = [{
    id: 'start',
    type: 'start',
    position: { x: 0, y: 0 },
    data: { context, extension },
    selectable: false,
    style: plainNode,
  }]
  steps.forEach((step, index) => {
    const priority = gotoPriority(step)
    nodes.push({
      id: `step-${index}`,
      type: 'step',
      position: { x: 0, y: (index + 1) * 168 },
      selected: index === selectedIndex,
      data: {
        index,
        title: stepTitle(step),
        detail: stepDetail(step, extensions, tenantNumber),
        unreachable: closed[index],
        fields: step.kind === 'goto' ? [
          { label: 'Context', value: step.context?.trim() || '—' },
          { label: 'Extension', value: step.extension?.trim() || '—' },
          { label: 'Priority', value: priority || '—' },
        ] : undefined,
      },
      style: plainNode,
    })
  })
  const edges: Edge[] = []
  if (steps.length > 0) {
    edges.push({
      id: 'start',
      source: 'start',
      target: 'step-0',
      style: { stroke: closed[0] ? '#cbd6dd' : '#8aa0b0' },
    })
  }
  steps.forEach((step, index) => {
    if (!isTerminal(step) && index < steps.length - 1) {
      edges.push({
        id: `next-${index}`,
        source: `step-${index}`,
        target: `step-${index + 1}`,
        style: { stroke: closed[index + 1] ? '#cbd6dd' : '#8aa0b0' },
      })
    }
    if (step.kind !== 'goto' || step.context !== context || step.extension !== extension) return
    const priority = Number(gotoPriority(step))
    const target = priority - 1
    if (!Number.isInteger(priority) || target < 0 || target >= steps.length || target === index) return
    edges.push({
      id: `goto-${index}`,
      source: `step-${index}`,
      target: `step-${target}`,
      label: 'go to',
      style: { stroke: '#147d67' },
      markerEnd: { type: MarkerType.ArrowClosed, color: '#147d67', width: 16, height: 16 },
      labelStyle: { fontSize: 11, fill: '#147d67' },
      labelBgStyle: { fill: '#ffffff' },
    })
  })
  return { nodes, edges }
}
