import { expect, it } from 'vitest'
import XLSX from 'xlsx-js-style'
import { analyzeResidentWorkbook, parseResidentSheet, readResidentWorkbook, suggestResidentHeader, suggestResidentMapping } from './residentImport'

it('reads dates and phone numbers from a real workbook and preserves blank-row offsets', async () => {
  const book = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([
    ['Full Name', 'Date of Birth', 'Gender', 'Contact Number'],
    [],
    ['Test Resident', new Date('2016-02-03T00:00:00Z'), 'Female', '09123456789'],
  ])
  XLSX.utils.book_append_sheet(book, sheet, 'Residents')
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Report Summary']]), 'Summary')
  const buffer = XLSX.write(book, { type: 'array', bookType: 'xlsx' })
  // The reader uses Blob.arrayBuffer(), which jsdom's File doesn't implement.
  const file = new Blob([buffer])
  file.name = 'test.xlsx'
  file.arrayBuffer = async () => buffer
  const sheets = await readResidentWorkbook(file)
  expect(sheets.map(sheet => sheet.sheet)).toEqual(['Residents', 'Summary'])
  expect(parseResidentSheet(sheets[0].data)).toEqual([
    { rowNumber: 3, name: 'Test Resident', dateOfBirth: '2016-02-03', gender: 'Female', contactNumber: '09123456789' },
  ])
})

it('finds nonstandard report headers and ignores unrelated columns', () => {
  const report = [
    ['Barangay Health Report'],
    ['December 2026'],
    ['Sex', 'Visit Notes', 'DOB', 'Resident Name'],
    ['F', 'Follow-up', '2016-02-03', 'Test Resident'],
  ]
  expect(suggestResidentHeader(report)).toBe(2)
  expect(parseResidentSheet(report)).toEqual([{ rowNumber: 4, name: 'Test Resident', dateOfBirth: '2016-02-03', gender: 'Female' }])
})

it('allows manual mapping and supports a name split across two columns', () => {
  const report = [['Personal', 'Surname', 'Born On', 'Sex'], ['Ana', 'Reyes', '2016-02-03', 'F']]
  expect(() => parseResidentSheet(report)).toThrow('Date of Birth')
  expect(parseResidentSheet(report, 0, { firstName: 0, lastName: 1, dateOfBirth: 2, gender: 3 }))
    .toEqual([{ rowNumber: 2, name: 'Ana Reyes', dateOfBirth: '2016-02-03', gender: 'Female' }])
})

it('requires a manual choice for ambiguous headings and rejects duplicate mappings', () => {
  const report = [['Name', 'Patient Name', 'DOB', 'Sex'], ['Ana', 'Ana Reyes', '2016-02-03', 'F']]
  expect(suggestResidentMapping(report[0])).toEqual({ dateOfBirth: 2, gender: 3 })
  expect(() => parseResidentSheet(report)).toThrow('Full Name')
  expect(() => parseResidentSheet(report, 0, { name: 1, dateOfBirth: 2, gender: 2 })).toThrow('only one field')
})

it('selects a populated resident worksheet over a cover page and an empty roster', () => {
  const report = [
    { sheet: 'Summary', data: [['Indicator', 'Count'], ['Residents', 42]] },
    { sheet: 'Old Roster', data: [['Full Name', 'Date of Birth', 'Gender', 'Purok']] },
    { sheet: 'December', data: [['Monthly Registry'], ['Kasarian', 'Buong Pangalan', 'Petsa ng Kapanganakan'], ['F', 'Ana Reyes', '2016-02-03']] },
  ]
  const { sheetIndex, headerIndex, mapping } = analyzeResidentWorkbook(report)
  expect(sheetIndex).toBe(2)
  expect(headerIndex).toBe(1)
  expect(parseResidentSheet(report[sheetIndex].data, headerIndex, mapping))
    .toEqual([{ rowNumber: 3, name: 'Ana Reyes', dateOfBirth: '2016-02-03', gender: 'Female' }])
})

it('does not invent resident fields from an aggregate report', () => {
  const data = [['Indicator', 'Count'], ['Visits', 42]]
  expect(analyzeResidentWorkbook([{ sheet: 'Report', data }]).mapping).toEqual({})
  expect(() => parseResidentSheet(data)).toThrow('Map the required fields')
  expect(analyzeResidentWorkbook([{ sheet: 'Empty', data: [[]] }])).toBeNull()
})
