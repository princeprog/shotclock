import { downloadFile } from './report-file'
type Sheet = { name: string; rows: string[][] }
export async function readRosterFile(file: File): Promise<Sheet[]> {
  const worker = new Worker(new URL('./roster.worker.ts', import.meta.url), { type: 'module' })
  let timer: number | undefined
  try {
    return await new Promise<Sheet[]>((resolve, reject) => {
      timer = window.setTimeout(
        () => reject(new Error('The file took too long to read. Try a smaller file.')),
        30000,
      )
      worker.onmessage = ({ data }) => (data.error ? reject(new Error(data.error)) : resolve(data.sheets))
      worker.onerror = () => reject(new Error('Unable to read this file. Reload the page and try again.'))
      worker.postMessage(file)
    })
  } finally {
    worker.terminate()
    window.clearTimeout(timer)
  }
}

export async function downloadRosterTemplate(format: 'csv' | 'xlsx', singleTeam: boolean) {
  const { rosterTemplate } = await import('./spreadsheet')
  downloadFile(
    await rosterTemplate(format, singleTeam),
    (singleTeam ? 'team' : 'season') + '-roster-template.' + format,
  )
}
