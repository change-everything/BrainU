// 体渲染：不生成模型，由显卡沿着每条视线读取影像，直接画出灰度的脑和切面
import {
    BackSide, BoxGeometry, Color, CustomBlending, Data3DTexture, GLSL3, LinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, RedFormat, ShaderMaterial, Vector3
} from 'three'
import { getVolume } from '@/api/segment'
import { DEPTH, SIZE } from '@/util/geometry'

const HEADER = 12 // 字节

let latest = { base: '', requests: {} }

// 只保留最近一个病例，病例页和全屏阅片可以共用
export function loadVolume(base, modal) {
    if (latest.base !== base) latest = { base, requests: {} }
    const { requests } = latest
    if (!requests[modal]) {
        requests[modal] = getVolume(base, modal).then(async file => parse(await file.arrayBuffer()))
        requests[modal].catch(() => { delete requests[modal] })
    }
    return requests[modal]
}

// 格式见 python_server/app/volume.py
function parse(buffer) {
    const [x, y, z, left, front, bottom] = new Int16Array(buffer, 0, HEADER / 2)
    const count = x * y * z
    if (buffer.byteLength !== HEADER + 5 * count) throw new Error('3D 影像不完整')
    return {
        size: [x, y, z],
        origin: [left, front, bottom],
        image: new Uint8Array(buffer, HEADER, count),
        fields: new Uint8Array(buffer, HEADER + count, 4 * count)
    }
}

function texture(data, size, format) {
    const result = new Data3DTexture(data, ...size)
    if (format) result.format = format
    result.minFilter = result.magFilter = LinearFilter
    result.needsUpdate = true
    return result
}

const VERTEX = `out vec3 place;
    void main() {
        place = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.);
    }`

const FRAGMENT = `precision highp sampler3D;
    in vec3 place;
    out vec4 color;
    uniform sampler3D image, fields; // fields 依次是坏死、肿瘤、水肿、脑
    uniform vec3 low, high, show, necrosis, tumor, edema;
    uniform float cut, brain;

    // 世界坐标的 x 向左、y 向上、z 向前，影像的 y 向后、z 向上
    vec3 inside(vec3 p) { vec3 q = (p - low) / (high - low); return vec3(q.x, 1. - q.z, q.y); }
    float scan(vec3 p) { return texture(image, inside(p)).r; }
    vec4 read(vec3 p) { return texture(fields, inside(p)); }

    // 换成一层套一层的范围：坏死，坏死和肿瘤，三个区域合起来，脑。相邻区域共用的边界只画一次
    vec4 layers(vec4 v) { v.xyz *= show; return vec4(v.x, v.x + v.y, v.x + v.y + v.z, v.a); }

    // 第 k 层表面的朝向。取两种距离，单个体素的起伏不会显得粗糙
    float level(vec3 p, int k) { return layers(read(p))[k]; }
    vec3 facing(vec3 p, int k) {
        vec3 slope = vec3(0.);
        for (int i = 1; i < 3; i++) {
            vec2 e = vec2(float(i), 0.);
            slope += vec3(level(p + e.xyy, k) - level(p - e.xyy, k), level(p + e.yxy, k) - level(p - e.yxy, k), level(p + e.yyx, k) - level(p - e.yyx, k));
        }
        return -slope / (length(slope) + 1e-5);
    }

    // 周围有多空旷，脑沟和脑室里比较暗
    float open(vec3 p, vec3 n) {
        vec3 a = normalize(cross(n, abs(n.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), b = cross(n, a);
        float blocked = 0.;
        for (int i = 1; i < 5; i++) {
            float r = float(i * i) * .8 + .6;
            blocked += read(p + n * r).a * 2. + read(p + (n + a) * r * .75).a + read(p + (n - a) * r * .75).a + read(p + (n + b) * r * .75).a + read(p + (n - b) * r * .75).a;
        }
        return smoothstep(.12, .82, 1. - blocked / 24.);
    }

    float light(vec3 n, vec3 d) {
        vec3 side = normalize(cross(d, vec3(0., 1., .001))), lamp = normalize(-d - side * .55 + cross(side, d) * .75);
        return .3 + .85 * max(dot(n, lamp), 0.);
    }

    vec3 tint(vec3 base, vec3 regions) {
        vec3 w = smoothstep(.38, .62, regions) * show * .75;
        return mix(mix(mix(base, edema, w.z), tumor, w.y), necrosis, w.x);
    }

    void main() {
        vec3 o = cameraPosition, d = normalize(place - o);
        vec3 a = (low - o) / d, b = (high - o) / d, near = min(a, b), far = max(a, b);
        float t = max(max(near.x, near.y), max(near.z, 0.)), end = min(far.x, min(far.y, far.z));

        // 切面以上不画。视线从上面穿过切面时，切面就是影像本身
        float plane = (cut - o.y) / d.y;
        bool above = o.y + d.y * t > cut;
        if (above) {
            if (d.y >= 0. || plane > end) discard;
            t = plane;
        } else if (d.y > 0.) end = min(end, plane);
        if (t >= end) discard;

        vec4 sum = vec4(0.);
        vec3 p = o + d * t;
        vec4 now = read(p);
        if (above) {
            sum = vec4(tint(vec3(scan(p)), now.xyz), 1.) * smoothstep(.35, .65, now.a);
        }
        now = layers(now);

        float skin = brain;
        vec3 left = show; // 每一层只画最靠前的表面
        for (int i = 0; i < 700 && t < end && sum.a < .99; i++) {
            float next = min(t + .7, end);
            vec4 then = layers(read(o + d * next));
            if (skin > 0. && now.a < .5 && then.a >= .5) {
                p = o + d * mix(t, next, (.5 - now.a) / (then.a - now.a));
                vec3 n = facing(p, 3);
                // 取表面以下一点的影像，表面这一层混进了外面的黑色
                vec3 gray = vec3(max(scan(p - n * 1.2), scan(p - n * 2.4)));
                float rim = mix(mix(.55, 1., pow(1. - abs(dot(n, d)), 1.5)), 1., skin * skin); // 变淡以后边缘比中间清楚，看得出轮廓
                vec4 c = vec4(tint(gray, read(p - n * 1.2).xyz) * light(n, d) * mix(.25, 1., open(p, n)), skin * rim);
                sum += (1. - sum.a) * vec4(c.rgb * c.a, c.a);
                if (brain < 1.) skin = 0.;
            }
            for (int k = 2; k >= 0 && brain < 1.; k--) {
                if (left[k] == 0. || now[k] >= .5 || then[k] < .5) continue;
                p = o + d * mix(t, next, (.5 - now[k]) / (then[k] - now[k]));
                vec3 n = facing(p, k);
                vec4 c = k == 2 ? vec4(edema, .4) : k == 1 ? vec4(tumor, .6) : vec4(necrosis, 1.);
                float own = smoothstep(.2, .5, read(p - n)[k]); // 表面以下紧接着就是更里面的区域时，不画这一层
                if (own < .5) continue;
                left[k] = 0.;
                c.a *= own;
                c.rgb *= light(n, d);
                sum += (1. - sum.a) * vec4(c.rgb * c.a, c.a);
            }
            now = then;
            t = next;
        }
        if (sum.a < .004) discard;
        color = sum;
    }`

