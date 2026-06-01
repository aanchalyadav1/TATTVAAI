import { useState } from "react";
import { MindmapNode as MindmapNodeType, MindmapData } from "@workspace/api-client-react/src/generated/api.schemas";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronRight, ChevronDown } from "lucide-react";

export function MindmapViewer({ data }: { data: MindmapData }) {
  return (
    <div className="w-full h-full overflow-auto bg-card/20 rounded-2xl p-6">
      <div className="min-w-max pb-8">
        <Node node={data.root} isRoot={true} defaultExpanded={true} />
      </div>
    </div>
  );
}

function Node({ node, isRoot = false, defaultExpanded = false }: { node: MindmapNodeType, isRoot?: boolean, defaultExpanded?: boolean }) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const hasChildren = node.children && node.children.length > 0;

  return (
    <div className={`flex flex-col ${isRoot ? "" : "ml-8 mt-2 border-l border-white/10 pl-6 relative"}`}>
      {!isRoot && (
        <div className="absolute left-0 top-6 w-6 border-b border-white/10" />
      )}
      
      <div className="flex items-start gap-2 relative z-10">
        {hasChildren ? (
          <button 
            onClick={() => setIsExpanded(!isExpanded)}
            className={`mt-1.5 shrink-0 w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
              isExpanded ? "bg-primary/20 text-primary" : "bg-white/5 text-muted-foreground hover:bg-white/10 hover:text-foreground"
            }`}
          >
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        ) : (
          <div className="mt-1.5 shrink-0 w-6 h-6 flex items-center justify-center">
            <div className="w-1.5 h-1.5 rounded-full bg-white/20" />
          </div>
        )}

        <div 
          className={`px-5 py-3 rounded-2xl border transition-all ${
            isRoot 
              ? "bg-primary/10 border-primary/30 shadow-[0_0_20px_rgba(var(--primary),0.15)]" 
              : hasChildren
                ? "bg-card/60 border-white/10 hover:border-primary/30"
                : "bg-card/30 border-white/5 hover:border-white/20"
          }`}
          onClick={() => hasChildren && setIsExpanded(!isExpanded)}
        >
          <div className={`font-medium ${isRoot ? "text-xl text-primary" : "text-foreground"}`}>
            {node.label}
          </div>
          {node.description && (
            <div className={`mt-1 text-sm ${isRoot ? "text-primary/70" : "text-muted-foreground"} max-w-md leading-relaxed`}>
              {node.description}
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {isExpanded && hasChildren && (
          <motion.div
            initial={{ opacity: 0, height: 0, x: -10 }}
            animate={{ opacity: 1, height: "auto", x: 0 }}
            exit={{ opacity: 0, height: 0, x: -10 }}
            transition={{ duration: 0.2 }}
          >
            {node.children!.map((child) => (
              <Node key={child.id} node={child} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
