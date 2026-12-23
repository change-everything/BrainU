
![logo.png](docs/images/logo.png)


# brainU
## 项目介绍

基于多模态UNet神经网络+Pytorch+opencv+FastAPI+Vue 3的脑肿瘤自动分割web平台项目。用户可以针对某个病人的脑肿瘤核磁共振扫描的文件上传平台进行肿瘤分割。

## 模型训练
### Multi-modal U-Net
![mmunet.png](docs/images/mmunet.png)
#### 复现
##### 模型参数结构表
![paaramtable.png](docs/images/paaramtable.png)
![table2.png](docs/images/table2.png)
![table3.png](docs/images/table3.png)

##### 训练环境
![env.png](docs/images/env.png)
![env2.png](docs/images/env2.png)

##### 神经网络结构参数
![unetparams.png](docs/images/unetparams.png)
- batch_size:指定每次训练时使用的样本数。较大的 batch_size 能够提高训练速度，
但可能会降低模型的准确性。
- epoch: 指定训练的轮数。每一轮训练都会使用全部的训练数据，这有助于模型逐渐
提高准确性，但如果训练轮数过多，可能会导致过拟合。
- patience: 指定在验证集上连续多少个 epoch 的性能没有提升时，停止训练。这可以
避免过拟合和浪费时间和计算资源。
- learning rate drop: 当模型训练到一定程度时，为了避免过拟合和提高准确性，我
们可以降低学习率。此超参数可以指定学习率下降的速度和幅度。
- early stop: 当模型在验证集上的性能不再提升时，可以提前停止训练以节省时间和
计算资源。此超参数可以指定在多少个 epoch 没有提升时，停止训练。
- initial learning rate: 指定模型最初的学习率。较高的学习率可以提高训练速度，
但可能会导致模型不稳定和性能下降，本次训练使用 Adam 自适应学习率算法，所以算法
将根据损失函数的变化情况自动调整学习率的大小。

##### 实验结果
- Multi-modal U-Net脑部胶质瘤分割示例，从左到右分别为磁共振成像液体衰减反转序
  列、T1 加权成像、T1c造影剂成像、T2 加权成像、模型预测的肿瘤掩模图以及真实的肿瘤掩模图
![result.png](docs/images/result.png)

- IoU 测量每个类别的预测标签和
  地面实况标签之间的重叠。发现标签 0 的 IoU 为 99.6%，表明该模型准确地识别了此类。
  标签 1、2 和 3 的 IoU 值也相对较高，分别为 78.4%、83.9%和 75%。这表明该模型能够准
  确识别这些类，尽管还有一些改进的空间。另一方面，发现标签 4 的 IoU 为 87.2%，表明
  该模型能够准确识别这一类别。

![result1.png](docs/images/result1.png)



## 架构图

> 架构图、模块设计图和时序图画的是毕业设计时的版本。当时后端是 Spring Boot，通过网络调用 Python 推理；现在两者已合并为一个 Python 后端，见 `python_server`。

![system.png](docs/images/system.png)

## 流程图
![process.png](docs/images/process.png)

## 模块设计图
![design.png](docs/images/design.png)

## 系统用例图
![use.png](docs/images/use.png)

## 时序图
### 肿瘤分割
![timep.png](docs/images/timep.png)


## 项目亮点

1. **成功复现UNet和muti-modal UNet网络：**
   - 基于PyTorch框架，成功复现了UNet和muti-modal UNet网络，并利用2015年脑肿瘤分割大赛的数据集进行训练。
   - 对数据集进行了有效的预处理，并划分为训练集和测试集，在实测中达到了95%的准确率。

2. **前后端交互实现在线脑肿瘤分割：**
   - 借助FastAPI和Vue框架，实现了系统的后端和前端交互。
   - 调用自己开发的脑肿瘤分割接口，实现了在线脑肿瘤分割，为用户提供了便捷的服务。

3. **数据可靠存储和高效管理：**
   - 每个病例的MRI影像、分割结果和切片图片存放在服务器上的同一个文件夹里，病例信息存放在MySQL中，登录后才能读取。

