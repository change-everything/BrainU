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

## 不启动后端，用模拟数据预览界面

```bash
npm run mock
```

打开 http://localhost:28088 ，工号 `100001`，密码随意（`000000` 除外，用来预览登录失败）。病例、影像和分割过程都是模拟的，“罗建国”固定分割失败，用来预览出错时的界面。导入页可以选真实的 DICOM 文件夹，文件只在本机读取，模拟后端不保存。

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
| `src/scene` | 3D。`volume.js` 用影像的灰度直接画出脑，`engraving.bin` 是登录页用的脑模型 |
| `src/styles` | `app.css` 是颜色、圆角和阴影，深色在同一个文件里；`ui.css` 是控件，`pages.css` 是页面，`viewer.css` 是阅片页 |
| `mock` | 模拟数据，只在 `npm run mock` 时使用 |

设计稿在仓库的 `docs/ui-design-v2`，用浏览器打开里面的 `index.html`。
