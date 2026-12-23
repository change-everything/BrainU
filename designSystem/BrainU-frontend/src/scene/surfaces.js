// 读取后端生成的 3D 模型，并算出脑沟的明暗
import { BufferAttribute } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { getSurfaces } from '@/api/segment'

let latest = { base: '', request: null }

// 只保留最近一个病例，病例页和全屏阅片可以共用
export function loadSurfaces(base) {
    if (latest.base !== base) {
        const request = getSurfaces(base).then(async file => ({ file, geometries: await parse(await file.arrayBuffer()) }))
        const mine = latest = { base, request }
        request.catch(() => { if (latest === mine) latest = { base: '', request: null } })
    }
    return latest.request
}

async function parse(buffer) {
    const { scene } = await new GLTFLoader().parseAsync(buffer, '')
    const geometries = {}
    scene.traverse(object => {
        if (!object.isMesh) return
        // 顶点单位是毫米。节点上的缩放把它换成 glTF 规定的米，这里不需要
        object.geometry.computeVertexNormals()
        object.geometry.setAttribute('occ', new BufferAttribute(hollows(object.geometry), 1, true))
        object.geometry.computeBoundingBox()
        geometries[object.name] = object.geometry
        object.material.dispose()
    })
    return geometries
}

const ROUNDS = 26
const DEPTH = 1.5 // 毫米，凹到这么深时最暗

// 每个顶点凹进去多少（0 到 255）。把表面反复抹平，抹平后被抬高的地方就是脑沟
function hollows(geometry) {
    const position = geometry.attributes.position.array
    const normal = geometry.attributes.normal.array
    const index = geometry.index.array
    const count = position.length / 3
    const share = new Float32Array(count)
    for (let i = 0; i < index.length; i++) share[index[i]] += 2
    let now = Float32Array.from(position)
    let next = new Float32Array(position.length)
    for (let round = 0; round < ROUNDS; round++) {
        next.fill(0)
        for (let i = 0; i < index.length; i += 3) {
            const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3]
            for (let k = 0; k < 3; k++) {
                const [x, y, z] = [now[a + k], now[b + k], now[c + k]]
                next[a + k] += y + z
                next[b + k] += x + z
                next[c + k] += x + y
            }
        }
        for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) next[i * 3 + k] = share[i] ? next[i * 3 + k] / share[i] : now[i * 3 + k]
        ;[now, next] = [next, now]
    }
    const result = new Uint8Array(count)
    for (let i = 0; i < count; i++) {
        let lift = 0
        for (let k = 0; k < 3; k++) lift += (now[i * 3 + k] - position[i * 3 + k]) * normal[i * 3 + k]
        result[i] = Math.max(0, Math.min(1, lift / DEPTH)) * 255
    }
    return result
}
