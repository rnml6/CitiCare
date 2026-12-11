import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import XLSX from 'xlsx-js-style'
import { residentApi } from '../api/residentApi'
import ResidentImport from './ResidentImport'

vi.mock('../api/residentApi', () => ({ residentApi: { importRows: vi.fn() } }))
vi.mock('../context/DialogContext', () => ({ dialog: { toast: vi.fn() } }))

it('shows a workbook preview and keeps optional mappings collapsed until requested', async () => {
  const user = userEvent.setup()
  const onImported = vi.fn()
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Indicator', 'Count'], ['Residents', 1]]), 'Summary')
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['Local Registry'],
    ['Resident Name', 'DOB', 'Sex', 'Purok'],
    ['Ana Reyes', new Date('2016-02-03T00:00:00Z'), 'F', 'Purok 1'],
  ]), 'Registry')
  const buffer = XLSX.write(book, { type: 'array', bookType: 'xlsx' })
  const file = new File([buffer], 'residents.xlsx')
  file.arrayBuffer = async () => buffer
  residentApi.importRows
    .mockResolvedValueOnce({ data: { data: { identities: [{ row: 3, key: 'resident-3' }] } } })
    .mockResolvedValueOnce({ data: { data: { importedCount: 1 } } })

  render(<ResidentImport onImported={onImported} />)
  await user.click(screen.getByRole('button', { name: 'Import Excel' }))
  const modal = within(screen.getByRole('dialog', { name: 'Import Excel' }))
  expect(modal.getByRole('button', { name: 'Import', exact: true })).toBeDisabled()
  await user.upload(modal.getByLabelText('Excel file'), file)

  const preview = await modal.findByRole('region', { name: 'Resident import preview' })
  expect(preview).toHaveTextContent('Ana Reyes')
  expect(modal.getByLabelText('Worksheet')).toHaveDisplayValue('Registry')
  expect(modal.queryByLabelText('Purok')).not.toBeInTheDocument()
  await user.click(modal.getByRole('button', { name: 'Optional columns' }))
  expect(modal.getByLabelText('Purok')).toHaveDisplayValue('Column 4: Purok')

  await user.click(modal.getByRole('button', { name: 'Import', exact: true }))
  expect(residentApi.importRows).toHaveBeenNthCalledWith(2, [
    { rowNumber: 3, name: 'Ana Reyes', dateOfBirth: '2016-02-03', gender: 'Female', purok: 'Purok 1' },
  ])
  expect(onImported).toHaveBeenCalledOnce()
})
