import { expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { residentApi } from '../api/residentApi'
import Residents from './Residents'

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isAdminLike: true }) }))
vi.mock('../context/DialogContext', () => ({ dialog: { toast: vi.fn(), error: vi.fn() } }))
vi.mock('../api/residentApi', () => ({ residentApi: { getAll: vi.fn(), getArchived: vi.fn(), archive: vi.fn(), restore: vi.fn() } }))
vi.mock('../api/dashboardApi', () => ({ dashboardApi: { getMissedConsultations: async () => ({ data: { success: true, data: [] } }) } }))
vi.mock('../api/purokApi', () => ({ purokApi: { getAll: async () => ({ data: { success: true, data: [] } }) } }))
vi.mock('../components/GlassSelect', () => ({ default: () => null }))

it('moves a resident between the active list and archive only after confirmation', async () => {
  const user = userEvent.setup()
  const resident = { id: 1, name: 'Maria Santos', riskLevel: 'Low Risk' }
  const archivedAt = '2026-01-10T00:00:00Z'
  let archived = false
  const response = data => ({ data: { success: true, data } })
  residentApi.getAll.mockImplementation(async () => response(archived ? [] : [resident]))
  residentApi.getArchived.mockImplementation(async () => response(archived ? [{ ...resident, archivedAt }] : []))
  residentApi.archive.mockImplementation(async () => { archived = true })
  residentApi.restore.mockImplementation(async () => { archived = false })

  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Residents /></MemoryRouter>)
  const archiveButton = await screen.findByRole('button', { name: 'Archive Maria Santos' })
  await user.click(archiveButton)
  const confirmation = screen.getByRole('dialog', { name: 'Archive Resident' })
  expect(confirmation).toHaveTextContent('medical history will be preserved')
  await user.click(within(confirmation).getByRole('button', { name: 'Cancel' }))
  expect(residentApi.archive).not.toHaveBeenCalled()

  await user.click(archiveButton)
  await user.click(within(screen.getByRole('dialog', { name: 'Archive Resident' })).getByRole('button', { name: 'Archive' }))
  expect(residentApi.archive).toHaveBeenCalledWith(1)
  expect(await screen.findByText('No residents found')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Archived Residents' }))
  await user.click(await screen.findByRole('button', { name: 'Restore Maria Santos' }))
  await user.click(within(screen.getByRole('dialog', { name: 'Restore Resident' })).getByRole('button', { name: 'Restore' }))
  expect(residentApi.restore).toHaveBeenCalledWith(1)
  expect(await screen.findByText('No archived residents found')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Active Residents' }))
  expect(await screen.findByRole('button', { name: 'Archive Maria Santos' })).toBeInTheDocument()
})

it('shows a resident list error instead of an empty list and lets staff retry', async () => {
  const user = userEvent.setup()
  const message = 'The resident archive migration has not been applied.'
  residentApi.getAll.mockRejectedValueOnce({ response: { data: { message } } })
    .mockResolvedValueOnce({ data: { success: true, data: [{ id: 2, name: 'Juan Reyes', riskLevel: 'Low Risk' }] } })

  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Residents /></MemoryRouter>)
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(screen.queryByText('No residents found')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('Juan Reyes')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
