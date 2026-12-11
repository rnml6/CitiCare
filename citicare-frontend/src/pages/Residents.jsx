// pages/Residents.jsx
import { useDataRefresh } from '../utils/useDataRefresh'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  Search, Plus, Users as UsersIcon, Pencil, Archive, ArchiveRestore,
  ArrowLeft, Save, Loader2, AlertTriangle
} from 'lucide-react'
import { residentApi } from '../api/residentApi'
import { dashboardApi } from '../api/dashboardApi'
import { purokApi } from '../api/purokApi'
import GlassCard from '../components/GlassCard'
import GlassButton from '../components/GlassButton'
import GlassInput from '../components/GlassInput'
import GlassSelect from '../components/GlassSelect'
import Modal from '../components/Modal'
import StatCard from '../components/StatCard'
import PriorityResidentsSidebar from '../components/PriorityResidentsSidebar'
import ResidentDetail from '../components/LazyResidentDetail'
import { SkeletonResidentsPage } from '../components/Skeleton'
import Pagination from '../components/Pagination'
import ConfirmModal from '../components/ConfirmModal'
import { dialog } from '../context/DialogContext'
import { useAuth } from '../context/AuthContext'
import { confirmCreate, confirmUpdate } from '../utils/crudConfirm'
import { focusFirstError } from '../utils/focusInvalidField'
import { getRiskColor, getRiskScoreColor, formatDate, focusGroupLabel, focusGroupsMatch, formatAgeLong, sortResidentsAlphabetically } from '../utils/helpers'
import {
  GENDER_OPTIONS,
  validateResidentFields,
  residentSaveErrorMessage,
  hasErrors,
  sanitizePhoneInput,
  blockPhoneKeys
} from '../utils/validation'

