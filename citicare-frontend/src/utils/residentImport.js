const residentImportColumns = [
  ['Full Name', 'name'], ['Date of Birth', 'dateOfBirth'], ['Gender', 'gender'],
  ['Purok', 'purok'], ['Civil Status', 'civilStatus'], ['Contact Number', 'contactNumber'],
  ['Contact Person', 'contactPerson'], ['Contact Person Number', 'contactPersonNumber'],
  ['Contact Person Address', 'contactPersonAddress'], ['Last Checkup', 'lastCheckup'],
  ['Focus Groups', 'focusGroups'], ['Mother Name', 'motherName'], ['Father Name', 'fatherName'],
  ['Disability Type', 'disabilityType'],
]
export const residentImportFields = [...residentImportColumns, ['First Name', 'firstName'], ['Last Name', 'lastName']]
const synonyms = {
  name: ['Resident Name', 'Name of Resident', 'Patient Name', 'Name of Patient', 'Complete Name', 'Beneficiary Name', 'Name of Beneficiary', 'Buong Pangalan'],
  firstName: ['Given Name', 'Given Names'], lastName: ['Surname', 'Family Name'],
  dateOfBirth: ['DOB', 'Birth Date', 'Birthday', 'Birthdate', 'Petsa ng Kapanganakan'], gender: ['Sex', 'Sex at Birth', 'Kasarian'],
  purok: ['Purok Name'], civilStatus: ['Marital Status'],
  contactNumber: ['Phone', 'Phone Number', 'Mobile', 'Mobile Number', 'Cellphone Number', 'Contact No'],
  contactPerson: ['Emergency Contact', 'Emergency Contact Name'],
  contactPersonNumber: ['Emergency Contact Number', 'Emergency Contact Phone'],
  contactPersonAddress: ['Emergency Contact Address'], lastCheckup: ['Last Checkup Date', 'Last Visit Date'],
  focusGroups: ['Focus Group'], motherName: ["Mother's Name", 'Name of Mother'],
  fatherName: ["Father's Name", 'Name of Father'], disabilityType: ['Type of Disability'],
}
const normalize = value => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
const aliases = new Map(residentImportFields.flatMap(([label, key]) =>
  [label, key, ...(synonyms[key] || [])].map(header => [normalize(header), key])))
const populated = value => value != null && String(value).trim() !== ''

export function suggestResidentMapping(headers = []) {
  const matches = new Map()
  for (const [index, header] of headers.entries()) {
    const field = aliases.get(normalize(header))
    if (field) matches.set(field, [...(matches.get(field) || []), index])
  }
  // Leave ambiguous matches unmapped rather than guessing which column to use.
  const mapping = Object.fromEntries([...matches].filter(([, indexes]) => indexes.length === 1).map(([field, [index]]) => [field, index]))
  if (mapping.name != null) {
    delete mapping.firstName
    delete mapping.lastName
  }
  return mapping
}

const looksLikeBirthDate = value => value instanceof Date ? Number.isFinite(value.getTime()) : /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '').trim())
const looksLikeGender = value => /^(m|f|male|female)$/i.test(String(value ?? '').trim())

function analyzeResidentSheet(sheet) {
  let best = { headerIndex: 0, mapping: {}, score: -1 }
  for (const [headerIndex, row] of sheet.slice(0, 50).entries()) {
    const mapping = suggestResidentMapping(row)
    const nameColumns = mapping.name != null ? [mapping.name] : [mapping.firstName, mapping.lastName]
    const hasName = nameColumns.every(index => index != null)
    const identityMatches = [hasName, mapping.dateOfBirth != null, mapping.gender != null].filter(Boolean).length
    const sample = sheet.slice(headerIndex + 1, headerIndex + 21)
    const validSample = identityMatches === 3 && sample.some(record => (
      nameColumns.every(index => typeof record[index] === 'string' && populated(record[index])) &&
      looksLikeBirthDate(record[mapping.dateOfBirth]) && looksLikeGender(record[mapping.gender])
    ))
    // Prefer a populated resident table over a cover page or an empty sheet with matching headers.
    // Sample values rank worksheets; they never assign an ambiguous column to a field.
    const score = (validSample ? 100 : 0) + identityMatches * 20 + Object.keys(mapping).length + Number(row.some(populated))
    if (score > best.score) {
      best = { headerIndex, mapping, score }
    }
  }
  return best
}

export function suggestResidentHeader(sheet) {
  return analyzeResidentSheet(sheet).headerIndex
}

export function analyzeResidentWorkbook(workbook) {
  let best = null
  for (const [sheetIndex, { data }] of workbook.entries()) {
    if (!data.some(row => row.some(populated))) continue
    const analysis = analyzeResidentSheet(data)
    if (!best || analysis.score > best.score) best = { sheetIndex, ...analysis }
  }
  return best
}

export function parseResidentSheet(sheet, headerIndex = suggestResidentHeader(sheet), mapping = suggestResidentMapping(sheet[headerIndex])) {
  const headers = sheet[headerIndex] || []
  const missing = []
  if (mapping.name == null && (mapping.firstName == null || mapping.lastName == null)) missing.push('Full Name (or First Name and Last Name)')
  if (mapping.dateOfBirth == null) missing.push('Date of Birth')
  if (mapping.gender == null) missing.push('Gender')
  if (missing.length) throw new Error(`Map the required fields: ${missing.join(', ')}.`)
  const mapped = residentImportFields.flatMap(([, field]) => {
    if (mapping.name != null && (field === 'firstName' || field === 'lastName')) return []
    return mapping[field] == null ? [] : [[field, mapping[field]]]
  })
  const indexes = mapped.map(([, index]) => index)
  if (new Set(indexes).size !== indexes.length) throw new Error('Each spreadsheet column can be mapped to only one field.')
  const rows = []
  for (let index = headerIndex + 1; index < sheet.length; index += 1) {
    const record = sheet[index]
    if (!indexes.some(column => populated(record[column]))) continue
    const rowNumber = index + 1
    const row = { rowNumber }
    for (const [field, column] of mapped) {
      const cell = record[column]
      if (!populated(cell)) continue
      if (cell instanceof Date) {
        if (!['dateOfBirth', 'lastCheckup'].includes(field) || !Number.isFinite(cell.getTime())) {
          throw new Error(`Row ${rowNumber}: check the cell format for ${headers[column]}.`)
        }
        row[field] = cell.toISOString().slice(0, 10)
      } else {
        row[field] = String(cell).trim()
      }
    }
    if (mapping.name == null && row.firstName && row.lastName) row.name = `${row.firstName} ${row.lastName}`
    delete row.firstName
    delete row.lastName
    if (/^[mf]$/i.test(row.gender || '')) row.gender = row.gender.toLowerCase() === 'm' ? 'Male' : 'Female'
    rows.push(row)
  }
  if (!rows.length) throw new Error('No data was found below this header row in the mapped columns.')
  return rows
}

export async function readResidentWorkbook(file) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose an Excel .xlsx file.')
  const { default: readXlsxFile } = await import('read-excel-file/browser')
  try {
    return await readXlsxFile(file)
  } catch {
    throw new Error('Could not read the workbook. Open it in Excel and save it as an unprotected .xlsx file.')
  }
}
