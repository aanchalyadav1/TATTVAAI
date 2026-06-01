import { Layout } from "@/components/layout";
import { useRoute, Link } from "wouter";
import { useGetSession, useExportSession } from "@workspace/api-client-react";
import { ExportInputFormat } from "@workspace/api-client-react/src/generated/api.schemas";
import { Button } from "@/components/ui/button";
import { FileText, FileIcon, FileJson, Presentation, ArrowLeft, Loader2 } from "lucide-react";
import { useState } from "react";

export default function ExportPage() {
  const [, params] = useRoute("/export/:id");
  const id = params?.id;

  const { data: session } = useGetSession(id || "", { query: { enabled: !!id } });
  const exportMutation = useExportSession();
  const [downloading, setDownloading] = useState<ExportInputFormat | null>(null);

  const handleExport = (format: ExportInputFormat) => {
    if (!id) return;
    setDownloading(format);
    
    exportMutation.mutate(
      { id, data: { format } },
      {
        onSuccess: (result) => {
          // In a real app we would trigger download here with result.downloadUrl
          window.open(result.downloadUrl, '_blank');
          setDownloading(null);
        },
        onError: () => {
          setDownloading(null);
        }
      }
    );
  };

  return (
    <Layout>
      <div className="container mx-auto px-4 py-12 max-w-3xl flex flex-col items-center">
        <Link href={`/results/${id}`} className="self-start mb-8 text-muted-foreground hover:text-primary flex items-center gap-2 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Results
        </Link>

        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold tracking-tight mb-4">Export Research Package</h1>
          <p className="text-lg text-muted-foreground">
            {session?.query}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
          <ExportCard 
            title="Executive PDF"
            description="Beautifully formatted PDF report with citations."
            icon={<FileText className="w-8 h-8" />}
            format="pdf"
            loading={downloading === "pdf"}
            onClick={() => handleExport("pdf")}
          />
          <ExportCard 
            title="Presentation"
            description="PowerPoint deck ready for your next meeting."
            icon={<Presentation className="w-8 h-8" />}
            format="pptx"
            loading={downloading === "pptx"}
            onClick={() => handleExport("pptx")}
          />
          <ExportCard 
            title="Word Document"
            description="Editable DOCX format for further refinement."
            icon={<FileIcon className="w-8 h-8" />}
            format="docx"
            loading={downloading === "docx"}
            onClick={() => handleExport("docx")}
          />
          <ExportCard 
            title="Raw Data"
            description="Complete JSON payload of all agent outputs."
            icon={<FileJson className="w-8 h-8" />}
            format="json"
            loading={downloading === "json"}
            onClick={() => handleExport("json")}
          />
        </div>
      </div>
    </Layout>
  );
}

function ExportCard({ 
  title, description, icon, format, loading, onClick 
}: { 
  title: string, description: string, icon: React.ReactNode, format: ExportInputFormat, loading: boolean, onClick: () => void 
}) {
  return (
    <button 
      onClick={onClick}
      disabled={loading}
      className="p-6 rounded-2xl bg-card border border-white/5 hover:border-primary/50 hover:bg-white/5 transition-all text-left group flex flex-col items-start h-full disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <div className="p-3 rounded-xl bg-primary/10 text-primary mb-4 group-hover:scale-110 transition-transform">
        {loading ? <Loader2 className="w-8 h-8 animate-spin" /> : icon}
      </div>
      <h3 className="text-xl font-semibold mb-2">{title}</h3>
      <p className="text-muted-foreground text-sm">{description}</p>
    </button>
  );
}
