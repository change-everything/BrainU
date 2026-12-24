// 把一层影像画成图片，用来在上传前预览
export function grayImage(values, width, height, peak) {
    const top = peak || values.reduce((a, b) => Math.max(a, b), 0) || 1
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    const image = context.createImageData(width, height)
    values.forEach((value, i) => {
        image.data.fill(Math.max(0, value) / top * 255, i * 4, i * 4 + 3)
        image.data[i * 4 + 3] = 255
    })
    context.putImageData(image, 0, 0)
    return canvas.toDataURL()
}
