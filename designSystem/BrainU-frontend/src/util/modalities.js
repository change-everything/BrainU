// 识别规则与 python_server/data_loader 一致：区分大小写，标注文件名要包含“OT.”
export const MODALITIES = [
    { key: 'flair', name: 'Flair', hint: '文件名包含 Flair', example: 'Case001_Flair.mha', test: name => name.includes('Flair') },
    { key: 't1', name: 'T1', hint: '文件名包含 T1', example: 'Case001_T1.mha', test: name => name.includes('T1') && !name.includes('T1c') },
    { key: 't1c', name: 'T1c', hint: '文件名包含 T1c', example: 'Case001_T1c.mha', test: name => name.includes('T1c') },
    { key: 't2', name: 'T2', hint: '文件名包含 T2', example: 'Case001_T2.mha', test: name => name.includes('T2') },
    { key: 'ot', name: '标注 OT', hint: '可选，文件名包含“OT.”', example: 'Case001_OT.mha，可选', optional: true, test: name => name.includes('OT.') }
]
