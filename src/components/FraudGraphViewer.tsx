import React, { useMemo, useState } from 'react';
import { Download, Info, Network, Search } from 'lucide-react';
import type { FraudGraphNode, FraudGraphPayload } from '../types';

const NODE_COLORS: Record<FraudGraphNode['type'], { fill: string; stroke: string; label: string }> = {
  company: { fill: '#1d4ed8', stroke: '#60a5fa', label: 'Company Issuer' },
  offer: { fill: '#0891b2', stroke: '#22d3ee', label: 'Offer Record' },
  fingerprint: { fill: '#065f46', stroke: '#34d399', label: 'SHA-256 Fingerprint' },
  report: { fill: '#9f1239', stroke: '#fb7185', label: 'Fraud Report' },
};

export const FraudGraphViewer: React.FC<{
  graph: FraudGraphPayload | null;
}> = ({ graph }) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState('');

  const layoutPositions = useMemo(() => {
    if (!graph) return new Map<string, { x: number; y: number }>();
    const map = new Map<string, { x: number; y: number }>();
    const groups: Record<FraudGraphNode['type'], FraudGraphNode[]> = {
      company: [],
      offer: [],
      fingerprint: [],
      report: [],
    };
    for (const n of graph.nodes) {
      groups[n.type].push(n);
    }

    const columns: { type: FraudGraphNode['type']; x: number }[] = [
      { type: 'company', x: 110 },
      { type: 'offer', x: 340 },
      { type: 'fingerprint', x: 580 },
      { type: 'report', x: 780 },
    ];

    for (const col of columns) {
      const list = groups[col.type];
      const spacing = Math.max(72, 420 / Math.max(1, list.length + 1));
      list.forEach((node, i) => {
        const y = 55 + (i + 1) * (420 / (list.length + 1));
        map.set(node.id, { x: col.x, y: Math.min(430, Math.max(45, y + (i % 2 === 0 ? -4 : 4))) });
        void spacing;
      });
    }
    return map;
  }, [graph]);

  if (!graph) {
    return (
      <div className="p-8 rounded-xl bg-[#0C1529] border border-slate-800 text-xs text-slate-400">
        Loading FraudGraph Intelligence network...
      </div>
    );
  }

  const selectedNode =
    graph.nodes.find((n) => n.id === selectedNodeId) ?? graph.nodes[0] ?? null;

  const connectedEdges = selectedNode
    ? graph.links.filter((l) => l.source === selectedNode.id || l.target === selectedNode.id)
    : [];

  const q = filterQuery.trim().toLowerCase();
  const matchesFilter = (node: FraudGraphNode) =>
    !q ||
    node.label.toLowerCase().includes(q) ||
    node.id.toLowerCase().includes(q) ||
    JSON.stringify(node.attributes).toLowerCase().includes(q);

  const downloadNetworkXJson = () => {
    const blob = new Blob([JSON.stringify(graph, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'offertrust_fraudgraph_networkx.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Network className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                FraudGraph Intelligence (NetworkX Node-Link Schema)
              </h2>
              <p className="text-xs text-slate-400">
                {graph.nodes.length} nodes · {graph.links.length} edges · Interactive relationship graph
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Highlight node..."
                className="pl-8 pr-3 py-1.5 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={downloadNetworkXJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-cyan-300 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export NetworkX JSON</span>
            </button>
          </div>
        </div>

        {/* Non-accusatory disclaimer */}
        <div className="flex items-start gap-2.5 px-4 py-2.5 rounded-lg bg-[#060B18] border border-slate-800 text-xs text-slate-300">
          <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <span>{graph.graph.advisoryNotice}</span>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-300">
          {(Object.keys(NODE_COLORS) as FraudGraphNode['type'][]).map((t) => (
            <span key={t} className="inline-flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-full border"
                style={{
                  backgroundColor: NODE_COLORS[t].fill,
                  borderColor: NODE_COLORS[t].stroke,
                }}
              />
              <span>{NODE_COLORS[t].label}</span>
            </span>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Interactive SVG Network Canvas */}
          <div className="lg:col-span-8 rounded-xl bg-[#060B18] border border-slate-800 overflow-x-auto">
            <svg viewBox="0 0 880 470" className="w-full min-w-[680px] h-[420px]">
              {/* Column Headers */}
              <text x="110" y="24" textAnchor="middle" fill="#64748b" fontSize="11" fontWeight="600">
                COMPANIES
              </text>
              <text x="340" y="24" textAnchor="middle" fill="#64748b" fontSize="11" fontWeight="600">
                OFFERS
              </text>
              <text x="580" y="24" textAnchor="middle" fill="#64748b" fontSize="11" fontWeight="600">
                SHA-256 DNA
              </text>
              <text x="780" y="24" textAnchor="middle" fill="#64748b" fontSize="11" fontWeight="600">
                REPORTS
              </text>

              {/* Edges */}
              {graph.links.map((link, idx) => {
                const p1 = layoutPositions.get(link.source);
                const p2 = layoutPositions.get(link.target);
                if (!p1 || !p2) return null;
                const isSelected =
                  selectedNode &&
                  (link.source === selectedNode.id || link.target === selectedNode.id);
                const stroke =
                  link.relationship === 'FLAGGED_BY'
                    ? '#fb7185'
                    : link.relationship === 'EXACT_DUPLICATE'
                    ? '#f59e0b'
                    : link.relationship === 'SIMILAR_CONTENT'
                    ? '#38bdf8'
                    : '#334155';

                return (
                  <g key={idx}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={stroke}
                      strokeWidth={isSelected ? 2.5 : 1.3}
                      strokeDasharray={
                        link.relationship === 'SIMILAR_CONTENT' ? '5 4' : undefined
                      }
                      opacity={selectedNode && !isSelected ? 0.3 : 0.9}
                    />
                  </g>
                );
              })}

              {/* Nodes */}
              {graph.nodes.map((node) => {
                const pos = layoutPositions.get(node.id);
                if (!pos) return null;
                const style = NODE_COLORS[node.type];
                const isSelected = selectedNode?.id === node.id;
                const highlighted = matchesFilter(node);
                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-pointer"
                    opacity={highlighted ? 1 : 0.25}
                  >
                    {isSelected && (
                      <circle r="24" fill="none" stroke="#22d3ee" strokeWidth="2" opacity="0.6" />
                    )}
                    <circle
                      r={node.type === 'offer' ? 17 : 14}
                      fill={style.fill}
                      stroke={isSelected ? '#ffffff' : style.stroke}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <text
                      y="30"
                      textAnchor="middle"
                      fill="#e2e8f0"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {node.label.length > 22 ? `${node.label.slice(0, 20)}..` : node.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Node Inspector */}
          <div className="lg:col-span-4 p-4 rounded-xl bg-[#060B18] border border-slate-800 space-y-3 text-xs">
            <div className="text-slate-400 uppercase tracking-wider font-semibold text-[11px]">
              Selected Graph Node
            </div>
            {selectedNode ? (
              <div className="space-y-3">
                <div>
                  <div className="font-mono text-cyan-300 text-[11px]">{selectedNode.id}</div>
                  <div className="text-sm font-bold text-white mt-0.5">{selectedNode.label}</div>
                  <div className="text-slate-400 capitalize mt-0.5">
                    Type: {selectedNode.type} · Status: {selectedNode.status}
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-800">
                  <div className="text-slate-400 font-medium">NetworkX Attributes</div>
                  {Object.entries(selectedNode.attributes).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2">
                      <span className="text-slate-400">{k}</span>
                      <span className="font-mono text-slate-200 truncate max-w-[170px]">
                        {String(v)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-800">
                  <div className="text-slate-400 font-medium">
                    Connected Edges ({connectedEdges.length})
                  </div>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {connectedEdges.map((e, i) => (
                      <div key={i} className="p-2 rounded bg-[#0C1529] border border-slate-800/80">
                        <div className="font-mono text-[10px] text-cyan-300">{e.relationship}</div>
                        <div className="text-[11px] text-slate-300 truncate">
                          {e.source === selectedNode.id ? `→ ${e.target}` : `← ${e.source}`}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-slate-400">Click any node in the graph to inspect attributes.</div>
            )}
          </div>
        </div>
      </div>

      {/* Investigation Leads */}
      <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
        <h3 className="font-display text-base font-semibold text-white">
          Graph Investigation Leads ({graph.investigationLeads.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {graph.investigationLeads.map((lead) => (
            <div
              key={lead.id}
              className="p-4 rounded-lg bg-[#060B18] border border-slate-800 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">{lead.title}</span>
                <span
                  className={`uppercase font-mono text-[10px] px-2 py-0.5 rounded ${
                    lead.severity === 'high'
                      ? 'bg-rose-500/15 text-rose-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {lead.severity}
                </span>
              </div>
              <p className="text-slate-300 leading-relaxed">{lead.explanation}</p>
              <p className="text-[11px] text-cyan-300/90 border-t border-slate-800/80 pt-2">
                Note: {lead.nonAccusatoryNote}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
