import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import MedicalConditionInput from './MedicalConditionInput'

it('suggests standard names without blocking unlisted conditions', () => {
  const onChange = vi.fn()
  render(<MedicalConditionInput conditionNames={['Asthma', 'Hypertension']} onChange={onChange} />)

  const input = screen.getByLabelText('Condition name')
  const suggestions = document.getElementById(input.getAttribute('list'))
  expect(Array.from(suggestions.options, option => option.value)).toEqual(['Asthma', 'Hypertension'])

  fireEvent.change(input, { target: { value: 'Unlisted condition' } })
  expect(onChange).toHaveBeenCalledOnce()
  expect(input).toHaveValue('Unlisted condition')
})
