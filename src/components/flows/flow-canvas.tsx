import { useMemo, useState, type DragEvent } from 'react'
import { Background, Controls, ReactFlow, type Edge, type OnNodesChange, type ReactFlowInstance } from '@xyflow/react'
import '@xyflow/react/style.css'
import { BlockNode, type BlockFlowNode } from '@/components/flows/block-node'
import { blockProblem, connect, hangsUp, outputs, removeBlock, variableName, variables, type BlockType, type FlowBlock, type FlowGraph, type QueueRef } from '@/lib/flows'

const nodeTypes = { block: BlockNode }
export const dragType = 'application/x-echopbx-block'

function summary(block: FlowBlock, queues: QueueRef[] | undefined): string {
  if (block.type === 'queue') return `${queues?.find(queue => queue.id === block.queue)?.name ?? 'Queue'} · priority ${block.priority}`
  if (block.type === 'ring') return `${block.extensions?.join(', ')} · ${block.seconds}s`
  if (block.type === 'play' || block.type === 'menu') return block.sound ?? ''
  if (block.type === 'ask') return `${block.digits} digits → {${variableName(block)}}`
  if (block.type === 'call') return block.number ? `Calls ${block.number}` : ''
  if (block.type === 'repeat') return `${block.tries} time${block.tries === 1 ? '' : 's'}`
  if (block.type === 'if') return `${block.check === 'caller' ? 'Caller' : `{${block.variable}}`} ${block.operator === 'is' ? 'is' : 'starts with'} ${block.value}`
  if (block.type === 'hours') return `${block.from}–${block.to} · ${block.days?.length} day${block.days?.length === 1 ? '' : 's'}`
  return ''
}

/** The drawing surface: blocks are dragged about and joined from their exits. */
export function FlowCanvas({ graph, selected, queues, onSelect, onChange, onDrop }: {
  graph: FlowGraph
  /** The queues to name queue blocks by; undefined while they are loading or after they failed. */
  queues?: QueueRef[]
  selected: string
  onSelect: (id: string) => void
  onChange: (graph: FlowGraph) => void
  onDrop: (type: BlockType, x: number, y: number) => void
}) {
  const [instance, setInstance] = useState<ReactFlowInstance<BlockFlowNode, Edge> | null>(null)
  // The library measures each node and needs the size handed back to draw its connections.
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number }>>({})
  // A new flow starts at the left, leaving room to build; a saved one is shown whole.
  const [fresh] = useState(() => graph.nodes.length === 1)
  const nodes = useMemo<BlockFlowNode[]>(() => graph.nodes.map(block => ({
    id: block.id, type: 'block', position: { x: block.x, y: block.y }, selected: block.id === selected, deletable: block.type !== 'start', measured: sizes[block.id],
    data: { block, summary: summary(block, queues), problem: blockProblem(block, variables(graph.nodes), queues), exits: outputs(block, graph.edges), hangsUp: hangsUp(block, graph.edges) },
  })), [graph, selected, sizes, queues])
  const edges = useMemo<Edge[]>(() => graph.edges.map(edge => ({
    id: `${edge.from} ${edge.out}`, source: edge.from, sourceHandle: edge.out, target: edge.to, type: 'smoothstep', style: { stroke: '#147d67', strokeWidth: 2 },
  })), [graph.edges])

  const change: OnNodesChange<BlockFlowNode> = changes => {
    let next = graph
    for (const item of changes) {
      if (item.type === 'dimensions' && item.dimensions) {
        const size = item.dimensions
        setSizes(current => ({ ...current, [item.id]: size }))
      }
      if (item.type === 'position' && item.position) {
        const { x, y } = item.position
        next = { ...next, nodes: next.nodes.map(block => block.id === item.id ? { ...block, x: Math.round(x), y: Math.round(y) } : block) }
      }
      if (item.type === 'select' && item.selected) onSelect(item.id)
      if (item.type === 'remove') { const left = removeBlock(next.nodes, next.edges, item.id); next = { nodes: left.blocks, edges: left.edges } }
    }
    if (next !== graph) onChange(next)
  }
  const drop = (event: DragEvent) => {
    const type = event.dataTransfer.getData(dragType) as BlockType
    if (!type || !instance) return
    event.preventDefault()
    const at = instance.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    onDrop(type, Math.round(at.x), Math.round(at.y))
  }

  return <div className="flow-canvas h-full w-full" onDrop={drop} onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move' }}>
    <ReactFlow<BlockFlowNode, Edge>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onInit={setInstance}
      onNodesChange={change}
      onEdgesChange={changes => {
        const gone = new Set([...changes].flatMap(item => item.type === 'remove' ? [item.id] : []))
        if (gone.size) onChange({ ...graph, edges: graph.edges.filter(edge => !gone.has(`${edge.from} ${edge.out}`)) })
      }}
      onConnect={link => { if (link.sourceHandle) onChange({ ...graph, edges: connect(graph.edges, link.source, link.sourceHandle, link.target) }) }}
      deleteKeyCode={['Backspace', 'Delete']}
      fitView={!fresh}
      defaultViewport={{ x: 32, y: 180, zoom: 0.85 }}
      fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
      minZoom={0.3}
      maxZoom={1.4}
      forceColorMode="light"
    >
      <Background gap={20} size={1.4} color="#c8d6de" />
      <Controls showInteractive={false} />
    </ReactFlow>
  </div>
}
