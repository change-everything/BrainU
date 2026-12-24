// 识别规则与 python_server/data_loader 一致：区分大小写，标注文件名要包含“OT.”。key 与后端的名称一致
export const MODALITIES = [
    { key: 'T1', name: 'T1', test: name => name.includes('T1') && !name.includes('T1c') },
    { key: 'T1c', name: 'T1c', test: name => name.includes('T1c') },
    { key: 'T2', name: 'T2', test: name => name.includes('T2') },
    { key: 'Flair', name: 'FLAIR', test: name => name.includes('Flair') }
]
export const isLabel = name => name.includes('OT.')
export const nameOf = key => MODALITIES.find(one => one.key === key).name
