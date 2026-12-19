import ExcelJS from 'exceljs'
import Papa from 'papaparse'
import { Unzip, UnzipInflate, zipSync } from 'fflate'

type Sheet = { name: string; rows: string[][] }
type Table = { name: string; headers: string[]; rows: (string | number | null)[][] }
const maxRows = 1000
const maxColumns = 64
const maxBytes = 5 * 1024 * 1024
const maxExpanded = 20 * 1024 * 1024
const tooLarge = 'Use a smaller workbook with up to 1,000 players per worksheet and 64 columns.'

class FileError extends Error {}
function checkRows(rows: string[][]) {
  while (rows.length && !rows.at(-1)?.some((value) => value.trim())) rows.pop()
  if (rows.filter((row) => row.some((v) => v.trim())).length > maxRows + 1) throw new FileError(tooLarge)
  for (const row of rows) {
    if (row.length > maxColumns) throw new FileError(tooLarge)
    if (row.some((value) => value.length > 512 || value.includes('\0')))
      throw new FileError('Use plain text with at most 512 characters per cell.')
  }
  return rows
}

// Feed small chunks to the inflater and bound actual bytes, including entries
// with unknown sizes. Only pass the checked XML on to the workbook parser.
function workbookXml(bytes: Uint8Array) {
  const parts: Record<string, Uint8Array> = Object.create(null)
  let size = 0,
    entries = 0
  const unzip = new Unzip((entry) => {
    const name = entry.name
    if (++entries > 512 || name.length > 256 || (entry.originalSize && entry.originalSize > maxExpanded))
      throw new FileError(tooLarge)
    if (/vbaProject|externalLinks|embeddings|macrosheets/i.test(name))
      throw new FileError('Remove macros, linked files and embedded objects before importing.')
    if (
      !/^(?:\[Content_Types\]\.xml|_rels\/\.rels|xl\/(?:[\w.-]+\/)*[\w.-]+\.(?:xml|rels))$/.test(name) ||
      name.includes('..')
    )
      return
    const chunks: Uint8Array[] = []
    let length = 0
    entry.ondata = (err, chunk, done) => {
      if (err) throw err
      size += chunk.length
      if (size > maxExpanded) throw new FileError(tooLarge)
      length += chunk.length
      chunks.push(chunk)
      if (!done) return
      const xml = new Uint8Array(length)
      let offset = 0
      for (const piece of chunks) {
        xml.set(piece, offset)
        offset += piece.length
      }
      const text = new TextDecoder().decode(xml)
      if (/<!DOCTYPE|macroEnabled|<!ENTITY/i.test(text))
        throw new FileError('Save a plain .xlsx workbook without macros or external data.')
      if (name.startsWith('xl/worksheets/')) {
        if (/<(?:\w+:)?f[\s/>]/i.test(text))
          throw new FileError('Replace formulas with their values before importing.')
        if (/<mergeCell\s/i.test(text)) throw new FileError('Unmerge worksheet cells before importing.')
        if ((text.match(/<row[\s>]/g)?.length ?? 0) > 5000 || (text.match(/<c[\s>]/g)?.length ?? 0) > 100000)
          throw new FileError(tooLarge)
      }
      parts[name] = xml
    }
    entry.start()
  })
  unzip.register(UnzipInflate)
  for (let offset = 0; offset < bytes.length; offset += 4096)
    unzip.push(bytes.subarray(offset, offset + 4096), offset + 4096 >= bytes.length)
  if (!parts['xl/workbook.xml']) throw new FileError('Choose a valid, unencrypted XLSX workbook.')
  return zipSync(parts, { level: 0 })
}

function readCell(cell: ExcelJS.Cell) {
  const value = cell.value
  if (value == null) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'object') {
    if ('richText' in value) return value.richText.map((item) => item.text).join('')
    throw new FileError('Replace formulas, errors and links with plain values before importing.')
  }
  return String(value)
}

export async function parseRoster(file: File): Promise<Sheet[]> {
  if (file.size > maxBytes) throw new FileError('Choose a file up to 5 MB.')
  if (!file.size) throw new FileError('This file is empty.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (/\.csv$/i.test(file.name)) {
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      throw new FileError('Save your CSV as UTF-8 and try again.')
    }
    const rows: string[][] = []
    Papa.parse<string[]>(text, {
      delimitersToGuess: [',', ';', '\t'],
      step: ({ data, errors }) => {
        if (errors.length) throw new FileError('Check the quotes and separators in the CSV.')
        if (rows.length >= 5000 || data.length > maxColumns) throw new FileError(tooLarge)
        rows.push(data.length === 1 && !data[0] ? [] : data)
      },
    })
    return [{ name: file.name, rows: checkRows(rows) }]
  }
  if (!/\.xlsx$/i.test(file.name)) throw new FileError('Choose a CSV or XLSX file.')
  try {
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(workbookXml(bytes).slice().buffer)
    const result: Sheet[] = []
    for (const sheet of book.worksheets) {
      if (sheet.state !== 'visible') continue
      const rows: string[][] = []
      sheet.eachRow((row, n) => {
        if (n > 5000 || row.cellCount > maxColumns) throw new FileError(tooLarge)
        while (rows.length < n) rows.push([])
        rows[n - 1] = Array.from({ length: row.cellCount }, (_, i) => readCell(row.getCell(i + 1)))
      })
      if (checkRows(rows).length) result.push({ name: sheet.name, rows })
    }
    if (!result.length) throw new FileError('No visible worksheet has any data.')
    return result
  } catch (e) {
    if (e instanceof FileError) throw e
    throw new FileError('Could not read the workbook. Try saving it as CSV or an unencrypted XLSX file.')
  }
}

