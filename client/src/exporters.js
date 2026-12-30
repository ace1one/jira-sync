/**
 * Report exporters — the SAME rows + columns + meta definitions used by the
 * old CSV export, rendered as Excel (.xlsx) or PDF so every report page can
 * offer both from one "Export" button.
 *
 * The heavy libraries (xlsx, jspdf) are loaded on demand via dynamic import,
 * so they never weigh down the initial page load.
 *
 * columns: { label: string, get?: (row) => any, key?: string }[]
 * meta:    { report?: string, scope?: string, range?: string, members?: string }
 */

function metaPairs(meta = {}) {
  const pairs = [];
  if (meta.report) pairs.push(['Report', meta.report]);
  if (meta.scope) pairs.push(['Filter (scope)', meta.scope]);
  if (meta.range) pairs.push(['Date range', meta.range]);
  if (meta.members) pairs.push(['Members', meta.members]);
  pairs.push(['Exported at', new Date().toLocaleString()]);
  return pairs;
}

function cellValue(col, row) {
  const v = col.get ? col.get(row) : row[col.key];
  return v == null ? '' : String(v);
}

function toAoa(rows, columns) {
  const header = columns.map((c) => c.label);
  const body = rows.map((row) => columns.map((c) => cellValue(c, row)));
  return { header, body };
}

/** Browser file download via Blob — same proven path the app's CSV export uses. */
function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Real .xlsx workbook: metadata block on top, blank separator, then the table. */
export async function downloadExcel(rows, columns, meta, fileBase) {
  const XLSX = await import('xlsx');
  const { header, body } = toAoa(rows, columns);
  const aoa = [];
  for (const [k, v] of metaPairs(meta)) aoa.push([k, String(v)]);
  aoa.push([]);
  aoa.push(header);
  aoa.push(...body);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Reasonable column widths — wide for the free-text columns.
  ws['!cols'] = columns.map((c) => ({
    wch: c.label === 'Title' ? 52 : c.label === 'Link' ? 46 : Math.max(12, c.label.length + 4),
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  // Serialize to bytes ourselves and download via Blob — XLSX.writeFile's
  // internal environment sniffing is unreliable across bundlers/browsers.
  const bytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  downloadBlob(
    `${fileBase}.xlsx`,
    new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
  );
}

/** Styled PDF: report title + metadata lines, then an autoTable report grid. */
export async function downloadPdf(rows, columns, meta, fileBase) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const { header, body } = toAoa(rows, columns);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const margin = 40;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(30, 41, 59);
  doc.text(meta.report || 'Report', margin, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  let y = 68;
  for (const [k, v] of metaPairs(meta)) {
    doc.text(`${k}: ${v}`, margin, y);
    y += 14;
  }

  autoTable(doc, {
    head: [header],
    body,
    startY: y + 10,
    margin: { left: margin, right: margin },
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 5, overflow: 'linebreak' },
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [241, 245, 249] },
  });

  doc.save(`${fileBase}.pdf`);
}

/**
 * Single entry point used by the Export menu: format is 'excel' or 'pdf'.
 * @param {object[]} rows
 * @param {{ label: string, get?: (row) => any }[]} columns
 * @param {{ report?: string, scope?: string, range?: string, members?: string }} meta
 * @param {string} fileBase filename without extension
 * @param {'excel'|'pdf'} format
 */
export async function exportReport(rows, columns, meta, fileBase, format) {
  try {
    if (format === 'pdf') await downloadPdf(rows, columns, meta, fileBase);
    else await downloadExcel(rows, columns, meta, fileBase);
  } catch (err) {
    console.error('Export failed:', err);
    alert(`Export failed: ${err?.message || err}`);
  }
}
