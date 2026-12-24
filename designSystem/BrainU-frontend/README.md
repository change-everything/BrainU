# BrainU 前端

Vue 3、Vite、Reka UI 和 Tailwind CSS。需要 Node 22（20.19 以上也可以），装了 nvm 时先运行 `nvm use`。

```bash
npm install
```

## 开发

```bash
npm run serve
```

打开 http://localhost:28088 。`/api` 默认转发到本机后端 `http://127.0.0.1:8000`，用环境变量 `BRAINU_API` 可以换成其他地址。

## 不启动后端，预览界面

```bash
npm run mock
```

打开 http://localhost:28088 ，工号 `100001`，密码随意（`000000` 除外，用来预览登录失败）。影像和分割结果来自一位真实患者，[出处在这里](mock/data/README.md)。这里不会真的分割，每个病例看到的都是这一例；“文件损坏的病例”固定分割失败，用来预览出错时的界面。导入页可以选真实的 DICOM 文件夹，文件只在本机读取，模拟后端不保存。

预览演示模式的水印和默认账号：

```bash
BRAINU_DEMO=true npm run mock
```

连接真正的后端时，是否演示由后端的 `BRAINU_DEMO` 决定，见[部署文档](../../docs/deploy.md#演示模式)。

## 静态演示

```bash
npm run build:demo
```

产物在 `dist-demo`，不需要后端，可以放到任何静态网站上，见[部署到 Cloudflare](../../docs/deploy.md#部署到-cloudflare)。

## 检查和构建

```bash
npm run lint
```

```bash
npm run build
```

产物在 `dist`，用 `npm run preview` 可以在本地查看。

## 目录

| 位置 | 内容 |
| --- | --- |
| `src/views` | 页面。`cases` 是病例页，`viewer` 是阅片页 |
| `src/components/ui` | 按钮、输入框、下拉、弹窗等基础控件，键盘操作和读屏由 Reka UI 处理 |
| `src/util/dicom.js` | 在浏览器里读 DICOM 文件头，按序列分组，画出中间一层。哪个序列是哪种模态由后端判断 |
| `src/util/scan.js` | 读取整个影像，切出三个方向的每一层，按灰度分布算出合适的窗宽和窗位 |
| `src/util/paint.js`、`contour.js` | 描出肿瘤的轮廓，和影像画在一起 |
| `src/util/regions.js` | 三个肿瘤区域的名称和颜色 |
| `src/scene` | 3D。`volume.js` 用影像的灰度直接画出脑，`engraving.bin` 是登录页的大脑，表面从一位真实患者的 T1 影像提取，出处见仓库的 `NOTICE` |
| `src/styles` | `app.css` 是颜色、圆角和阴影，深色在同一个文件里；`ui.css` 是控件，`pages.css` 是页面，`viewer.css` 是阅片页 |
| `mock` | 预览用的后端和一例真实影像，`npm run mock` 时使用。影像也用在静态演示里 |
| `src/demo` | 静态演示在浏览器里应答接口的部分，只包含在 `npm run build:demo` 里 |

设计稿在仓库的 `docs/ui-design-v2`，用浏览器打开里面的 `index.html`。
