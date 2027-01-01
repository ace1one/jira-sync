/**
 * Report exporters — the SAME rows + columns + meta definitions used by the
 * old CSV export, rendered as Excel (.xlsx) or PDF so every report page can
 * offer both from one "Export" button.
 *
 * The heavy libraries (xlsx, jspdf) are loaded on demand via dynamic import,
 * so they never weigh down the initial page load.
 *
 * columns: { label: string, get?: (row) => any, key?: string, href?: (row) => string }[]
 *          columns with an `href` getter render their cells as CLICKABLE LINKS:
 *          a real Excel hyperlink in .xlsx, a clickable link in the PDF.
 *
 * rows may include GROUP HEADER rows: `{ _group: true, label: string }`. A
 * group row renders as ONE full-width header row (merged across all columns
 * in Excel; a bold, filled spanning cell in the PDF) with the teammate's
 * data rows below it — mirroring the grouped table on the Team page.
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
  const header = columns.map((c) => c.label);
  const aoa = [];
  for (const [k, v] of metaPairs(meta)) aoa.push([k, String(v)]);
  aoa.push([]);
  aoa.push(header);
  // Group header rows become a single cell merged across the whole table —
  // the teammate name + counts sit above that person's ticket rows.
  const merges = [];
  const dataStart = aoa.length; // first data row in the sheet
  rows.forEach((row, i) => {
    if (row && row._group) {
      aoa.push([row.label || '']);
      merges.push({
        s: { r: dataStart + i, c: 0 },
        e: { r: dataStart + i, c: Math.max(0, columns.length - 1) },
      });
    } else {
      aoa.push(columns.map((c) => cellValue(c, row)));
    }
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (merges.length > 0) ws['!merges'] = merges;
  // Reasonable column widths — wide for the free-text columns.
  ws['!cols'] = columns.map((c) => ({
    wch: c.label === 'Title' ? 52 : c.label === 'Link' ? 46 : Math.max(12, c.label.length + 4),
  }));

  // Columns with an href getter get a REAL Excel hyperlink on every data
  // cell (e.g. the ticket key opens the issue in Jira when clicked).
  columns.forEach((col, c) => {
    if (!col.href) return;
    rows.forEach((row, r) => {
      if (row && row._group) return;
      const url = col.href(row);
      if (!url) return;
      const addr = XLSX.utils.encode_cell({ r: dataStart + r, c });
      if (ws[addr]) ws[addr].l = { Target: url, Tooltip: 'Open in Jira' };
    });
  });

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
  const [{ jsPDF }, autotableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  // Vite's CJS interop exposes the plugin as `default`; Node's interop wraps
  // it one level deeper (`default.default`). Support both shapes.
  const autoTable = autotableMod.default?.default ?? autotableMod.default;
  const header = columns.map((c) => c.label);
  // Group header rows become ONE spanning cell (bold, filled) across the
  // whole table; normal rows are stringified per column.
  const body = rows.map((row) => {
    if (row && row._group) {
      return [
        {
          content: row.label || '',
          colSpan: columns.length,
          styles: { fontStyle: 'bold', fillColor: [203, 213, 225], textColor: [15, 23, 42] },
        },
      ];
    }
    return columns.map((c) => cellValue(c, row));
  });
  // autoTable's body rows are the STRINGIFIED rows above — `row.raw` in the
  // hooks is one of those arrays, not the original data objects. Map each
  // serialized row back to its source object so href getters resolve. (The
  // array identity survives page splits: autoTable reuses the same array for
  // the remainder row of a row split across pages — whose hook row has
  // index -1, so `rows[row.index]` alone is not enough.)
  const originalRowByRaw = new Map(body.map((rowArr, i) => [rowArr, rows[i]]));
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
    // Columns with an href getter render their body cells as CLICKABLE LINKS:
    // cover the plain text autoTable drew, then draw it again (blue,
    // underlined) via textWithLink so the ticket opens in Jira on click.
    didDrawCell: (data) => {
      if (data.section !== 'body') return;
      const col = columns[data.column.index];
      if (!col?.href) return;
      const original = originalRowByRaw.get(data.row.raw);
      // Group header rows are styled spans, not ticket rows — never linkify.
      if (!original || original._group) return;
      const url = original ? col.href(original) : null;
      if (!url) return;
      const cell = data.cell;
      const pos = cell.getTextPos();
      // Cover the default-drawn text with the cell's own background (striped
      // rows keep their fill; plain rows are covered with white).
      const fill = Array.isArray(cell.styles?.fillColor) ? cell.styles.fillColor : [255, 255, 255];
      doc.setFillColor(...fill);
      doc.rect(cell.x, cell.y, cell.width, cell.height, 'F');
      // Draw the clickable link text in link blue with an underline.
      const text = Array.isArray(cell.text) ? cell.text.join(' ') : String(cell.text ?? '');
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(29, 78, 216);
      doc.textWithLink(text, pos.x, pos.y, { url });
      const w = doc.getTextWidth(text);
      doc.setDrawColor(29, 78, 216);
      doc.line(pos.x, pos.y + 1.5, pos.x + w, pos.y + 1.5);
      doc.setTextColor(30, 41, 59);
    },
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
