import api from './axios';

export const residentApi = {
  getAll: () => api.get('/residents'),
  getArchived: () => api.get('/residents/archived'),
  getMine: () => api.get('/residents/mine'),
  getById: (id) => api.get(`/residents/${id}`),
  getConditionCatalog: () => api.get('/residents/condition-catalog'),
  create: (data) => api.post('/residents', data),
  importRows: (rows, { validateOnly = false } = {}) => api.post(validateOnly ? '/residents/import/validate' : '/residents/import', { rows }),
  update: (id, data) => api.put(`/residents/${id}`, data),
  archive: (id) => api.patch(`/residents/${id}/archive`),
  restore: (id) => api.patch(`/residents/${id}/restore`),
  addMedicalHistory: (id, data) => api.post(`/residents/${id}/medical-history`, data),
};
