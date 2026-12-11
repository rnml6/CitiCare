import express from 'express';
import {
  getAllResidents,
  getArchivedResidents,
  getMyResidents,
  getResidentById,
  createResident,
  importResidents,
  validateResidentImport,
  updateResident,
  archiveResident,
  restoreResident,
  addMedicalHistory
} from '../controllers/residentController.js';
import { recalculateAllRisks } from '../utils/recalculateRisk.js';
import { medicalConditionNames } from '../utils/medicalConditions.js';
import { authenticate, authorizeAdmin, scopeForWorker } from '../middleware/auth.js';

const router = express.Router();
router.post('/import/validate', authenticate, validateResidentImport);
router.post('/import', authenticate, importResidents);
router.get('/condition-catalog', authenticate, (_req, res) => {
  res.json({ success: true, data: medicalConditionNames });
});
router.use(authenticate, scopeForWorker);

router.get('/', getAllResidents);
router.get('/mine', getMyResidents);
router.get('/archived', authorizeAdmin, getArchivedResidents);
router.get('/:id', getResidentById);
router.post('/', createResident);
router.put('/:id', updateResident);
router.patch('/:id/archive', authorizeAdmin, archiveResident);
router.patch('/:id/restore', authorizeAdmin, restoreResident);
router.post('/:id/medical-history', addMedicalHistory);

// One-time migration: recalculate and persist risk scores for all residents
router.post('/recalculate-all-risks', authorizeAdmin, async (req, res) => {
  try {
    const count = await recalculateAllRisks();
    res.json({ success: true, message: `Recalculated risk scores for ${count} residents` });
  } catch (error) {
    console.error('Error recalculating all risks:', error);
    res.status(500).json({ success: false, message: 'Failed to recalculate risks' });
  }
});

export default router;
