import type { ReactNode } from 'react';

export default function ReportTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="report-table">
      <p className="table-scroll-hint">Deslizá la tabla hacia los costados para ver todas las columnas.</p>
      <div className="finance-table-scroll" tabIndex={0} role="region" aria-label={label}>
        {children}
      </div>
    </div>
  );
}
