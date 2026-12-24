# 搭建与部署

以下流程根据当前仓库代码整理。后端是 `python_server`，前端是 `designSystem/BrainU-frontend`。

```text
浏览器 → Nginx → FastAPI :8000/api
                    ├─ MySQL   医生、病例、通知
                    ├─ 影像目录   每个病例一个文件夹：MRI、分割结果、切片
                    └─ 推理子进程   由后端自动启动，一次分割一个病例
```

## 部署前必须确认的事项

### 1. 后端只能运行一个进程

正在进行的分割任务保存在内存里，不要给 uvicorn 加 `--workers`。后端重启会中断正在进行的分割，病例仍是待分割，重新开始即可。

### 2. 推理设备

默认依次尝试 NVIDIA GPU、Apple 芯片的 GPU 和 CPU，用 `BRAINU_DEVICE=cuda`、`mps` 或 `cpu` 可以固定。在一台 16 GB 内存的 Apple 芯片 Mac 上，用一个 BRATS2015 病例实测：GPU 约 5 秒一例，CPU 约 1 分 40 秒，结果几乎相同；用 CPU 时内存最多占用约 9 GB。

模型内置在代码里，不需要另外下载或配置：`python_server/models/monai-brats/model.pt`，来自 [MONAI 的 brats_mri_segmentation](https://huggingface.co/MONAI/brats_mri_segmentation)，用 BraTS 2018 训练。验证集 Dice 是整个肿瘤 0.90、肿瘤核心 0.86、强化肿瘤 0.79。官方注明不能用于诊断，来源和许可见同一文件夹的 `README.md`。

### 3. 输入数据不是任意 MRI 文件

程序按文件名识别模态，区分大小写。病例文件夹需要包含以下四个文件，尺寸为 240 × 240 × 155：

```text
Case001_Flair.mha
Case001_T1.mha
Case001_T1c.mha
Case001_T2.mha
```

`Case001_OT.mha` 是医生标注，可以没有。有标注时，后端日志会记录整个肿瘤区域的 Dice，不影响分割结果。

页面、导出的图片和 3D 模型里，颜色固定对应分割标签：

| 标签 | 含义 | 颜色 |
| --- | --- | --- |
| 1 | 坏死和非强化肿瘤 | 紫 |
| 2 | 水肿 | 青 |
| 4 | 强化肿瘤 | 红 |

以前用 U-Net 或多模态 U-Net 分割的病例还有标签 3（非强化肿瘤），也显示为红色，这些病例的标签 1 只有坏死。

影像还要按 BraTS 的方法处理过：四种已经对齐，每个体素 1 毫米，去掉了颅骨。程序只检查文件名和尺寸，没有处理过的影像即使改成了这个尺寸，结果也不可信。医院导出的 DICOM 见[导入医院导出的 DICOM](#导入医院导出的-dicom)。

### 4. 切片、体积、3D 影像和 3D 模型

这些都由后端从影像生成，不需要另外操作，都不使用医生标注：

- 切片不是一张张图片。后端把整个 Flair 影像和分割结果压缩成一个 `scan.gz`，约 1.3 MB，浏览器读取一次，再自己切出三个方向的每一层。分割时一起生成，另有一个 `thumbnail.gz`，只有肿瘤最大的一层，现在的页面没有用到。
- 体积和面积按 `result.mha` 里每个区域的体素数乘以体素大小计算，第一次打开病例时算一次，保存为切片文件夹里的 `stats.json`。水肿、肿瘤、坏死互不重叠，加起来是总体积。
- 3D 影像直接用 mha 里的灰度画出立体的脑，切面就是当前层的影像。固定用 T1c，它通常三个方向都清楚，脑沟最分明。
- 三个方向的切片可以换成 T1、T1c、T2 或 FLAIR。每种影像在第一次查看时生成，需要几秒，保存为切片文件夹里的一个 `volume-*.gz`，约 3 MB。
- 3D 模型是 GLB 文件，脑的表面来自 Flair 影像，肿瘤各区域的表面来自 `result.mha`。第一次下载时生成，保存为 `surfaces.glb`。更早生成的文件还是旧的颜色，删掉它，下次下载会重新生成。
- 以前分割的病例不用处理，第一次查看时从 Flair 影像和 `result.mha` 生成。重新分割后全部重新生成。
- BRATS 数据已经去掉颅骨，看到的是脑。没有去掉颅骨的影像，看到的是头部的外形。
- 3D 用来看肿瘤的位置和形状。表面经过平滑，大小以页面上的体积为准。

## 本地开发环境搭建

### 1. 环境要求

推荐版本：

| 软件 | 推荐版本 | 说明 |
| --- | --- | --- |
| Git | 2.40+ | 拉取代码 |
| Node.js | 22 LTS | 最低 20.19。前端目录里有 `.nvmrc`，可以用 `nvm use` |
| npm | 10+ | 前端依赖安装 |
| Python | 3.12 | 最低 3.10 |
| MySQL | 5.7 或 8.0 | 数据库名默认 `brainu_db` |
| NVIDIA Driver/CUDA | 与 PyTorch 匹配 | GPU 推理时需要 |

检查版本：

```bash
node -v
npm -v
python --version
mysql --version
```

### 2. 获取代码

```bash
git clone https://github.com/change-everything/BrainU.git
cd BrainU
```

### 3. 初始化 MySQL

建库建表：

```sql
CREATE DATABASE IF NOT EXISTS brainu_db
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE brainu_db;

CREATE TABLE IF NOT EXISTS doctor_info (
  id INT NOT NULL AUTO_INCREMENT,
  doctor_name VARCHAR(100) NOT NULL,
  doctor_id INT NOT NULL,
  doctor_phone VARCHAR(32) DEFAULT NULL,
  doctor_email VARCHAR(128) DEFAULT NULL,
  doctor_office VARCHAR(100) DEFAULT NULL,
  password VARCHAR(255) NOT NULL,
  status TINYINT NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uk_doctor_id (doctor_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS patient_info (
  id BIGINT NOT NULL AUTO_INCREMENT,
  patient_name VARCHAR(100) NOT NULL,
  patient_age INT DEFAULT NULL,
  patient_gender TINYINT DEFAULT NULL COMMENT '0=女, 1=男',
  patient_phone VARCHAR(32) DEFAULT NULL,
  patient_idcard VARCHAR(32) DEFAULT NULL,
  handle_by VARCHAR(64) DEFAULT NULL,
  create_time DATETIME DEFAULT NULL,
  update_time DATETIME DEFAULT NULL,
  img_path VARCHAR(512) DEFAULT NULL,
  is_handle TINYINT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_patient_handle (is_handle, handle_by),
  KEY idx_patient_name (patient_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS brain_file (
  id BIGINT NOT NULL AUTO_INCREMENT,
  file_id VARCHAR(64) NOT NULL,
  original_file_name VARCHAR(255) DEFAULT NULL,
  upload_path VARCHAR(512) NOT NULL,
  create_time DATETIME DEFAULT NULL,
  update_time DATETIME DEFAULT NULL,
  patient_id BIGINT NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_brain_file_patient (patient_id),
  KEY idx_brain_file_file_id (file_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notify_info (
  id INT NOT NULL AUTO_INCREMENT,
  context VARCHAR(500) NOT NULL,
  create_time DATETIME DEFAULT NULL,
  is_handle TINYINT NOT NULL DEFAULT 0,
  patient_id BIGINT NOT NULL,
  PRIMARY KEY (id),
  KEY idx_notify_handle (is_handle, create_time),
  KEY idx_notify_patient (patient_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

创建一个用于首次登录的医生账号。密码可以先写明文，首次登录成功后会自动改成 bcrypt 哈希。

```sql
INSERT INTO doctor_info
  (doctor_name, doctor_id, doctor_phone, doctor_email, doctor_office, password, status)
VALUES
  ('系统管理员', 10001, NULL, 'admin@example.com', '影像科', 'change-me-now', 1);
```

要立即处理所有明文密码，在 `python_server` 目录运行 `python -m app.hash_passwords`。

创建最小权限数据库用户：

```sql
CREATE USER IF NOT EXISTS 'brainu'@'%' IDENTIFIED BY 'replace-with-your-password';
GRANT SELECT, INSERT, UPDATE, DELETE ON brainu_db.* TO 'brainu'@'%';
FLUSH PRIVILEGES;
```

### 4. 安装并启动后端

```bash
cd python_server
python -m venv .venv

# Linux/macOS
source .venv/bin/activate

# Windows PowerShell
# .\.venv\Scripts\Activate.ps1

pip install -r requirements.txt
```

有 NVIDIA 显卡时，先按 CUDA 版本从 PyTorch 官方渠道安装 `torch`，再安装其余依赖。

复制配置文件并填写数据库账号。`.env` 不会提交到 Git：

```bash
cp .env.example .env
```

启动：

```bash
uvicorn app.main:app --port 8000
```

缺少配置时，启动会直接列出没有设置的项目。启动后可以检查：

```bash
curl http://127.0.0.1:8000/api/health
```

```bash
curl -X POST 'http://127.0.0.1:8000/api/auth/login' \
  -H 'Content-Type: application/json' \
  -d '{"username":"10001","password":"change-me-now"}'
```

登录接口应返回 token。全部接口的说明在 `http://127.0.0.1:8000/docs`。

运行测试，不需要启动 MySQL：

```bash
pip install -r requirements-dev.txt
```

```bash
pytest
```

### 5. 启动前端

```bash
cd designSystem/BrainU-frontend
npm install
npm run serve
```

开发代理默认指向本机后端 `http://127.0.0.1:8000/api`。后端在其他机器上时，用环境变量 `BRAINU_API` 指定，例如 `BRAINU_API=https://brainu.example.com/api npm run serve`。

访问：

```text
http://127.0.0.1:28088
```

使用初始化的医生工号和密码登录。

### 6. 本地功能验收

1. 登录后能进入病例页。
2. 医生管理页面能读取初始化医生。
3. 上传符合命名要求的 MRI 病例目录。
4. “待分割”列表最前面出现新病例。
5. 点“开始分割”，页面显示正在分割和进度；刷新页面后仍在显示。
6. 影像目录里这个病例的文件夹出现 `result.mha` 和 `slices`。
7. 病例移到“已分割”，页面显示分割后的影像。
8. 点病例打开阅片页并翻层，开发者工具里没有新的切片请求。
9. 右侧出现 3D 影像，肿瘤所在的一侧（左或右）与轴位图像一致。
10. 反复进出阅片页，浏览器内存和 GPU 上下文不持续增长。

## 演示模式

给别人试用，或者自己先看看效果时用。不需要 MySQL，装好后端依赖就能启动。在 `python_server/.env` 里设置，或者直接加在命令前面：

```bash
BRAINU_DEMO=true uvicorn app.main:app --port 8000
```

前端不用改，照常启动或构建。开启后：

- 每个页面都有“BrainU 演示”水印。导出的图片和文件没有。
- 登录页已经填好默认账号（工号 `100001`，密码 `brainu-demo`），点“登录”就能进去。
- 访客只能查看、导出和分割。导入、修改和删除在页面上不显示，后端也会拒绝。
- 内置三位编造的医生和一例真实的公开影像：一个已经分割好，一个待分割，可以现场分割。待分割的那个分割完后会自动补一个新的，它的结果只保留最近 3 个。影像的[出处在这里](../python_server/demo/README.md)。
- 数据放在影像目录下的 `demo-*` 临时文件夹里，不连 MySQL，不会碰到正式的病例。停止后端时全部删除，下次启动恢复原样。后端被强行结束时，这个文件夹会留下来，可以手动删除。
- 登录凭证使用随机密钥，不能用在正式环境里。

放到服务器上，用[一键部署脚本](#一键部署)，默认就是演示模式。没有服务器时，可以[部署到 Cloudflare](#部署到-cloudflare)。

放到公网前请注意：

- 所有访客共用一个账号，同一时间只能分割一个病例，其他人要等它完成。没有 GPU 的服务器上一次要一两分钟。
- 分割的次数没有限制。需要时在 Nginx 里限制请求频率。
- 正式环境不要开启。

## 部署到 Cloudflare

后端要运行 PyTorch，Cloudflare Workers 和 Pages 都跑不了。这里部署的是静态演示：页面自带一例公开影像，由浏览器自己应答接口，不需要服务器和数据库。

和上面的演示模式比，水印、账号、病例和限制都一样，不同的是：

- 不运行模型，“开始分割”播放的是内置模型预先算好的结果。帮助里有说明。
- 每位访客的数据各自独立，关掉标签页就还原。
- 不能导出 3D 模型，图片和分割文件可以。

### 从本机发布

在 `designSystem/BrainU-frontend` 里，第一次先登录 Cloudflare：

```bash
npx wrangler@4 login
```

```bash
npm run deploy:demo
```

网址是 `wrangler.jsonc` 里 `routes` 写的域名，发布时会自动添加 DNS 记录和证书。部署到自己的账号时，换成自己的域名，或者删掉 `routes`，改用 `https://brainu-demo.你的子域.workers.dev`。先在本机看效果：

```bash
npm run build:demo && npx wrangler@4 dev
```

### 推送代码后自动发布

在 Cloudflare 控制台的 Workers & Pages 里新建项目，连接 GitHub 仓库，然后填写：

| 设置 | 内容 |
| --- | --- |
| Root directory | `designSystem/BrainU-frontend` |
| Build command | `npm run build:demo` |
| Deploy command | `npx wrangler deploy` |

项目名要和 `wrangler.jsonc` 里的 `name` 一样。

### 域名

域名写在 `wrangler.jsonc` 的 `routes` 里，要先托管在同一个 Cloudflare 账号。`workers.dev` 在国内经常打不开，给国内的人看时建议用自己的域名，但速度仍然不稳定。

## 导入医院导出的 DICOM

可选功能，要另外安装。需要 Python 3.11 以上和 GPU（NVIDIA 或 Apple 芯片）；只有 CPU 时会直接提示不能处理，因为在 16 GB 内存的电脑上实测内存不够。

### 1. 安装

在 `python_server` 里安装组件，下载去颅骨模型。模型 115 MB，来自 [HD-BET](https://github.com/MIC-DKFZ/HD-BET)，以 CC BY 4.0 发布，不随代码提供：

```bash
pip install -r requirements-dicom.txt
```

```bash
python -m app.hdbet
```

模型默认保存在 `python_server/models/hd-bet`。每次发布都换新目录时，用 `BRAINU_HDBET_DIR` 指定一个固定的文件夹，不用重复下载。装好后重启后端。

### 2. 在页面导入

1. 点“导入影像”，选医院导出的整个文件夹。文件名不限，光盘里的阅片程序和说明文件会自动跳过。
2. 核对 T1、T1c、T2、FLAIR 各用了哪个序列。有多个序列像同一种模态时，先选层最薄的，可以在预览图下面改。
3. 核对从影像里读出的姓名、年龄和性别，点“导入”。
4. 在“待分割”里开始分割。第一次会先处理 DICOM，页面会显示做到第几步，在 M1 Pro 上约多花 1 分多钟；重新分割时不再处理。

文件夹在浏览器里读取，只上传选中的四个序列，一次最多 1 GB。四个序列必须是同一位患者的。

### 3. 用命令行导入

在后端所在的机器上也可以用命令行。先看文件夹里有哪些序列，不会导入：

```bash
python -m app.import_dicom /path/to/dicom --list
```

确认后导入，姓名、年龄和性别从 DICOM 读取，也可以用 `--name`、`--age`、`--gender` 填写：

```bash
python -m app.import_dicom /path/to/dicom
```

会列出每种模态选中的序列和其他相似的序号。选得不对时自己指定，例如 `--t1c 7`。

### 4. 处理了什么

1. 用 dcm2niix 把每个序列合成三维影像。
2. T1、T2、Flair 对齐到 T1c，T1c 对齐到 SRI24 标准脑。只旋转和平移，不缩放，所以肿瘤体积不变。
3. 重采样成 240 × 240 × 155、1 毫米，去掉颅骨，存成四个 mha。
4. 检查脑的体积、扫描范围和四种影像的对齐程度，明显不对时停下并说明原因，可以改正后重试。

病例文件夹里的 `native/check.png` 是检查图，青色是找出的脑的边缘，四种影像都贴合才算对齐。自动检查只能发现明显的错误，建议每个病例都看一眼。

### 5. 限制和隐私

- 模型用术前胶质瘤训练，术后、转移瘤和脑膜瘤的结果不可信。
- 只用一例公开的真实 DICOM 验证过（西门子 3T），还用它模拟过 6 毫米厚层。其他厂家的数据请先核对检查图。
- 层越厚，体积误差越大。模拟成 6 毫米厚层后，强化肿瘤的体积比原来大了约五分之一。
- 分割结果在标准脑的位置上，不能直接叠加到医院的原片上。
- 处理成功后，服务器上的 DICOM 会删除。`native` 里的影像没有去颅骨，能看出面部，要按患者资料保管。

## 生产环境部署

以下示例以 Ubuntu、Nginx、systemd、单机部署为基础。真实临床或互联网环境还需要完善审计、备份、密钥管理、网络隔离和合规措施。

### 一键部署

适合一台新的 Ubuntu 22.04、24.04 或 Debian 12 服务器。脚本 [deploy/install.sh](../deploy/install.sh) 会安装 Nginx、Node.js 和 Python 依赖，构建页面，用 systemd 启动后端：

```bash
sudo git clone https://github.com/change-everything/BrainU.git /opt/brainu/current
```

```bash
sudo bash /opt/brainu/current/deploy/install.sh brainu.example.com --https
```

- 没有域名时填服务器的 IP，去掉 `--https`。
- `--https` 用 Let's Encrypt 申请证书，之后自动续期。域名要先解析到这台服务器。
- 服务器在国内时加上 `--china`，从镜像下载依赖。
- 没有 NVIDIA 显卡时安装 CPU 版 PyTorch，建议 16 GB 内存。
- 第一次运行会创建 `/etc/brainu/backend.env`，内容是[演示模式](#演示模式)。部署正式环境时，先按下面第 2 步写好这个文件，并[初始化 MySQL](#3-初始化-mysql)，再运行脚本。以后不会覆盖它。
- 每次运行都会重新生成 `brainu-backend.service` 和 `/etc/nginx/conf.d/brainu.conf`，直接改这两个文件会丢失。
- 不包括导入 DICOM 用的组件，需要时另外[安装](#导入医院导出的-dicom)到 `/opt/brainu/venv`。

更新代码后再运行一次脚本就是升级，会重启后端，中断正在进行的分割：

```bash
sudo git -C /opt/brainu/current pull
```

下面是手动部署的步骤，内容和脚本基本一致。

### 1. 推荐目录

```text
/opt/brainu/
├── current/                 # 当前代码或发布包
├── releases/                # 历史发布版本
├── venv/                    # Python 虚拟环境
└── frontend/                # Vue dist

/var/lib/brainu/
├── uploads/                 # MRI、分割结果和页面显示用的文件
└── logs/

/etc/brainu/
└── backend.env
```

### 2. 生产配置环境变量

变量含义见 `python_server/.env.example`：

```bash
# /etc/brainu/backend.env
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_DATABASE=brainu_db
MYSQL_USER=brainu
MYSQL_PASSWORD=replace-me
BRAINU_JWT_SECRET=replace-with-output-of-openssl-rand-hex-32
BRAINU_UPLOAD_DIR=/var/lib/brainu/uploads
```

限制权限：

```bash
sudo chown root:brainu /etc/brainu/backend.env
sudo chmod 640 /etc/brainu/backend.env
```

不要把 `.env` 或数据库密码提交到 Git。

### 3. 安装后端

```bash
python3.12 -m venv /opt/brainu/venv
/opt/brainu/venv/bin/pip install -r /opt/brainu/current/python_server/requirements.txt
```

### 4. 构建前端

```bash
cd designSystem/BrainU-frontend
nvm use
npm ci
npm run lint
npm run build
```

构建产物：

```text
designSystem/BrainU-frontend/dist/
```

复制到发布目录：

```bash
sudo rsync -a --delete dist/ /opt/brainu/frontend/
```

前端生产请求使用相对路径 `/api`，通常不需要写死后端域名。

### 5. systemd 服务

先确认 `brainu` 用户能读取代码目录、读写影像目录。

```ini
# /etc/systemd/system/brainu-backend.service
[Unit]
Description=BrainU Backend
After=network-online.target mysql.service
Wants=network-online.target

[Service]
Type=simple
User=brainu
Group=brainu
WorkingDirectory=/opt/brainu/current/python_server
EnvironmentFile=/etc/brainu/backend.env
Environment=PYTHONUNBUFFERED=1
# 只能运行一个进程，不要加 --workers
ExecStart=/opt/brainu/venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
Restart=on-failure
RestartSec=5
TimeoutStopSec=30
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

加载并启动：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now brainu-backend
sudo systemctl status brainu-backend
```

查看日志：

```bash
journalctl -u brainu-backend -f
```

### 6. Nginx 配置

```nginx
server {
    listen 80;
    server_name brainu.example.com;

    # 上线后应改为 HTTPS，并将 HTTP 重定向到 HTTPS。
    root /opt/brainu/frontend;
    index index.html;

    client_max_body_size 1g;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # MRI 文件较大，上传时间较长。
        proxy_request_buffering off;
        proxy_buffering off;
        proxy_connect_timeout 30s;
        proxy_send_timeout 300s;
        proxy_read_timeout 300s;
    }

    location ~* \.(js|css|png|jpg|jpeg|gif|svg|ico|bin|woff2?)$ {
        expires 7d;
        add_header Cache-Control "public, max-age=604800, immutable";
        try_files $uri =404;
    }
}
```

检查并重载：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

### 7. 防火墙与网络

建议只公开：

| 端口 | 用途 | 是否公开 |
| --- | --- | --- |
| 80/443 | Nginx | 是 |
| 8000 | 后端 | 否，仅本机或内网 |
| 3306 | MySQL | 否 |

### 8. 上线验收

```bash
curl -I https://brainu.example.com/

curl -X POST 'https://brainu.example.com/api/auth/login' \
  -H 'Content-Type: application/json' \
  -d '{"username":"10001","password":"your-password"}'

mysql -h 127.0.0.1 -u brainu -p -e 'SELECT COUNT(*) FROM brainu_db.doctor_info;'
```

还应在浏览器开发者工具中确认：

- 首页只加载当前路由所需 chunk。
- 名字以 `three` 开头的 chunk 只在登录页和阅片页加载。
- 打开一个病例只请求一次 `scan`，约 1.3 MB，翻层时没有新的请求。
- 所有请求均使用 HTTPS。
- 在没有登录的浏览器里（例如无痕窗口）直接打开 `scan` 的地址，只会提示需要登录。

### 9. 数据备份

至少备份以下内容：

- MySQL `brainu_db`。
- 影像目录 `/var/lib/brainu/uploads`，每个病例的 MRI、`native` 文件夹和 `result.mha` 必须备份。空间不够时可以不备份里面的 `slices` 文件夹，恢复后第一次查看时会重新生成。
- 非 Git 管理的生产配置与密钥引用。

示例：

```bash
mysqldump --single-transaction -u brainu -p brainu_db | gzip > brainu_db_$(date +%F).sql.gz
rsync -a /var/lib/brainu/uploads/ /backup/brainu-uploads/
```

## 从 Java 版升级

1. 先备份数据库。数据库沿用原来的表，不需要迁移数据。模型已经内置，`model_info` 表不再使用，可以保留。
2. 按上文新建 `backend.env`，变量名与 Java 版不同。`BRAINU_UPLOAD_DIR` 沿用原来的上传目录，否则旧病例无法显示、重新分割和下载结果。下文把它叫作影像目录。
3. 旧病例的切片不用从 MinIO 搬过来，第一次查看时会从影像目录里的 Flair 影像和 `result.mha` 生成，不会重新推理。这两个文件已经不在的病例不能显示，切片只剩 MinIO 里的那一份，请先留着 MinIO。
4. 前端和后端要一起更新，新前端不能搭配 Java 后端使用。Nginx 配置不用改。
5. 停用并删除 `brainu-ai` 服务。Redis 和 MinIO 如果没有其他用途，确认旧病例都能打开后也可以停掉。
6. 医生需要重新登录一次。确认运行正常后，运行 `python -m app.hash_passwords` 处理剩下的明文密码。**密码改成哈希后，该账号无法再登录 Java 版。**

## 日常更新与回滚

推荐发布流程：

1. 在新目录准备后端并构建前端。
2. 将发布文件复制到带版本号的 `/opt/brainu/releases/<version>`。
3. 执行数据库备份。
4. 更新 `current` 软链接。
5. 重启后端，重载 Nginx。
6. 执行登录、病例列表和影像预览冒烟测试。

示例：

```bash
sudo ln -sfn /opt/brainu/releases/2026-07-10 /opt/brainu/current
sudo systemctl restart brainu-backend
sudo systemctl reload nginx
```

回滚：

```bash
sudo ln -sfn /opt/brainu/releases/<previous-version> /opt/brainu/current
sudo systemctl restart brainu-backend
sudo systemctl reload nginx
```

数据库变更必须使用可回滚迁移脚本；当前项目尚未接入 Flyway 或 Liquibase，生产化时建议补充。

## 常见问题

### 前端请求 `/api` 返回 404

- 本地代理不要错误删除 `/api`。
- 后端的接口都以 `/api` 开头。
- Nginx `proxy_pass` 应保留原始 URI。

### 前端可以登录，但其他接口提示认证过期

- 没有设置 `BRAINU_JWT_SECRET` 时，后端每次重启都要重新登录。
- 确认浏览器请求携带 `Authorization: Bearer <token>`。
- Token 默认有效期为 60 分钟。

### 上传失败或目录异常

- 检查后端对 `BRAINU_UPLOAD_DIR` 的写权限和磁盘剩余空间。
- Nginx 和后端都限制一次最多上传 1 GB。

### 提示推理进程意外退出

通常是内存或显存不足。后端会自动重新启动推理进程，可以直接重试；仍然失败时查看后端日志里的退出码。

### 提示内置的模型文件缺失或损坏

`python_server/models/monai-brats/model.pt` 应该随代码一起部署，大小 18.8 MB。用 `git checkout -- python_server/models` 恢复，或重新部署后端。

### 提示缺少某个模态

- 检查文件命名及大小写。
- 检查影像目录中是否实际保存了全部模态。

### DICOM 病例没有分割成功

- 导入时提示没有安装组件或没有下载模型：见[导入医院导出的 DICOM](#导入医院导出的-dicom)，装好后重启后端。
- 提示没有对齐、去颅骨没有成功：打开病例文件夹里的 `native/check.png`，看是哪种影像的问题，再重新导入，选对序列。
- 提示 DICOM 拼不成一个完整的影像：导出时可能缺了几张，重新从医院导出这个序列。后端日志里有 dcm2niix 的输出。

### 分割成功但页面没有切片

- 按提示检查病例的影像文件夹里是否还有四个模态和 `result.mha`，切片是从它们生成的。
- 检查后端对影像目录的写权限和磁盘剩余空间。
- `slices` 文件夹误删了不要紧，重新打开病例就会生成。

### 切片正常，但提示 3D 影像没有显示

- 按提示检查病例的影像文件夹里是否还有四个模态和 `result.mha`。
- 检查后端对影像目录的写权限和磁盘剩余空间。每个病例的 3D 影像和模型合计约 20 MB。
- 生成时后端会多占几百 MB 内存，内存不足时可能失败。

### 前端安装或构建时报错

- 用 `node -v` 确认版本不低于 20.19。旧版前端要求 Node 16，新版在 Node 16 上装不起来。
- 从旧版升级时，先删除 `node_modules` 再运行 `npm ci`。

### `npm run serve` 提示端口被占用

前端固定使用 28088 端口。先停掉占用它的程序，常见的是没有关闭的旧开发服务。
