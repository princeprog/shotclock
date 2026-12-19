import { parseRoster } from './spreadsheet'

self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    self.postMessage({ sheets: await parseRoster(data) })
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : 'Check your spreadsheet and try again.',
    })
  }
}
