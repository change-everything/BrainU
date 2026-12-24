export const SEQUENCES = [{ value: 'T1', label: 'T1' }, { value: 'T1c', label: 'T1c' }, { value: 'T2', label: 'T2' }, { value: 'Flair', label: 'FLAIR' }]
export const nameOf = value => SEQUENCES.find(one => one.value === value).label