const COLORS = { edema: '#2fbfa8', tumor: '#f2b134', necrosis: '#f0553c' }

export class BrainVolume extends Mesh {
    constructor({ size: [x, y, z], origin: [left, front, bottom], image, fields }) {
        // 每个体素的中心在整数坐标上，所以边缘在半个体素之外
        const low = new Vector3(left - SIZE / 2, bottom - DEPTH / 2, SIZE / 2 - front - y)
        const high = new Vector3(low.x + x, low.y + z, low.z + y)
        const color = name => ({ value: new Color().setStyle(COLORS[name], 'srgb-linear') }) // 着色器直接输出屏幕颜色，不再换算
        const uniforms = {
            image: { value: texture(image, [x, y, z], RedFormat) }, fields: { value: texture(fields, [x, y, z]) },
            low: { value: low }, high: { value: high }, show: { value: new Vector3(1, 1, 1) }, cut: { value: 0 }, brain: { value: 1 },
            necrosis: color('necrosis'), tumor: color('tumor'), edema: color('edema')
        }
        super(new BoxGeometry(x, z, y), new ShaderMaterial({
            glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms,
            side: BackSide, transparent: true, depthTest: false, depthWrite: false, // 画背面，镜头进到里面时也不会缺一块
            blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor
        }))
        this.position.addVectors(low, high).multiplyScalar(0.5)
        this.low = low
        this.high = high
    }

    set({ cut, brain, show }) {
        const { uniforms } = this.material
        uniforms.cut.value = cut
        uniforms.brain.value = brain
        uniforms.show.value.set(+show.necrosis, +show.tumor, +show.edema)
    }

    dispose() {
        const { uniforms: { image, fields } } = this.material
        ;[image.value, fields.value, this.geometry, this.material].forEach(item => item.dispose())
    }
}
