import { useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, FileSpreadsheet, FileUp } from 'lucide-react'
import { residentApi } from '../api/residentApi'
import { dialog } from '../context/DialogContext'
import { analyzeResidentWorkbook, parseResidentSheet, readResidentWorkbook, residentImportFields, suggestResidentHeader, suggestResidentMapping } from '../utils/residentImport'
import { importResidentBatches } from '../utils/importResidentBatches'
import GlassButton from './GlassButton'
import GlassCard from './GlassCard'
import GlassInput from './GlassInput'
import GlassSelect from './GlassSelect'
import Modal from './Modal'

const requiredFields = ['name', 'dateOfBirth', 'gender', 'firstName', 'lastName']
const sectionTitleClass = 'text-sm font-semibold text-white'
const helperTextClass = 'text-sm text-white/65'

export default function ResidentImport({ onImported, worker = false }) {
  const fileInput = useRef(null)
  const optionalFieldsId = useId()
  const [isOpen, setIsOpen] = useState(false)
  const [sheets, setSheets] = useState([])
  const [sheetIndex, setSheetIndex] = useState(0)
  const [headerRow, setHeaderRow] = useState('1')
  const [mapping, setMapping] = useState({})
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [rowErrors, setRowErrors] = useState([])
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState(null)
  const [writeFailed, setWriteFailed] = useState(false)
  const [showOptional, setShowOptional] = useState(false)
  const busy = reading || saving
  const sheet = sheets[sheetIndex]?.data
  const headerIndex = Number(headerRow) - 1
  const validHeader = sheet && Number.isInteger(headerIndex) && headerIndex >= 0 && headerIndex < sheet.length
  const headers = validHeader ? sheet[headerIndex] : []
  const columnOptions = headers.map((header, index) => ({
    value: String(index),
    label: `Column ${index + 1}: ${String(header ?? '').trim() || '(No heading)'}`,
  }))
  const { rows, mappingError } = useMemo(() => {
    if (!sheet) return { rows: [] }
    if (!validHeader) return { rows: [], mappingError: 'Enter a header row number within this worksheet.' }
    try {
      return { rows: parseResidentSheet(sheet, headerIndex, mapping) }
    } catch (err) {
      return { rows: [], mappingError: err.message }
    }
  }, [sheet, validHeader, headerIndex, mapping])

  const close = () => {
    setIsOpen(false)
    setSheets([])
    setFileName('')
    setError('')
    setRowErrors([])
    setShowOptional(false)
    setWriteFailed(false)
  }

  const chooseSheet = index => {
    const data = sheets[index].data
    const suggested = suggestResidentHeader(data)
    setSheetIndex(index)
    setHeaderRow(String(suggested + 1))
    setMapping(suggestResidentMapping(data[suggested]))
    setError('')
    setRowErrors([])
  }

  const changeHeader = value => {
    setHeaderRow(value)
    setMapping(suggestResidentMapping(sheet[Number(value) - 1]))
    setError('')
    setRowErrors([])
  }

  const selectFile = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    setSheets([])
    setFileName(file?.name || '')
    setError('')
    setRowErrors([])
    setShowOptional(false)
    setWriteFailed(false)
    if (!file) return
    setReading(true)
    try {
      const workbook = await readResidentWorkbook(file)
      const suggested = analyzeResidentWorkbook(workbook)
      if (!suggested) throw new Error('This workbook has no data to import.')
      setSheets(workbook)
      setSheetIndex(suggested.sheetIndex)
      setHeaderRow(String(suggested.headerIndex + 1))
      setMapping(suggested.mapping)
    } catch (err) {
      setError(err.message || 'Unable to read the workbook.')
    } finally {
      setReading(false)
    }
  }

  const submit = async event => {
    event.preventDefault()
    if (busy || writeFailed || !rows.length) return
    setSaving(true)
    setError('')
    setRowErrors([])
    let result
    try {
      result = await importResidentBatches(rows, residentApi.importRows, setProgress)
    } finally {
      setProgress(null)
      setSaving(false)
    }
    if (result.error) {
      setError(result.error)
      setRowErrors(result.rowErrors)
      if (result.writeFailed) {
        setWriteFailed(true)
        onImported?.()
      }
      return
    }
    const count = result.importedCount
    close()
    dialog.toast(`${count} resident${count === 1 ? '' : 's'} imported.`, 'success')
    onImported?.()
  }

  const renderField = ([label, field]) => (
    <GlassSelect key={field} label={label} aria-label={label} className='min-w-0' placeholder='Not mapped'
      value={mapping[field] == null ? '' : String(mapping[field])} options={columnOptions}
      allowCustom={false} allowClear disabled={busy || writeFailed}
      onChange={value => {
        if (value !== '' && !columnOptions.some(option => option.value === value)) return
        setMapping(prev => ({ ...prev, [field]: value === '' ? undefined : Number(value) }))
        setError('')
        setRowErrors([])
      }} />
  )

  return (
    <>
      <GlassButton size='lg' variant='secondary' icon={FileUp} onClick={() => setIsOpen(true)}>Import Excel</GlassButton>
      <Modal isOpen={isOpen} onClose={close} title='Import Excel' size='lg' preventClose={busy} bodyClassName='min-h-0'>
        <form onSubmit={submit} className='flex max-h-[75dvh] flex-col sm:max-h-[70dvh]'>
          <div className='min-h-0 space-y-5 overflow-y-auto p-4 sm:p-6'>
            <section aria-label='Excel upload' className='space-y-1.5'>
              <h3 className={sectionTitleClass}>Excel File</h3>
              <GlassCard hover={false} className='!p-3 sm:!p-4'>
                <div className='flex flex-wrap items-center gap-3'>
                  <FileSpreadsheet className='h-5 w-5 shrink-0 text-blue-300' aria-hidden='true' />
                  <div className='min-w-0 flex-1'>
                    <p className='break-words text-sm font-medium text-white'>{fileName || 'Upload a workbook'}</p>
                    <p className={helperTextClass}>Excel workbook (.xlsx)</p>
                  </div>
                  <input ref={fileInput} type='file' aria-label='Excel file' accept='.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' onChange={selectFile} disabled={busy} hidden />
                  <GlassButton type='button' variant='secondary' onClick={() => fileInput.current?.click()} disabled={busy} data-autofocus>{fileName ? 'Replace file' : 'Choose file'}</GlassButton>
                </div>
              </GlassCard>
              {reading && <p className='text-sm text-blue-200' role='status'>Analyzing workbook…</p>}
            </section>

            {sheet && <fieldset disabled={busy || writeFailed} className='min-w-0 space-y-3'>
              <legend className={`${sectionTitleClass} mb-2`}>Review Column Matches</legend>
              <div className='grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]'>
                <GlassSelect label='Worksheet' aria-label='Worksheet' className='min-w-0' value={String(sheetIndex)}
                  options={sheets.map(({ sheet: name }, index) => ({ value: String(index), label: name }))}
                  allowCustom={false} disabled={busy || writeFailed}
                  onChange={value => { if (sheets.some((_, index) => String(index) === value)) chooseSheet(Number(value)) }} />
                <GlassInput label='Header Row' type='number' min='1' max={sheet.length || 1} step='1' value={headerRow} onChange={event => changeHeader(event.target.value)} />
              </div>
              {validHeader && <>
                <p className={helperTextClass}>Confirm the name, date of birth, and gender columns.</p>
                <div className='grid gap-3 sm:grid-cols-2'>
                  {residentImportFields.filter(([, field]) => requiredFields.includes(field) && (mapping.name == null || !['firstName', 'lastName'].includes(field))).map(renderField)}
                </div>
                <GlassButton type='button' variant='secondary' aria-expanded={showOptional} aria-controls={optionalFieldsId} onClick={() => setShowOptional(open => !open)}>
                  Optional columns <ChevronDown className={`h-4 w-4 ${showOptional ? 'rotate-180' : ''}`} aria-hidden='true' />
                </GlassButton>
                <div id={optionalFieldsId} hidden={!showOptional}>
                  {showOptional && <>
                    {worker && <p className={`mb-2 ${helperTextClass}`}>Leave Purok unmapped to use your assigned purok.</p>}
                    <div className='grid gap-3 sm:grid-cols-2'>{residentImportFields.filter(([, field]) => !requiredFields.includes(field)).map(renderField)}</div>
                  </>}
                </div>
              </>}
              {mappingError && <p className='rounded-lg bg-amber-400/10 px-3 py-2 text-sm text-amber-200' role='status'>{mappingError}</p>}
            </fieldset>}

            {rows.length > 0 && <section aria-label='Resident import preview' className='space-y-2'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <h3 className={sectionTitleClass}>Preview</h3>
                <span className={helperTextClass} role='status'>{rows.length} {rows.length === 1 ? 'record' : 'records'} to validate</span>
              </div>
              <GlassCard hover={false} className='!p-0'>
                <ul className='divide-y divide-white/10 text-sm'>
                  {rows.slice(0, 3).map(row => <li key={row.rowNumber} className='flex items-start gap-3 px-3 py-2'>
                    <span className='shrink-0 pt-0.5 text-xs text-white/60'>Row {row.rowNumber}</span>
                    <div className='min-w-0 break-words'>
                      <p className='font-medium text-white'>{row.name || 'Missing name'}</p>
                      <p className={helperTextClass}>{row.dateOfBirth || 'Missing date of birth'} · {row.gender || 'Missing gender'}{row.purok ? ` · ${row.purok}` : ''}</p>
                    </div>
                  </li>)}
                </ul>
              </GlassCard>
              {rows.length > 3 && <p className={helperTextClass}>Showing the first 3 records.</p>}
            </section>}
            {error && <div className='space-y-2 rounded-xl border border-red-400/20 bg-red-400/10 p-3'>
              <p className='text-sm text-red-200' role='alert'>{error}</p>
              {rowErrors.length > 0 && <ul aria-label='Spreadsheet row errors' className='max-h-40 space-y-1 overflow-y-auto pl-4 text-xs text-red-200'>
                {rowErrors.map(({ row, errors }, index) => <li className='list-disc' key={`${row}-${index}`}><strong>Row {row}:</strong> {Object.values(errors).join(' ')}</li>)}
              </ul>}
            </div>}
          </div>
          <div className='shrink-0 space-y-2 border-t border-white/10 px-4 py-3 sm:px-6'>
            {progress && <p className={helperTextClass} role='status'>{progress.phase} {progress.completed.toLocaleString()} of {rows.length.toLocaleString()} records…</p>}
            <div className='flex justify-end gap-2'>
              <GlassButton type='button' variant='secondary' onClick={close} disabled={busy}>Cancel</GlassButton>
              <GlassButton type='submit' icon={FileUp} loading={saving} disabled={busy || writeFailed || !rows.length}>Import</GlassButton>
            </div>
          </div>
        </form>
      </Modal>
    </>
  )
}
