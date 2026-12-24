// 肿瘤的三个区域。颜色按临床重要性分配：强化肿瘤最醒目，水肿范围最大、用最安静的颜色
// 界面上的色值在 app.css 里（--r-*），深浅两套；影像始终是黑底，用下面这一套
export const REGIONS = [
    { key: 'tumor', name: '强化肿瘤', label: 4, rgb: [1, 0.302, 0.259], strength: 0.8, lift: 0.15 },
    { key: 'necrosis', name: '坏死', label: 1, rgb: [0.604, 0.455, 1], strength: 0.66, lift: 0.4 },
    { key: 'edema', name: '水肿', label: 2, rgb: [0.122, 0.69, 0.761], strength: 0.18, lift: 0.5 }
]
export const allRegions = () => ({ tumor: true, necrosis: true, edema: true })
export const noRegions = () => ({ tumor: false, necrosis: false, edema: false })
export const css = ([r, g, b]) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`
export const formatVolume = value => (value > 0 && value < 0.05 ? '<0.1' : value.toFixed(1))
