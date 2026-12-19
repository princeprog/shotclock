import { test } from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { parseRoster, reportFile, rosterTemplate } from '../lib/spreadsheet.ts'

test('CSV keeps accents, quoted fields, blank lines and original row numbers', async () => {
  const csv = '\ufeffFirst name;Last name;Team\r\n\r\nAna;Peña;"A;B"\r\n'
  const [sheet] = await parseRoster(new File([csv], 'team.CSV'))
  assert.deepEqual(sheet.rows, [['First name', 'Last name', 'Team'], [], ['Ana', 'Peña', 'A;B']])
  await assert.rejects(parseRoster(new File(['a,b\n"c,d'], 'file.csv')), /CSV/)
  await assert.rejects(parseRoster(new File(['a,b\n' + 'ana,b\n'.repeat(1001)], 'file.csv')), /1,000/)
  await assert.rejects(parseRoster(new File(['a,b\n'], 'file.xlsm')), /XLSX/)
})

test('XLSX respects typed dates, hidden sheets, gaps and rejects formula cells even with cached results', async () => {
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet('Team')
  sheet.addRow(['First name', 'Last name', 'Date of birth', 'Jersey number'])
  sheet.getRow(4).values = ['Ana', 'Peña', new Date('2005-01-02T00:00:00Z'), 0]
  book.addWorksheet('Hidden', { state: 'hidden' }).addRow(['hidden'])
  async function file() {
    return new File([new Uint8Array(await book.xlsx.writeBuffer())], 'roster.xlsx')
  }
  const result = await parseRoster(await file())
  assert.equal(result.length, 1)
  assert.deepEqual(result[0].rows[3], ['Ana', 'Peña', '2005-01-02', '0'])
  assert.deepEqual(result[0].rows[2], [])
  sheet.getCell('A2').value = { formula: '1+1', result: 2 }
  await assert.rejects(parseRoster(await file()), /formula/i)
  await assert.rejects(parseRoster(new File(['invalid'], 'bad.xlsx')), /workbook/i)
})

test('templates have no sample players in the import area', async () => {
  for (const format of ['csv', 'xlsx'] as const) {
    for (const single of [false, true]) {
      const file = new File([await rosterTemplate(format, single)], 'template.' + format)
      const [sheet] = await parseRoster(file)
      assert.deepEqual(sheet.rows, [
        [
          ...(single ? [] : ['Division', 'Team']),
          'First name',
          'Last name',
          'Date of birth',
          'Jersey number',
          'Position',
        ],
      ])
    }
  }
})

test('report files preserve numeric data, escape spreadsheet formulas and resolve Excel sheet names', async () => {
  const tables = ['Team/A', 'team:a'].map((name) => ({
    name,
    headers: ['Name', 'Margin'],
    rows: [
      [' +1', -4],
      ['=1+1', 3],
    ],
  }))
  const csv = await (await reportFile('csv', tables, ['Internal'])).text()
  assert.equal(csv.match(/Name,Margin/g)?.length, 1)
  assert.match(csv, /' \+1/)
  assert.match(csv, /'=1\+1/)
  assert.match(csv, /,-4/)
  assert.match(csv, /Internal/)
  const xlsx = await reportFile('xlsx', tables, ['Internal'])
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(await xlsx.arrayBuffer())
  assert.equal(book.worksheets.length, 2)
  assert.notEqual(book.worksheets[0].name.toLowerCase(), book.worksheets[1].name.toLowerCase())
  const sheet = book.worksheets[0]
  assert.equal(sheet.getRow(sheet.rowCount).getCell(1).formula, undefined)
  assert.equal(sheet.getRow(sheet.rowCount).getCell(2).value, 3)
})