const Residents = () => {
  const { isAdminLike } = useAuth()
  const [residents, setResidents] = useState([])
  const [archivedResidents, setArchivedResidents] = useState([])
  const [showArchive, setShowArchive] = useState(false)
  const [archiveLoading, setArchiveLoading] = useState(false)
  const [archiveError, setArchiveError] = useState('')
  const [recentlyAddedIds, setRecentlyAddedIds] = useState([])
  const [missedConsultations, setMissedConsultations] = useState([])
  const [puroks, setPuroks] = useState([])
  const [loading, setLoading] = useState(true)
  const [residentLoadError, setResidentLoadError] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [changingArchive, setChangingArchive] = useState(false)
  const [page, setPage] = useState(1)
  const perPage = 12

  const [filterPurok, setFilterPurok] = useState('all')
  const [filterRisk, setFilterRisk] = useState('all')
  const [filterFocusGroup, setFilterFocusGroup] = useState('all')

  const [showAddModal, setShowAddModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [editingResident, setEditingResident] = useState(null)
  const [saving, setSaving] = useState(false)
  const [formErrors, setFormErrors] = useState({})
  const [archiveTarget, setArchiveTarget] = useState(null)

  const [formData, setFormData] = useState({
    name: '', dateOfBirth: '', age: '', gender: '', civilStatus: 'Single',
    purokId: '', contactNumber: '', contactPerson: '', contactPersonNumber: '',
    contactPersonAddress: '', lastCheckup: '', focusGroups: [],
    chronicConditions: [], motherName: '', fatherName: '', disabilityType: ''
  })
  // Infant (Mother/Father Name) + PWD disability inputs show when these are true.
  const isInfantResident = (formData.focusGroups || []).includes('infant')
  const isPwdResident = (formData.focusGroups || []).includes('pwd')
   const [ageDisplay, setAgeDisplay] = useState('')

  const [selectedResidentId, setSelectedResidentId] = useState(null)
  const [showDetailModal, setShowDetailModal] = useState(false)
  const [returnTo, setReturnTo] = useState(null)
  const [returnState, setReturnState] = useState(null)

  const openDetailModal = (resident) => {
    setSelectedResidentId(resident.id)
    setShowDetailModal(true)
  }

  const closeDetailModal = () => {
    setShowDetailModal(false)
    setSelectedResidentId(null)
    fetchResidents()
    // If this detail was opened from another page (Dashboard/Purok),
    // Close returns to that previous page/modal instead of staying here.
    if (returnTo) {
      const dest = returnTo
      const state = returnState
      setReturnTo(null)
      setReturnState(null)
      navigate(dest, { state: state || {} })
    }
  }

  const removeFromActiveList = (archivedId) => {
    setResidents(prev => prev.filter(r => String(r.id) !== String(archivedId)))
    setRecentlyAddedIds(prev => prev.filter(id => String(id) !== String(archivedId)))
  }

  const navigate = useNavigate()
  const location = useLocation()

  const fetchResidents = useCallback(async (background = false) => {
    if (!background) setLoading(true)
    try {
      const { data } = await residentApi.getAll()
      setResidents(data.data)
      setResidentLoadError('')
    } catch (error) {
      setResidentLoadError(error.response?.data?.message || 'Unable to load residents. Please try again.')
    } finally {
      if (!background) setLoading(false)
    }
  }, [])
  const fetchArchive = useCallback(async (background = false) => {
    if (!background) setArchiveLoading(true)
    try {
      const response = await residentApi.getArchived()
      setArchivedResidents(response.data.data)
      setArchiveError('')
    } catch (error) {
      setArchiveError(error.response?.data?.message || 'Unable to load archived residents')
    } finally {
      if (!background) setArchiveLoading(false)
    }
  }, [])
  const fetchPuroks = useCallback(async () => {
    try { const response = await purokApi.getAll(); if (response.data.success) setPuroks(response.data.data) }
    catch (error) { console.error('Error fetching puroks:', error) }
  }, [])
  const fetchMissedConsultations = useCallback(async () => {
    try { const response = await dashboardApi.getMissedConsultations(); if (response.data.success) setMissedConsultations(response.data.data || []) }
    catch (error) { console.error('Error fetching missed consultations:', error) }
  }, [])

  useEffect(() => { fetchResidents(); fetchPuroks(); fetchMissedConsultations() }, [fetchResidents, fetchPuroks, fetchMissedConsultations])
  const viewingArchive = isAdminLike && showArchive
  useEffect(() => { if (viewingArchive) fetchArchive() }, [viewingArchive, fetchArchive])
  useDataRefresh(() => viewingArchive ? fetchArchive(true) : Promise.all([fetchResidents(true), fetchPuroks(), fetchMissedConsultations()]), !loading)
  const listError = viewingArchive ? archiveError : residentLoadError

  // Open detail modal when navigated here with viewResidentId (Dashboard/Purok flows) - modal only, no page
  useEffect(() => {
    if (location.state?.viewResidentId) {
      setSelectedResidentId(location.state.viewResidentId)
      setShowDetailModal(true)
      if (location.state?.from && location.state.from !== '/residents') {
        setReturnTo(location.state.from)
        setReturnState(location.state?.returnState || null)
      }
      window.history.replaceState({}, document.title)
    }
  }, [location.state])

  const calculateAge = dateOfBirth => {
    if (!dateOfBirth) return { years: 0, display: '' }
    const today = new Date()
    const birthDate = new Date(dateOfBirth)
    let years = today.getFullYear() - birthDate.getFullYear()
    let months = today.getMonth() - birthDate.getMonth()
    if (today.getDate() < birthDate.getDate()) months--
    if (months < 0) { years--; months += 12 }
    // Single-unit display comes from the shared universal helper;
    // years stays full years for infant/senior classification.
    const display = formatAgeLong(dateOfBirth)
    return { years, display }
  }

  const openAddModal = () => {
    setFormData({ name: '', dateOfBirth: '', age: '', gender: '', civilStatus: 'Single', purokId: '', contactNumber: '', contactPerson: '', contactPersonNumber: '', contactPersonAddress: '', lastCheckup: '', focusGroups: [], chronicConditions: [], motherName: '', fatherName: '', disabilityType: '' })
    setAgeDisplay('')
    setEditingResident(null)
    setShowAddModal(true)
  }

  const openEditModal = async (resident) => {
    setEditingResident(resident)
    try {
      const response = await residentApi.getById(resident.id)
      if (response.data.success) {
        const full = response.data.data
        setFormData({
          name: full.name || '', dateOfBirth: full.dateOfBirth || '',
          age: full.age || '', gender: full.gender || '',
          civilStatus: full.civilStatus || 'Single', purokId: full.purokId || '',
          contactNumber: full.contactNumber || '', contactPerson: full.contactPerson || '',
          contactPersonNumber: full.contactPersonNumber || '',
          contactPersonAddress: full.contactPersonAddress || '',
          lastCheckup: full.lastCheckup || '',
          focusGroups: full.focusGroups || [], chronicConditions: full.chronicConditions || [],
          motherName: full.motherName || '', fatherName: full.fatherName || '',
          disabilityType: full.disabilityType || ''
        })
        if (full.dateOfBirth) {
          const ageData = calculateAge(full.dateOfBirth)
          setAgeDisplay(ageData.display)
        }
      }
    } catch (error) {
      console.error('Error fetching resident for edit:', error)
      setFormData({
        name: resident.name || '', dateOfBirth: resident.dateOfBirth || '',
        age: resident.age || '', gender: resident.gender || '',
        civilStatus: resident.civilStatus || 'Single', purokId: resident.purokId || '',
        contactNumber: resident.contactNumber || '', contactPerson: resident.contactPerson || '',
        contactPersonNumber: resident.contactPersonNumber || '',
        contactPersonAddress: resident.contactPersonAddress || '',
        lastCheckup: resident.lastCheckup || '',
        focusGroups: resident.focusGroups || [], chronicConditions: resident.chronicConditions || [],
        motherName: resident.motherName || '', fatherName: resident.fatherName || '',
        disabilityType: resident.disabilityType || ''
      })
      if (resident.dateOfBirth) {
        const ageData = calculateAge(resident.dateOfBirth)
        setAgeDisplay(ageData.display)
      }
    }
    setShowEditModal(true)
  }

  const closeModal = () => { setShowAddModal(false); setShowEditModal(false); setEditingResident(null); setFormErrors({}) }

  const handleFormChange = (field, value) => {
    const nextValue = (field === 'contactNumber' || field === 'contactPersonNumber')
      ? sanitizePhoneInput(value)
      : value
    setFormData(prev => ({ ...prev, [field]: nextValue }))
    setFormErrors(prev => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  const handleFocusGroupToggle = (group) => {
    setFormData(prev => {
      const current = prev.focusGroups || []
      if (current.includes(group)) {
        const next = { ...prev, focusGroups: current.filter(g => g !== group) }
        if (group === 'pwd') next.disabilityType = ''
        return next
      }
      return { ...prev, focusGroups: [...current, group] }
    })
  }

  useEffect(() => {
    if (formData.dateOfBirth) {
      const ageData = calculateAge(formData.dateOfBirth)
      setAgeDisplay(ageData.display)
      setFormData(prev => {
        const age = ageData.years
        let focusGroups = [...(prev.focusGroups || [])]
        if (age >= 0 && age < 5) { if (!focusGroups.includes('infant')) focusGroups.push('infant') }
        else { focusGroups = focusGroups.filter(g => g !== 'infant') }
        if (age >= 60) { if (!focusGroups.includes('senior')) focusGroups.push('senior') }
        else { focusGroups = focusGroups.filter(g => g !== 'senior') }
        if ((prev.chronicConditions || []).length > 0) { if (!focusGroups.includes('withCondition')) focusGroups.push('withCondition') }
        else { focusGroups = focusGroups.filter(g => g !== 'withCondition') }
        if (prev.gender === 'Male') focusGroups = focusGroups.filter(g => g !== 'pregnant')
        return { ...prev, age: age.toString(), focusGroups }
      })
    } else {
      setAgeDisplay('')
      setFormData(prev => ({ ...prev, age: '' }))
    }
  }, [formData.dateOfBirth, formData.chronicConditions, formData.gender])

  const handleSave = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const errors = validateResidentFields(formData)
    if (hasErrors(errors)) {
      setFormErrors(errors)
      focusFirstError(errors, form)
      return
    }
    setFormErrors({})
    const confirmed = editingResident
      ? await confirmUpdate('resident', `Please confirm that you want to save the changes to ${formData.name}.`)
      : await confirmCreate('resident', `Please confirm that you want to add ${formData.name}.`)
    if (!confirmed) return
    setSaving(true)
    try {
      const ageData = calculateAge(formData.dateOfBirth)
      const age = ageData.years
      let focusGroups = [...(formData.focusGroups || [])]
      const isInfantAge = age >= 0 && age < 5
      const isPwdChecked = focusGroups.includes('pwd')
      if (isInfantAge) { if (!focusGroups.includes('infant')) focusGroups.push('infant') }
      else { focusGroups = focusGroups.filter(g => g !== 'infant') }
      if (age >= 60) { if (!focusGroups.includes('senior')) focusGroups.push('senior') }
      else { focusGroups = focusGroups.filter(g => g !== 'senior') }
      if ((formData.chronicConditions || []).length > 0) { if (!focusGroups.includes('withCondition')) focusGroups.push('withCondition') }
      else { focusGroups = focusGroups.filter(g => g !== 'withCondition') }
      if (formData.gender === 'Male') focusGroups = focusGroups.filter(g => g !== 'pregnant')
      const dataToSend = {
        ...formData, age, focusGroups, isPwd: isPwdChecked,
        motherName: isInfantAge ? (formData.motherName?.trim() || null) : null,
        fatherName: isInfantAge ? (formData.fatherName?.trim() || null) : null,
        disabilityType: isPwdChecked ? (formData.disabilityType?.trim() || null) : null
      }
      if (editingResident) { await residentApi.update(editingResident.id, dataToSend) }
      else {
        const response = await residentApi.create(dataToSend)
        const createdId = response?.data?.data?.id
        if (createdId != null) {
          // Pin the new resident to the top until the page is reloaded.
          setRecentlyAddedIds(prev => [createdId, ...prev.filter(id => String(id) !== String(createdId))])
          setPage(1)
        }
      }
      closeModal()
      fetchResidents()
      dialog.toast(editingResident ? 'Resident updated successfully.' : 'Resident added successfully.', 'success')
    } catch (error) {
      dialog.error(residentSaveErrorMessage(error, 'Failed to save resident'), 'Unable to save resident')
    }
    finally { setSaving(false) }
  }

  const confirmArchiveChange = async () => {
    if (!archiveTarget || changingArchive) return
    const { id, archivedAt } = archiveTarget
    const action = archivedAt ? 'restore' : 'archive'
    try {
      setChangingArchive(true)
      await residentApi[action](id)
      if (archivedAt) {
        setArchivedResidents(prev => prev.filter(r => r.id !== id))
        await fetchResidents(true)
      } else {
        removeFromActiveList(id)
      }
      dialog.toast(archivedAt ? 'Resident restored.' : 'Resident archived.', 'success')
    } catch (error) {
      dialog.error(error.response?.data?.message || `Failed to ${action} resident`, `Unable to ${action} resident`)
    } finally {
      setChangingArchive(false)
      setArchiveTarget(null)
    }
  }

  const listedResidents = viewingArchive ? archivedResidents : residents
  const sortedResidents = useMemo(() => sortResidentsAlphabetically(listedResidents, recentlyAddedIds), [listedResidents, recentlyAddedIds])
  const filteredResidents = useMemo(() => {
    const query = searchTerm.toLowerCase()
    return sortedResidents.filter(resident => {
      const matchesSearch = !query || resident.name?.toLowerCase().includes(query) || resident.purok?.toLowerCase().includes(query)
      if (!matchesSearch) return false
      if (filterPurok !== 'all' && resident.purok !== filterPurok) return false
      if (filterRisk !== 'all' && resident.riskLevel !== filterRisk) return false
      if (filterFocusGroup !== 'all') { if (filterFocusGroup === 'none') { if ((resident.focusGroups || []).length > 0) return false } else { if (!focusGroupsMatch(resident.focusGroups, filterFocusGroup)) return false } }
      return true
    })
  }, [sortedResidents, searchTerm, filterPurok, filterRisk, filterFocusGroup])

  const hasActiveFilters = filterPurok !== 'all' || filterRisk !== 'all' || filterFocusGroup !== 'all' || searchTerm !== ''

  const riskCounts = useMemo(() => residents.reduce((counts, resident) => {
    const level = String(resident.riskLevel || '').toLowerCase()
    if (level.includes('critical')) counts.critical += 1
    else if (level.includes('high')) counts.high += 1
    else if (level.includes('moderate')) counts.moderate += 1
    else if (level.includes('low')) counts.low += 1
    return counts
  }, { critical: 0, high: 0, moderate: 0, low: 0 }), [residents])

  useEffect(() => { setPage(1) }, [searchTerm, filterPurok, filterRisk, filterFocusGroup, viewingArchive])

  const totalPages = Math.ceil(filteredResidents.length / perPage)
  const safePage = Math.min(page, Math.max(1, totalPages))
  const paginatedResidents = filteredResidents.slice((safePage - 1) * perPage, safePage * perPage)

  if (loading) return <SkeletonResidentsPage count={6} />

  return (
    <div className='space-y-4 sm:space-y-6 animate-fade-in'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='pl-1 flex flex-col sm:flex-row sm:items-center sm:gap-2'>
          <h1 className='text-2xl font-bold text-white'>{viewingArchive ? 'Archived Residents' : 'Residents'}</h1>
          {!listError && <p className='text-sm text-white/75'>{filteredResidents.length} of {listedResidents.length} residents{hasActiveFilters && ' (filtered)'}</p>}
        </div>
        <div className='ml-auto flex flex-wrap gap-2'>
          {isAdminLike && <GlassButton variant='secondary' icon={viewingArchive ? UsersIcon : Archive} onClick={() => setShowArchive(!viewingArchive)}>{viewingArchive ? 'Active Residents' : 'Archived Residents'}</GlassButton>}
          {!viewingArchive && <GlassButton size='lg' icon={Plus} title='Add Resident' onClick={openAddModal}>
            <span className='hidden sm:inline'>Add Resident</span>
          </GlassButton>}
        </div>
      </div>

      {/* Risk summary cards: desktop only — mobile/tablet layout stays as-is */}
      {!viewingArchive && !listError && <div className='hidden xl:grid xl:grid-cols-4 gap-3'>
        <StatCard label='Critical Risk' value={riskCounts.critical} icon={AlertTriangle} color='red' />
        <StatCard label='High Risk' value={riskCounts.high} icon={AlertTriangle} color='orange' />
        <StatCard label='Moderate Risk' value={riskCounts.moderate} icon={UsersIcon} color='yellow' />
        <StatCard label='Low Risk' value={riskCounts.low} icon={UsersIcon} color='green' />
      </div>}

      <div className='space-y-3'>
        <GlassInput icon={Search} placeholder='Search residents by name or purok...' value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />

        {/* Mobile uses compact full-width dropdowns; desktop retains filter pills. */}
        <div className='grid grid-cols-3 items-center gap-2 sm:flex sm:flex-wrap sm:gap-2'>
          <GlassSelect
            aria-label='Filter by purok'
            value={filterPurok}
            allowCustom
            onChange={v => setFilterPurok(v === '' ? 'all' : v)}
            size='sm'
            className='w-full min-w-0 sm:hidden'
            options={[{ value: 'all', label: 'All Puroks' }, ...[...puroks].sort((a, b) => a.name?.localeCompare(b.name)).map(purok => ({ value: purok.name, label: purok.name }))]}
          />
          <span className='hidden sm:inline text-[11px] sm:text-xs text-white/65 mr-0.5 sm:mr-1'>Purok:</span>
          <GlassSelect
            value={filterPurok}
            allowCustom
            onChange={v => setFilterPurok(v === '' ? 'all' : v)}
            size='sm'
            autoWidth
            className='hidden sm:block shrink-0'
            options={[{ value: 'all', label: 'All Puroks' }, ...[...puroks].sort((a, b) => a.name?.localeCompare(b.name)).map(purok => ({ value: purok.name, label: purok.name }))]}
          />
          <GlassSelect
            aria-label='Filter by risk'
            value={filterRisk}
            onChange={setFilterRisk}
            allowCustom={false}
            size='sm'
            className='w-full min-w-0 sm:hidden'
            options={[
              { value: 'all', label: 'All Risks' },
              { value: 'Critical Risk', label: 'Critical' },
              { value: 'High Risk', label: 'High' },
              { value: 'Moderate Risk', label: 'Moderate' },
              { value: 'Low Risk', label: 'Low' }
            ]}
          />
          <span className='hidden sm:inline text-[11px] sm:text-xs text-white/65 mr-0.5 sm:mr-1 ml-2 sm:ml-4'>Risk:</span>
          {[
            { value: 'all', label: 'All' },
            { value: 'Critical Risk', label: 'Critical' },
            { value: 'High Risk', label: 'High' },
            { value: 'Moderate Risk', label: 'Moderate' },
            { value: 'Low Risk', label: 'Low' }
          ].map(opt => (
            <button
              key={opt.value}
              onClick={() => setFilterRisk(opt.value)}
              className={`hidden sm:flex px-2.5 py-1.5 rounded-md sm:rounded-lg text-xs sm:text-sm font-medium transition-all duration-200 ${
                filterRisk === opt.value
                  ? 'bg-blue-500/40 text-blue-200 border border-blue-400/40'
                  : 'bg-white/10 text-white/85 hover:bg-white/20 border border-white/20'
              }`}
            >
              {opt.label}
            </button>
          ))}
          <GlassSelect
            aria-label='Filter by group'
            value={filterFocusGroup}
            onChange={setFilterFocusGroup}
            allowCustom={false}
            size='sm'
            className='w-full min-w-0 sm:hidden'
            options={[
              { value: 'all', label: 'All Groups' },
              { value: 'infant', label: 'Infant' },
              { value: 'pregnant', label: 'Pregnant' },
              { value: 'pwd', label: 'PWD' },
              { value: 'senior', label: 'Senior' },
              { value: 'withCondition', label: 'w/ Condition' },
              { value: 'none', label: 'None' }
            ]}
          />
          <span className='hidden sm:inline text-[11px] sm:text-xs text-white/65 mr-0.5 sm:mr-1 ml-2 sm:ml-4'>Group:</span>
          {[
            { value: 'all', label: 'All' },
            { value: 'infant', label: 'Infant' },
            { value: 'pregnant', label: 'Pregnant' },
            { value: 'pwd', label: 'PWD' },
            { value: 'senior', label: 'Senior' },
            { value: 'withCondition', label: 'w/ Condition' },
            { value: 'none', label: 'None' }
          ].map(opt => (
            <button
              key={opt.value}
              onClick={() => setFilterFocusGroup(opt.value)}
              className={`hidden sm:flex px-2.5 py-1.5 rounded-md sm:rounded-lg text-xs sm:text-sm font-medium transition-all duration-200 ${
                filterFocusGroup === opt.value
                  ? 'bg-blue-500/40 text-blue-200 border border-blue-400/40'
                  : 'bg-white/10 text-white/85 hover:bg-white/20 border border-white/20'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className={`grid grid-cols-1 gap-4 ${viewingArchive ? '' : 'xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start'}`}>
        <div className='min-w-0 space-y-4'>
          {viewingArchive && archiveLoading ? <p role='status' className='text-white/75'>Loading archived residents…</p>
            : listError ? (
              <GlassCard hover={false} className='space-y-3'>
                <p role='alert' className='text-white/75'>{listError}</p>
                <GlassButton variant='secondary' onClick={() => viewingArchive ? fetchArchive() : fetchResidents()}>Retry</GlassButton>
              </GlassCard>
            )
            : filteredResidents.length > 0 ? (
            <>
              <div className='grid grid-cols-1 gap-3'>
                {paginatedResidents.map(resident => (
                  <GlassCard key={resident.id} onClick={() => openDetailModal(resident)} className='cursor-pointer'>
                    <div className='flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3'>
                      <div className='flex items-center gap-3 sm:flex-1 min-w-0'>
                        <div className='min-w-0'>
                          <h3 className='text-white text-xl font-semibold truncate'>{resident.name}</h3>
                          <p className='text-sm text-white/75 pl-0.5 sm:pl-0'>
                            {resident.dateOfBirth ? calculateAge(resident.dateOfBirth).display : (resident.age != null ? resident.age + 'y' : 'N/A')}
                            <span className='text-white/50 mx-1.5'>•</span>{resident.gender || 'N/A'}
                            <span className='hidden sm:inline'><span className='text-white/50 mx-1.5'>•</span>{resident.purok || 'No Purok'}</span>
                            {viewingArchive && <span className='inline-block text-xs text-white/65'><span className='text-white/50 mx-1.5' aria-hidden='true'>•</span>Archived {formatDate(resident.archivedAt)}</span>}
                          </p>
                        </div>
                      </div>
                      <div className='flex flex-wrap items-center gap-2 sm:shrink-0'>
                        <div className='flex min-w-0 items-center gap-2'>
                        {resident.focusGroups?.length > 0 && (
                        <div className='shrink-0'>
                          <div className='hidden sm:flex flex-wrap gap-1'>
                            {resident.focusGroups.map(group => <span key={group} className='resident-focus-badge px-2 py-0.5 bg-blue-500/20 text-blue-300 border border-blue-400/30 rounded-full text-[10px] font-medium'>{focusGroupLabel(group)}</span>)}
                          </div>
                          <div className='flex sm:hidden flex-wrap gap-1'>
                            <span className='resident-focus-badge px-2 py-0.5 bg-blue-500/20 text-blue-300 border border-blue-400/30 rounded-full text-[10px] font-medium'>{focusGroupLabel(resident.focusGroups[0])}</span>
                            {resident.focusGroups.length > 1 && <span className='resident-focus-badge px-2 py-0.5 bg-blue-500/20 text-blue-300 border border-blue-400/30 rounded-full text-[10px] font-medium'>+{resident.focusGroups.length - 1}</span>}
                          </div>
                        </div>
                      )}
                        <span className={`badge ${getRiskColor(resident.riskLevel)}`}>{resident.riskLevel}</span>
                        </div>
                        <div className='ml-auto flex items-center gap-1 sm:ml-0' onClick={e => e.stopPropagation()}>
                          {!viewingArchive && <button onClick={() => openEditModal(resident)} className='p-1.5 rounded-lg hover:bg-white/10 text-white/75 hover:text-blue-400' title='Edit'><Pencil className='w-4 h-4' /></button>}
                          {isAdminLike && <button onClick={() => setArchiveTarget(resident)} className='p-1.5 rounded-lg hover:bg-white/10 text-white/75 hover:text-blue-400' title={viewingArchive ? 'Restore Resident' : 'Archive Resident'} aria-label={`${viewingArchive ? 'Restore' : 'Archive'} ${resident.name}`}>{viewingArchive ? <ArchiveRestore className='w-4 h-4' /> : <Archive className='w-4 h-4' />}</button>}
                        </div>
                      </div>
                    </div>
                  </GlassCard>
                ))}
              </div>
              <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} total={filteredResidents.length} perPage={perPage} />
            </>
          ) : (
            <GlassCard hover={false} className='text-center py-12'>
              <UsersIcon className='w-16 h-16 text-white/50 mx-auto mb-4' />
              <p className='text-white/65 text-sm mb-2'>{viewingArchive ? 'No archived residents found' : 'No residents found'}</p>
            </GlassCard>
          )}
        </div>

        {!viewingArchive && !listError && <PriorityResidentsSidebar
          residents={residents}
          missedConsultations={missedConsultations}
          onOpenResident={openDetailModal}
        />}
      </div>

      {/* Add Resident Modal */}
      <Modal isOpen={showAddModal} onClose={closeModal} title="Add New Resident" panelClassName='resident-add-modal'>
        <form onSubmit={handleSave} className="space-y-4">
          <GlassInput label='Full Name *' value={formData.name} onChange={e => handleFormChange('name', e.target.value)} error={formErrors.name} required placeholder='Enter full name' />
          <div className='grid grid-cols-2 gap-3'>
            <GlassInput label='Date of Birth *' type='date' value={formData.dateOfBirth} onChange={e => handleFormChange('dateOfBirth', e.target.value)} error={formErrors.dateOfBirth} required />
            <div className='space-y-1.5'><label className='block text-sm text-blue-200'>Age</label><input type='text' value={ageDisplay} readOnly className='glass-input text-white/75 cursor-not-allowed' /></div>
          </div>
          <div className='grid grid-cols-2 gap-3'>
            <GlassSelect label='Gender *' value={formData.gender} onChange={v => handleFormChange('gender', v)} error={formErrors.gender} required allowCustom={false} placeholder='Select gender' options={GENDER_OPTIONS} />
            <GlassSelect label='Civil Status' value={formData.civilStatus} onChange={v => handleFormChange('civilStatus', v)} allowCustom={false} options={[{ value: 'Married', label: 'Married' }, { value: 'Separated', label: 'Separated' }, { value: 'Single', label: 'Single' }, { value: 'Widowed', label: 'Widowed' }]} />
          </div>
          <GlassInput label='Contact Number' type='tel' inputMode='tel' maxLength={11} onKeyDown={blockPhoneKeys} value={formData.contactNumber} onChange={e => handleFormChange('contactNumber', e.target.value)} error={formErrors.contactNumber} placeholder='Enter contact number' />
          <GlassSelect label='Purok' value={formData.purokId} onChange={v => handleFormChange('purokId', v)} allowCustom={false} allowClear placeholder='Select purok' options={[...[...puroks].sort((a, b) => a.name?.localeCompare(b.name)).map(p => ({ value: String(p.id), label: p.name }))]} />
<GlassInput label='Last Checkup' type='date' value={formData.lastCheckup} onChange={e => handleFormChange('lastCheckup', e.target.value)} error={formErrors.lastCheckup} />
            {isInfantResident && (
              <div className='grid grid-cols-2 gap-3'>
                <GlassInput label="Mother's Name" value={formData.motherName} onChange={e => handleFormChange('motherName', e.target.value)} placeholder="Enter mother's name" />
                <GlassInput label="Father's Name" value={formData.fatherName} onChange={e => handleFormChange('fatherName', e.target.value)} placeholder="Enter father's name" />
              </div>
            )}
            <div className="border-t border-white/10 my-2"></div>
            <div className="space-y-2">
            <label className="block text-xs text-blue-200 font-medium">Focus Groups</label>
            <div className="grid grid-cols-2 gap-2">
              {formData.gender !== 'Male' && (
                <label className={`flex items-center space-x-2 p-2.5 rounded-xl border cursor-pointer transition-all text-sm ${formData.focusGroups.includes('pregnant') ? 'bg-pink-500/20 border-pink-400/60 text-pink-200' : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'}`}>
                  <input type="checkbox" checked={formData.focusGroups.includes('pregnant')} onChange={() => handleFocusGroupToggle('pregnant')} className="w-4 h-4 rounded border-white/20 bg-white/5 text-pink-500 focus:ring-pink-400/50" />
                  <span>Pregnant</span>
                </label>
              )}
              <label className={`flex items-center space-x-2 p-2.5 rounded-xl border cursor-pointer transition-all text-sm ${formData.focusGroups.includes('pwd') ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200' : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'}`}>
                <input type="checkbox" checked={formData.focusGroups.includes('pwd')} onChange={() => handleFocusGroupToggle('pwd')} className="w-4 h-4 rounded border-white/20 bg-white/5 text-cyan-500 focus:ring-cyan-400/50" />
                <span>PWD</span>
              </label>
            </div>
            <div className="flex flex-wrap gap-2 mt-1">
              {formData.focusGroups.includes('pregnant') && <span className="px-3 py-1.5 bg-pink-500/20 text-pink-300 border border-pink-400/40 rounded-full text-xs font-medium">Pregnant</span>}
              {formData.focusGroups.includes('pwd') && <span className="px-3 py-1.5 bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 rounded-full text-xs font-medium">PWD</span>}
              {formData.focusGroups.includes('infant') && <span className="px-3 py-1.5 bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 rounded-full text-xs font-medium">Infant (0-59 months)</span>}
              {formData.focusGroups.includes('senior') && <span className="px-3 py-1.5 bg-purple-500/20 text-purple-300 border border-purple-400/40 rounded-full text-xs font-medium">Senior (60+)</span>}
              {formData.focusGroups.includes('withCondition') && <span className="px-3 py-1.5 bg-orange-500/20 text-orange-300 border border-orange-400/40 rounded-full text-xs font-medium">With Condition</span>}
              {formData.focusGroups.length === 0 && <span className="text-xs text-white/50">Select groups above</span>}
            </div>
            {isPwdResident && (
              <GlassInput label='Specify Disability *' value={formData.disabilityType} onChange={e => handleFormChange('disabilityType', e.target.value)} error={formErrors.disabilityType} required placeholder='Enter resident disability' />
            )}
            </div>
            <div className="border-t border-white/10 my-2"></div>
            <label className="block text-xs text-blue-200 font-medium mb-2">Emergency Contact</label>
            <div className="grid grid-cols-2 gap-3">
              <GlassInput label='Contact Person' value={formData.contactPerson} onChange={e => handleFormChange('contactPerson', e.target.value)} placeholder='Name' />
              <GlassInput label='Contact Person Number' type='tel' inputMode='tel' maxLength={11} onKeyDown={blockPhoneKeys} value={formData.contactPersonNumber} onChange={e => handleFormChange('contactPersonNumber', e.target.value)} placeholder='Phone' />
            </div>
            <GlassInput label='Contact Person Address' value={formData.contactPersonAddress} onChange={e => handleFormChange('contactPersonAddress', e.target.value)} placeholder='Address' />
            <div className='flex justify-end gap-3'><GlassButton variant='secondary' type='button' onClick={closeModal}>Cancel</GlassButton><GlassButton type='submit' loading={saving}>Add Resident</GlassButton></div>
        </form>
      </Modal>

      {/* Edit Resident Modal */}
      <Modal isOpen={showEditModal} onClose={closeModal} title="Edit Resident Profile" panelClassName='resident-add-modal'>
        <form onSubmit={handleSave} className="space-y-4">
          <GlassInput label='Full Name *' value={formData.name} onChange={e => handleFormChange('name', e.target.value)} error={formErrors.name} required placeholder='Enter full name' />
          <div className='grid grid-cols-2 gap-3'>
            <GlassInput label='Date of Birth *' type='date' value={formData.dateOfBirth} onChange={e => handleFormChange('dateOfBirth', e.target.value)} error={formErrors.dateOfBirth} required />
            <div className='space-y-1.5'><label className='block text-sm text-blue-200'>Age</label><input type='text' value={ageDisplay} readOnly className='glass-input text-white/75 cursor-not-allowed' /></div>
          </div>
          <div className='grid grid-cols-2 gap-3'>
            <GlassSelect label='Gender *' value={formData.gender} onChange={v => handleFormChange('gender', v)} error={formErrors.gender} required allowCustom={false} placeholder='Select gender' options={GENDER_OPTIONS} />
            <GlassSelect label='Civil Status' value={formData.civilStatus} onChange={v => handleFormChange('civilStatus', v)} allowCustom={false} options={[{ value: 'Married', label: 'Married' }, { value: 'Separated', label: 'Separated' }, { value: 'Single', label: 'Single' }, { value: 'Widowed', label: 'Widowed' }]} />
          </div>
          <GlassInput label='Contact Number' type='tel' inputMode='tel' maxLength={11} onKeyDown={blockPhoneKeys} value={formData.contactNumber} onChange={e => handleFormChange('contactNumber', e.target.value)} error={formErrors.contactNumber} placeholder='Enter contact number' />
          <GlassSelect label='Purok' value={formData.purokId} onChange={v => handleFormChange('purokId', v)} allowCustom={false} allowClear placeholder='Select purok' options={[...[...puroks].sort((a, b) => a.name?.localeCompare(b.name)).map(p => ({ value: String(p.id), label: p.name }))]} />
          <GlassInput label='Last Checkup' type='date' value={formData.lastCheckup} onChange={e => handleFormChange('lastCheckup', e.target.value)} error={formErrors.lastCheckup} />
            {isInfantResident && (
              <div className='grid grid-cols-2 gap-3'>
                <GlassInput label="Mother's Name" value={formData.motherName} onChange={e => handleFormChange('motherName', e.target.value)} placeholder="Enter mother's name" />
                <GlassInput label="Father's Name" value={formData.fatherName} onChange={e => handleFormChange('fatherName', e.target.value)} placeholder="Enter father's name" />
              </div>
            )}
           <div className="space-y-2">
            <label className="block text-xs text-blue-200 font-medium">Focus Groups</label>
            <div className="grid grid-cols-2 gap-2">
              {formData.gender !== 'Male' && (
                <label className={`flex items-center space-x-2 p-2.5 rounded-xl border cursor-pointer transition-all text-sm ${formData.focusGroups.includes('pregnant') ? 'bg-pink-500/20 border-pink-400/60 text-pink-200' : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'}`}>
                  <input type="checkbox" checked={formData.focusGroups.includes('pregnant')} onChange={() => handleFocusGroupToggle('pregnant')} className="w-4 h-4 rounded border-white/20 bg-white/5 text-pink-500 focus:ring-pink-400/50" />
                  <span>Pregnant</span>
                </label>
              )}
              <label className={`flex items-center space-x-2 p-2.5 rounded-xl border cursor-pointer transition-all text-sm ${formData.focusGroups.includes('pwd') ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200' : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'}`}>
                <input type="checkbox" checked={formData.focusGroups.includes('pwd')} onChange={() => handleFocusGroupToggle('pwd')} className="w-4 h-4 rounded border-white/20 bg-white/5 text-cyan-500 focus:ring-cyan-400/50" />
                <span>PWD</span>
              </label>
            </div>
             <div className="flex flex-wrap gap-2 mt-1">
               {formData.focusGroups.includes('pregnant') && <span className="px-3 py-1.5 bg-pink-500/20 text-pink-300 border border-pink-400/40 rounded-full text-xs font-medium">Pregnant</span>}
               {formData.focusGroups.includes('pwd') && <span className="px-3 py-1.5 bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 rounded-full text-xs font-medium">PWD</span>}
               {formData.focusGroups.includes('infant') && <span className="px-3 py-1.5 bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 rounded-full text-xs font-medium">Infant (0-59 months)</span>}
               {formData.focusGroups.includes('senior') && <span className="px-3 py-1.5 bg-purple-500/20 text-purple-300 border border-purple-400/40 rounded-full text-xs font-medium">Senior (60+)</span>}
               {formData.focusGroups.includes('withCondition') && <span className="px-3 py-1.5 bg-orange-500/20 text-orange-300 border border-orange-400/40 rounded-full text-xs font-medium">With Condition</span>}
               {formData.focusGroups.length === 0 && <span className="text-xs text-white/50">Select groups above</span>}
             </div>
             {isPwdResident && (
              <GlassInput label='Specify Disability *' value={formData.disabilityType} onChange={e => handleFormChange('disabilityType', e.target.value)} error={formErrors.disabilityType} required placeholder='Enter resident disability' />
            )}
            </div>
             <label className="block text-xs text-blue-200 font-medium mb-2">Emergency Contact</label>
            <div className="grid grid-cols-2 gap-3">
              <GlassInput label='Contact Person' value={formData.contactPerson} onChange={e => handleFormChange('contactPerson', e.target.value)} placeholder='Name' />
              <GlassInput label='Contact Person Number' type='tel' inputMode='tel' maxLength={11} onKeyDown={blockPhoneKeys} value={formData.contactPersonNumber} onChange={e => handleFormChange('contactPersonNumber', e.target.value)} placeholder='Phone' />
            </div>
            <GlassInput label='Contact Person Address' value={formData.contactPersonAddress} onChange={e => handleFormChange('contactPersonAddress', e.target.value)} placeholder='Address' />
            <div className='flex justify-end gap-3'><GlassButton variant='secondary' type='button' onClick={closeModal}>Cancel</GlassButton><GlassButton type='submit' loading={saving}>Update Profile</GlassButton></div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={confirmArchiveChange}
        title={archiveTarget?.archivedAt ? 'Restore Resident' : 'Archive Resident'}
        message={archiveTarget?.archivedAt
          ? `Return ${archiveTarget.name} to the active resident list?`
          : `Archive ${archiveTarget?.name}? Their profile and medical history will be preserved and can be restored from Archived Residents.`}
        confirmText={archiveTarget?.archivedAt ? 'Restore' : 'Archive'}
        loading={changingArchive}
      />

      {/* Resident Details Modal - stacked cards, not tabs */}
      <Modal
        isOpen={showDetailModal}
        onClose={closeDetailModal}
        title='Resident Details'
        size='xl'
        panelClassName='!max-h-[calc(100dvh-1.5rem)] sm:!max-h-none'
        bodyClassName='p-4 sm:p-6 !pb-5 !max-h-[calc(100dvh-5rem)] sm:!max-h-[70vh] overflow-y-auto'
      >
        {selectedResidentId && (
          <ResidentDetail
            residentId={selectedResidentId}
            embedded
            onClose={closeDetailModal}
            onArchived={removeFromActiveList}
          />
        )}
      </Modal>
    </div>
  )
}

export default Residents
