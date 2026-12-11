// The request limit protects the server, not the workbook. Send small batches
// sequentially and validate every batch before the first write.
export const RESIDENT_IMPORT_BATCH_SIZE = 250

function* residentBatches(rows) {
  for (let index = 0; index < rows.length; index += RESIDENT_IMPORT_BATCH_SIZE) {
    yield rows.slice(index, index + RESIDENT_IMPORT_BATCH_SIZE)
  }
}

export async function importResidentBatches(rows, request, onProgress) {
  const seen = new Map()
  let confirmed = 0

  onProgress({ phase: 'Validating', completed: 0 })
  for (const batch of residentBatches(rows)) {
    let identities
    try {
      const { data } = await request(batch, { validateOnly: true })
      identities = data?.data?.identities
      if (!Array.isArray(identities) || identities.length !== batch.length || identities.some((identity, index) =>
        identity?.row !== batch[index].rowNumber || typeof identity?.key !== 'string' || !identity.key)) {
        throw new Error('Invalid validation response')
      }
    } catch (error) {
      return {
        error: `Nothing was saved. ${error.response?.status === 404
          ? 'The import validation service is unavailable. Make sure the backend is up to date.'
          : (error.response?.data?.message || 'Could not validate the workbook. Try again.')}`,
        rowErrors: error.response?.data?.rowErrors || [],
      }
    }
    const duplicates = []
    for (const { row, key } of identities) {
      if (seen.has(key)) duplicates.push({ row, errors: { duplicate: `This profile duplicates row ${seen.get(key)} in this file.` } })
      else seen.set(key, row)
    }
    if (duplicates.length) return { error: 'Nothing was saved. Remove the duplicate rows and try again.', rowErrors: duplicates }
    onProgress({ phase: 'Validating', completed: seen.size })
  }

  onProgress({ phase: 'Saving', completed: 0 })
  for (const batch of residentBatches(rows)) {
    try {
      const { data } = await request(batch)
      if (data?.data?.importedCount !== batch.length) throw new Error('Invalid import response')
    } catch (error) {
      const first = batch[0].rowNumber
      const last = batch.at(-1).rowNumber
      return {
        error: `Import stopped after ${confirmed} of ${rows.length} records were confirmed. Check the resident list for rows ${first}–${last} before retrying. Do not re-import rows already saved.`,
        rowErrors: error.response?.data?.rowErrors || [],
        writeFailed: true,
      }
    }
    confirmed += batch.length
    onProgress({ phase: 'Saving', completed: confirmed })
  }
  return { importedCount: confirmed }
}
