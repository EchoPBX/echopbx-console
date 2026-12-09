import { Background, Controls, ReactFlow, type Edge, type NodeMouseHandler } from '@xyflow/react'
import '@xyflow/react/style.css'
import { RouteNode, StartNode, StepNode } from '@/components/dialplan/nodes'
import type { FlowNode } from '@/components/dialplan/model'

const nodeTypes = { route: RouteNode, step: StepNode, start: StartNode }

export function DialplanCanvas({ nodes, edges, onNodeClick }: { nodes: FlowNode[]; edges: Edge[]; onNodeClick?: NodeMouseHandler<FlowNode> }) {
  return (
    <div className="dialplan-flow h-full w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={onNodeClick}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        panOnScroll
        fitView
        fitViewOptions={{ padding: 48 }}
        minZoom={0.45}
        maxZoom={1.4}
        forceColorMode="light"
        deleteKeyCode={null}
        proOptions={{ hideAttribution: false }}
      >
        <Background gap={18} size={1.2} color="#d5e0e6" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}
