import { useId } from 'react'
import GlassInput from './GlassInput'

export default function MedicalConditionInput({ conditionNames, ...props }) {
  const listId = useId()
  return (
    <>
      <GlassInput aria-label='Condition name' {...props} list={conditionNames.length ? listId : undefined} />
      {conditionNames.length > 0 && (
        <datalist id={listId}>
          {conditionNames.map(name => <option key={name} value={name} />)}
        </datalist>
      )}
    </>
  )
}
