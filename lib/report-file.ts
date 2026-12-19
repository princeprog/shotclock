type Table = { name: string; headers: string[]; rows: (string | number | null)[][] }

export function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name.replace(/[\\/:*?"<>|]/g, '-')
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}

export async function downloadReport(
  format: 'csv' | 'xlsx',
  filename: string,
  sheets: Table[],
  metadata: string[],
) {
  const { reportFile } = await import('./spreadsheet')
  const blob = await reportFile(format, sheets, metadata)
  downloadFile(blob, filename.replace(/\.(csv|xlsx)$/i, '') + '.' + format)
}