function csvBlob(rows: (string | number | null)[][]) {
  const csv = Papa.unparse(rows, { escapeFormulae: /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/u, newline: '\r\n' })
  return new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
}
async function workbookBlob(book: ExcelJS.Workbook) {
  return new Blob([new Uint8Array(await book.xlsx.writeBuffer())], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}
function styleHeader(row: ExcelJS.Row) {
  row.height = 25
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17253A' } }
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } }
    cell.alignment = { vertical: 'middle', indent: 1 }
  })
}
export async function rosterTemplate(format: 'csv' | 'xlsx', singleTeam: boolean) {
  const headers = [
    ...(singleTeam ? [] : ['Division', 'Team']),
    'First name',
    'Last name',
    'Date of birth',
    'Jersey number',
    'Position',
  ]
  if (format === 'csv') return csvBlob([headers])
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet('Roster', { views: [{ state: 'frozen', ySplit: 1 }] })
  styleHeader(sheet.addRow(headers))
  headers.forEach((name, index) => {
    const col = sheet.getColumn(index + 1)
    col.width = 24
    col.numFmt = name === 'Date of birth' ? 'yyyy-mm-dd' : '@'
  })
  const instructions = book.addWorksheet('Instructions')
  instructions.getColumn(1).width = 32
  instructions.getColumn(2).width = 86
  styleHeader(
    instructions.addRow(['Roster template', 'Enter players on the Roster sheet. One player per row.']),
  )
  instructions.addRows([
    ...(!singleTeam
      ? [['Division and team', 'Use the names from your season. Register teams before importing.']]
      : []),
    ['First and last name', 'For example, Ana and Reyes in separate columns.'],
    ['Date of birth', 'Use YYYY-MM-DD, for example 2006-04-09.'],
    ['Position', 'PG, SG, SF, PF or C.'],
    ['Jersey number', 'Use a whole number.'],
    ['Before uploading', 'Paste values only. Use up to 1,000 players per import.'],
  ])
  return workbookBlob(book)
}

function tabName(book: ExcelJS.Workbook, input: string) {
  let name =
    input
      .replace(/[:\\\/?*\[\]]/g, ' ')
      .trim()
      .replace(/^'+|'+$/g, '') || 'Results'
  if (name.toLowerCase() === 'history') name = 'History report'
  const used = new Set(book.worksheets.map((sheet) => sheet.name.toLowerCase()))
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? '' : ' (' + i + ')'
    const candidate = name.slice(0, 31 - suffix.length).replace(/'+$/, '') + suffix
    if (!used.has(candidate.toLowerCase())) return candidate
  }
}

export async function reportFile(format: 'csv' | 'xlsx', tables: Table[], metadata: string[]) {
  if (!tables.length || tables.every((sheet) => !sheet.rows.length))
    throw new Error('There are no rows to export.')
  if (format === 'csv') {
    return csvBlob([
      [...tables[0].headers, 'Report'],
      ...tables.flatMap((sheet) => sheet.rows.map((row) => [...row, metadata.join(' · ')])),
    ])
  }
  const book = new ExcelJS.Workbook()
  for (const table of tables) {
    const sheet = book.addWorksheet(tabName(book, table.name), {
      views: [{ state: 'frozen', ySplit: metadata.length + 1 }],
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    })
    metadata.forEach((line, i) => {
      const row = sheet.addRow([line])
      row.height = i === 0 ? 29 : 20
      sheet.mergeCells(row.number, 1, row.number, table.headers.length)
      row.getCell(1).font = {
        name: 'Calibri',
        size: i === 0 ? 15 : 11,
        bold: i === 0,
        color: { argb: i === 0 ? 'FF17253A' : 'FF475569' },
      }
    })
    const header = sheet.addRow(table.headers)
    styleHeader(header)
    const widths = table.headers.map((value) => value.length + 7)
    for (const values of table.rows) {
      const row = sheet.addRow(values)
      row.height = 20
      row.eachCell((cell, c) => {
        widths[c - 1] = Math.max(widths[c - 1], cell.text.length + 4)
        if ((row.number - header.number) % 2 === 0)
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F5F9' } }
      })
    }
    widths.forEach((width, i) => {
      sheet.getColumn(i + 1).width = Math.max(12, Math.min(55, width))
    })
    sheet.autoFilter = {
      from: { row: header.number, column: 1 },
      to: { row: header.number, column: table.headers.length },
    }
    sheet.pageSetup.printTitlesRow = '1:' + header.number
  }
  return workbookBlob(book)
}
