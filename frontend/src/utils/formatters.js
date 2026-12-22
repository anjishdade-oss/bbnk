export function formatMinorToUSD(amountMinor) {
  const value = Number(amountMinor || 0) / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatMinorCompact(amountMinor) {
  const dollars = Number(amountMinor || 0) / 100;
  if (Math.abs(dollars) >= 1_000_000_000) {
    return `$${(dollars / 1_000_000_000).toFixed(2)}B`;
  }
  if (Math.abs(dollars) >= 1_000_000) {
    return `$${(dollars / 1_000_000).toFixed(2)}M`;
  }
  return formatMinorToUSD(amountMinor);
}

export function formatBpsToPercent(bps) {
  return `${(Number(bps || 0) / 100).toFixed(2)}%`;
}

export function dollarsToMinor(dollarInput) {
  const parsed = parseFloat(String(dollarInput).replace(/[^0-9.-]/g, ''));
  if (Number.isNaN(parsed)) return 0;
  return Math.round(parsed * 100);
}

export function exportRowsToCsv(filename, headers, rows) {
  const disclaimerRow = [
    '"CENTRAL RESERVE BANK — BANK DOCUMENT"',
  ];
  const headerLine = headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(',');
  const bodyLines = rows.map((row) =>
    row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')
  );
  const csvContent = [disclaimerRow, headerLine, ...bodyLines].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `CENTRAL-RESERVE-${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