4. **引入评分机制实现模型的可迭代性：**
   - 引入评分机制，用户可以对本次分割的精准度进行评分。
   - 如果分数高于阈值，将本次训练参数保存到模型文件中，实现了模型的自我训练和迭代优化。



## 技术栈


![Static Badge](https://img.shields.io/badge/FastAPI-green)
![Static Badge](https://img.shields.io/badge/Vue_3-skyblue)
![Static Badge](https://img.shields.io/badge/Vite-skyblue)
![Static Badge](https://img.shields.io/badge/Reka_UI-skyblue)
![Static Badge](https://img.shields.io/badge/Tailwind_CSS-skyblue)
![Static Badge](https://img.shields.io/badge/python-skyblue)
![Static Badge](https://img.shields.io/badge/pytorch-skyblue)
![Static Badge](https://img.shields.io/badge/opencv-green)
...


## 系统搭建与部署

以下流程根据当前仓库代码整理。后端是 `python_server`，前端是 `designSystem/BrainU-frontend`。

```text
浏览器 → Nginx → FastAPI :8000/api
                    ├─ MySQL   医生、病例、模型、通知
                    ├─ 影像目录   每个病例一个文件夹：MRI、分割结果、切片
                    └─ 推理子进程   由后端自动启动，一次分割一个病例
```

> [!WARNING]
> 本项目用于教学、科研和工程验证，未经过医疗器械认证，不能直接用于临床诊断或治疗决策。

## 部署前必须确认的事项

### 1. 立即轮换历史凭据

以下文件曾包含明文连接信息，现在都已删除或改为读取环境变量，旧凭据曾公开，请勿复用：

- Java 后端的 `application.yml`
- `python_server/test/saveoss.py`
- 微服务版本的配置，包括 Nacos

即使这些凭据已经不可用，也应在数据库、Redis、MinIO 和 Nacos 侧更换。

### 2. 后端只能运行一个进程

正在进行的分割任务和进度保存在内存里，不要给 uvicorn 加 `--workers`。后端重启会中断正在进行的分割，病例仍是待分割，重新开始即可。

### 3. 推理设备

默认依次尝试 NVIDIA GPU、Apple 芯片的 GPU 和 CPU，用 `BRAINU_DEVICE=cuda`、`mps` 或 `cpu` 可以固定。在一台 16 GB 内存的 Apple 芯片 Mac 上，用合成病例和测试权重实测：GPU 约 9 秒一例，CPU 约 1 分钟，结果相同。MONAI 模型用一个 BRATS2015 病例实测：GPU 约 15 秒一例，CPU 约 1 分 45 秒，结果几乎相同；用 CPU 时内存最多占用约 9 GB。

权重需要用 `torch.save(model.state_dict(), 路径)` 保存。用 `DataParallel` 训练产生的 `module.` 前缀会自动处理。

### 4. 输入数据不是任意 MRI 文件

程序按文件名识别模态，区分大小写。病例文件夹需要包含以下四个文件，尺寸为 240 × 240 × 155：

```text
Case001_Flair.mha
Case001_T1.mha
Case001_T1c.mha
Case001_T2.mha
```

`Case001_OT.mha` 是医生标注，可以没有。有标注时，后端日志会记录整个肿瘤区域的 Dice，不影响分割结果。

切片中的颜色固定对应分割标签：

| 标签 | 含义 | 颜色 |
| --- | --- | --- |
| 1 | 坏死（MONAI 模型还包括非增强肿瘤） | 红 |
| 2 | 水肿 | 绿 |
| 3、4 | 非增强肿瘤、增强肿瘤（MONAI 模型只有 4） | 黄 |

界面按 MONAI 模型的含义显示为“坏死/非增强”和“增强肿瘤”。用 U-Net 或多模态 U-Net 分割的病例，黄色区域还包括非增强肿瘤。

### 5. 体积和 3D 模型

病例页的肿瘤体积、各层面积和 3D 模型由后端从影像生成，不需要另外操作：

- 体积和面积按 `result.mha` 里每个区域的体素数乘以体素大小计算，第一次打开病例时算一次，保存为切片文件夹里的 `stats.json`。水肿、肿瘤、坏死互不重叠，加起来是总体积。

- 脑的表面来自 Flair 影像，肿瘤各区域的表面来自分割结果 `result.mha`，都不使用医生标注。
- 第一次打开病例时生成，需要几秒，保存为切片文件夹里的 `surfaces.glb`。以前分割的病例也能看，重新分割后会重新生成。
- BRATS 数据已经去掉颅骨，得到的是脑的外形。没有去掉颅骨的影像，得到的是头部的外形。
- 模型用来看肿瘤的位置和形状。表面经过平滑，大小以页面上的体积为准。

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

CREATE TABLE IF NOT EXISTS model_info (
  id INT NOT NULL AUTO_INCREMENT,
  model_name VARCHAR(100) NOT NULL,
  model_path VARCHAR(512) NOT NULL,
  model_describe VARCHAR(1000) DEFAULT NULL,
  PRIMARY KEY (id)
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

准备权重。原来的 U-Net 权重没有公开，可以直接使用 [MONAI 的 brats_mri_segmentation](https://huggingface.co/MONAI/brats_mri_segmentation)，验证集 Dice 是整个肿瘤 0.90、肿瘤核心 0.86、增强肿瘤 0.79。它附带 Apache 2.0 许可证，注明不能用于诊断，训练数据 BraTS 2018 另有引用要求。

```bash
curl -L --create-dirs -o /opt/brainu/models/monai-brats.pt https://huggingface.co/MONAI/brats_mri_segmentation/resolve/a2fa482971ad70df6077ce5ee4f9ed5ca2ee3dc4/models/model.pt
```

添加模型记录，`model_path` 必须是后端能够读取的绝对路径：

```sql
INSERT INTO model_info (model_name, model_path, model_describe)
VALUES (
  'MONAI SegResNet',
  '/opt/brainu/models/monai-brats.pt',
  'MONAI 官方的 3D 脑肿瘤分割模型，用 BraTS 2018 训练'
);
```

MONAI 的权重按层的名称自动识别，模型名称可以随意取。其他权重的模型名如果严格等于 `U-Net模型`，后端会使用 `UNet2D`；其他名称会使用 `Multi_Unet`，因此模型名称和权重结构必须匹配。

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
3. 模型管理页面能读取模型记录。
4. 上传符合命名要求的 MRI 病例目录。
5. “待分割”列表最前面出现新病例。
6. 选择模型开始分割，页面显示进度（U-Net 显示正在处理第几层，MONAI 模型一次处理整个影像）；刷新页面后进度还在。
7. 影像目录里这个病例的文件夹出现 `result.mha` 和 `slices`。
8. 病例移到“已分割”，页面显示分割后的影像。
9. 打开全屏阅片，仅加载当前层及相邻层，而非一次请求全部切片图片。
10. 右下角出现 3D 模型，肿瘤所在的一侧（左或右）与轴位图像一致。
11. 关闭并反复打开查看器，浏览器内存和 GPU 上下文不持续增长。

## 生产环境部署

以下示例以 Ubuntu、Nginx、systemd、单机部署为基础。真实临床或互联网环境还需要完善审计、备份、密钥管理、网络隔离和合规措施。

### 1. 推荐目录

```text
/opt/brainu/
├── current/                 # 当前代码或发布包
├── releases/                # 历史发布版本
├── models/                  # .pth 权重
├── venv/                    # Python 虚拟环境
└── frontend/                # Vue dist

/var/lib/brainu/
├── uploads/                 # MRI、分割结果和切片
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

不要把 `.env`、数据库密码或模型下载密钥提交到 Git。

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

先确认 `brainu` 用户能读取模型、读写影像目录。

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
- 名字以 `three` 开头的 chunk 只在登录页、查看 3D 或打开全屏阅片时加载。
- 每个方向只存在一个切片 `<img>` 节点。
- 滚动切片时只预取前后邻近帧。
- 所有请求均使用 HTTPS。
- 在没有登录的浏览器里（例如无痕窗口）直接打开切片地址，看不到图片。

### 9. 数据备份

至少备份以下内容：

- MySQL `brainu_db`。
- 影像目录 `/var/lib/brainu/uploads`，包括 MRI、分割结果和切片。空间不够时可以不备份各病例的 `slices` 文件夹，恢复后用 `python -m app.rebuild_slices` 重新生成。
- 模型权重目录 `/opt/brainu/models`。
- 非 Git 管理的生产配置与密钥引用。

示例：

```bash
mysqldump --single-transaction -u brainu -p brainu_db | gzip > brainu_db_$(date +%F).sql.gz
rsync -a /var/lib/brainu/uploads/ /backup/brainu-uploads/
```

## 从 Java 版升级

1. 先备份数据库。数据库沿用原来的表，不需要迁移数据。
2. 按上文新建 `backend.env`，变量名与 Java 版不同。`BRAINU_UPLOAD_DIR` 沿用原来的上传目录，否则旧病例无法重新分割和下载结果。下文把它叫作影像目录。
3. 把旧病例的切片从 MinIO 搬到影像目录，做法见下文。
4. 前端和后端要一起更新，新前端不能搭配 Java 后端使用。Nginx 配置不用改。
5. 停用并删除 `brainu-ai` 服务。Redis 和 MinIO 如果没有其他用途，确认旧病例都能打开后也可以停掉。
6. 医生需要重新登录一次。确认运行正常后，运行 `python -m app.hash_passwords` 处理剩下的明文密码。**密码改成哈希后，该账号无法再登录 Java 版。**

### 搬运旧病例的切片

切片以前存在 MinIO 里，现在存在影像目录，不再需要 MinIO。两种做法选一种，都不会重新推理。

MinIO 还能访问时，用能写入影像目录的账号直接导出。目标文件夹必须叫 `resultEnv`，数据库不用改：

```bash
mc mirror local/brainu/resultEnv /var/lib/brainu/uploads/resultEnv
```

```bash
sudo chown -R brainu:brainu /var/lib/brainu/uploads/resultEnv
```

MinIO 已经不可用时，用各病例的 Flair 影像和 `result.mha` 重新生成。命令会跳过切片齐全的病例，并列出不能生成的病例和原因。生产环境用后端服务的用户和配置运行：

```bash
sudo systemd-run --pipe --wait -p User=brainu -p EnvironmentFile=/etc/brainu/backend.env -p WorkingDirectory=/opt/brainu/current/python_server /opt/brainu/venv/bin/python -m app.rebuild_slices
```

本地开发时，在 `python_server` 目录运行：

```bash
python -m app.rebuild_slices
```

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

### 找不到权重文件

- `model_info.model_path` 必须是后端服务器上的绝对路径。
- 模型名称必须与网络类型匹配。
- Windows 路径不能直接用于 Linux 服务器。

### 提示缺少某个模态

- 检查文件命名及大小写。
- 检查影像目录中是否实际保存了全部模态。

### 分割成功但页面没有切片

- 检查 `patient_info.img_path` 指向的文件夹是否存在。它相对于 `BRAINU_UPLOAD_DIR`，里面应有 `se`、`seFont`、`seSide` 和 `original`。
- 从 MinIO 升级的旧病例，按“搬运旧病例的切片”处理。
- 切片被误删时，运行 `python -m app.rebuild_slices` 重新生成。

### 切片正常，但提示 3D 模型没有生成

- 按提示检查病例的影像文件夹里是否还有四个模态和 `result.mha`。
- 检查后端对影像目录的写权限和磁盘剩余空间。每个病例的模型约 10 MB。
- 生成时后端会多占几百 MB 内存，内存不足时可能失败。

### 前端安装或构建时报错

- 用 `node -v` 确认版本不低于 20.19。旧版前端要求 Node 16，新版在 Node 16 上装不起来。
- 从旧版升级时，先删除 `node_modules` 再运行 `npm ci`。

### `npm run serve` 提示端口被占用

前端固定使用 28088 端口。先停掉占用它的程序，常见的是没有关闭的旧开发服务。
