import { expect, it, vi } from 'vitest'
import { importResidentBatches } from './importResidentBatches'
import { parseResidentSheet } from './residentImport'

const rows = parseResidentSheet([
  ['Name', 'DOB', 'Sex'],
  ...Array.from({ length: 751 }, (_, index) => [`Resident ${index}`, '2016-02-03', 'F']),
])
const reply = (batch, options) => ({ data: { data: options?.validateOnly
  ? { identities: batch.map(row => ({ row: row.rowNumber, key: row.name })) }
  : { importedCount: batch.length } } })

it('validates then saves more than 500 residents from one workbook', async () => {
  const request = vi.fn(async (batch, options) => reply(batch, options))
  const progress = vi.fn()
  expect(await importResidentBatches(rows, request, progress)).toEqual({ importedCount: 751 })
  expect(request.mock.calls.map(([batch, options]) => [batch.length, !!options?.validateOnly])).toEqual([
    [250, true], [250, true], [250, true], [1, true],
    [250, false], [250, false], [250, false], [1, false],
  ])
  expect(progress).toHaveBeenLastCalledWith({ phase: 'Saving', completed: 751 })
})

it('saves nothing if preflight finds a duplicate across batches', async () => {
  const request = vi.fn(async (batch, options) => reply(batch, options))
  const duplicate = { ...rows[0], rowNumber: rows.at(-1).rowNumber }
  const result = await importResidentBatches([...rows.slice(0, -1), duplicate], request, vi.fn())
  expect(result.rowErrors[0]).toMatchObject({ row: duplicate.rowNumber, errors: { duplicate: expect.stringContaining('row 2') } })
  expect(request.mock.calls.every(([, options]) => options?.validateOnly)).toBe(true)
})

it('reports the confirmed count if a later save fails', async () => {
  const request = vi.fn(async (batch, options) => {
    if (!options?.validateOnly && batch[0].rowNumber === 252) throw new Error('Unavailable')
    return reply(batch, options)
  })
  const result = await importResidentBatches(rows, request, vi.fn())
  expect(result).toMatchObject({ writeFailed: true, error: expect.stringContaining('250 of 751') })
  expect(request).toHaveBeenCalledTimes(6)
})

it('does not call the write endpoint if validation is unavailable or malformed', async () => {
  const unavailable = vi.fn().mockRejectedValue({ response: { status: 404 } })
  const malformed = vi.fn().mockResolvedValue({ data: { data: { identities: [null] } } })
  expect((await importResidentBatches(rows.slice(0, 1), unavailable, vi.fn())).error).toContain('backend is up to date')
  expect((await importResidentBatches(rows.slice(0, 1), malformed, vi.fn())).error).toContain('Nothing was saved')
  for (const request of [unavailable, malformed]) {
    expect(request).toHaveBeenCalledExactlyOnceWith(rows.slice(0, 1), { validateOnly: true })
  }
})
