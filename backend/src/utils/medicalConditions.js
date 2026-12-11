// Keep this catalog small and explicit. See backend/medical-condition-catalog.md
// for terminology references and the clinical review process.
const catalog = {
  Anemia: ['Anaemia'],
  Arthritis: [],
  Asthma: [],
  Cataract: ['Cataracts'],
  'Chronic Kidney Disease': ['CKD'],
  'Chronic Obstructive Pulmonary Disease': ['COPD'],
  Hypertension: ['High Blood Pressure', 'HTN'],
  Migraine: ['Migraines'],
  'Type 1 Diabetes': ['Type 1 Diabetes Mellitus'],
  'Type 2 Diabetes': ['Type 2 Diabetes Mellitus'],
};

const nameKey = name => name.trim().toLowerCase().replace(/[\s\u2010-\u2013-]+/g, ' ');
const standardNames = new Map(Object.entries(catalog).flatMap(([name, aliases]) =>
  [name, ...aliases].map(label => [nameKey(label), name])
));

export const medicalConditionNames = Object.freeze(Object.keys(catalog));

const standardizeName = name => standardNames.get(nameKey(name)) ?? name.trim();

// Profile data can hold either plain names or JSON-encoded { name, severity }
// entries. Encounter snapshots may contain the objects directly.
const parseConditionObject = value => {
  if (typeof value !== 'string' || !value.trimStart().startsWith('{')) return null;
  try {
    const parsed = JSON.parse(value);
    return typeof parsed?.name === 'string' ? parsed : null;
  } catch {
    return null;
  }
};

export const getMedicalConditionName = value => {
  const name = typeof value === 'string' ? (parseConditionObject(value)?.name ?? value) : value?.name;
  return typeof name === 'string' ? standardizeName(name) : '';
};

export const standardizeMedicalCondition = value => {
  if (typeof value === 'string') {
    const parsed = parseConditionObject(value);
    if (!parsed) return standardizeName(value);
    const name = standardizeName(parsed.name);
    return name === parsed.name ? value : JSON.stringify({ ...parsed, name });
  }
  return typeof value?.name === 'string' ? { ...value, name: standardizeName(value.name) } : value;
};

export const standardizeMedicalConditions = values =>
  Array.isArray(values) ? values.map(standardizeMedicalCondition) : [];

export const serializeMedicalCondition = value => {
  const standardized = standardizeMedicalCondition(value);
  return typeof standardized === 'string' ? standardized : JSON.stringify(standardized);
};
