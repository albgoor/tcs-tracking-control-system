import { useState } from 'react';
import { FileDown, Printer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui';

async function fetchAuthed(url: string): Promise<Response> {
  const token = localStorage.getItem('tcs_access_token');
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Export failed (${res.status})`);
  return res;
}

/** CSV download + printable-HTML export actions for the active report tab. */
export function ExportMenu({
  csvUrl,
  htmlUrl,
  filename = 'report.csv',
}: {
  csvUrl: string;
  htmlUrl?: string;
  filename?: string;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<'csv' | 'html' | null>(null);

  const downloadCsv = async () => {
    setBusy('csv');
    try {
      const res = await fetchAuthed(csvUrl);
      const blob = await res.blob();
      const anchor = document.createElement('a');
      anchor.href = URL.createObjectURL(blob);
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(anchor.href);
    } catch {
      toast.error(t('reports.exportFailed'));
    } finally {
      setBusy(null);
    }
  };

  const openHtml = async () => {
    if (!htmlUrl) return;
    setBusy('html');
    try {
      const res = await fetchAuthed(htmlUrl);
      const html = await res.text();
      const win = window.open('', '_blank');
      if (!win) {
        toast.error(t('reports.printBlocked'));
        return;
      }
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      win.print();
    } catch {
      toast.error(t('reports.exportFailed'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        onClick={() => void downloadCsv()}
        disabled={busy !== null}
      >
        <FileDown size={15} />
        {t('reports.exportCsv')}
      </Button>
      {htmlUrl ? (
        <Button
          variant="secondary"
          onClick={() => void openHtml()}
          disabled={busy !== null}
        >
          <Printer size={15} />
          {t('reports.exportHtml')}
        </Button>
      ) : null}
    </div>
  );
}
