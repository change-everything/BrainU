// 滚轮翻层。触控板一次滑动会产生很多小位移，累计到一定距离才换一层；鼠标滚一格只换一层。
// 向下滚是往脚侧（层数变小）
const STEP = 30

export function wheelSteps(move) {
    let travel = 0
    return event => {
        if (!event.deltaY) return
        travel += event.deltaMode ? event.deltaY * STEP : event.deltaY
        if (Math.abs(travel) < STEP) return
        const direction = Math.sign(travel)
        travel = 0
        move(-direction)
    }
}
