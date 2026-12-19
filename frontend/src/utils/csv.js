/**
 * CSV helpers with formula-injection protection.
 */

const sanitizeCell = (value) => {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent spreadsheet formula injection
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const rowsToCsv = (headers, rows) => {
  const lines = [headers.map(sanitizeCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(sanitizeCell).join(','));
  }
  return `${lines.join('\n')}\n`;
};

export const downloadCsv = (filename, headers, rows) => {
  const csv = rowsToCsv(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
