#!/usr/bin/env bash
# 把 BrainU 部署到一台 Ubuntu 22.04、24.04 或 Debian 12 服务器：安装依赖、构建页面、配置 systemd 和 Nginx。
# 更新代码后再运行一次就是升级。配置文件只在第一次创建，以后不会覆盖。用法见 usage
set -Eeuo pipefail

CODE=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
HOME_DIR=/opt/brainu            # 虚拟环境、Node.js 和构建好的页面
DATA_DIR=/var/lib/brainu
ENV_FILE=/etc/brainu/backend.env
UNIT_FILE=/etc/systemd/system/brainu-backend.service
NGINX_FILE=/etc/nginx/conf.d/brainu.conf
ACME_DIR=/var/www/brainu-acme   # 申请证书时放验证文件
CERT_ROOT=/etc/letsencrypt/live
MARK="# 由 deploy/install.sh 生成，再次运行会覆盖"

NODE_MIRROR=https://nodejs.org/dist
TORCH_CPU=https://download.pytorch.org/whl/cpu

usage() {
    cat <<EOF
用法：sudo bash deploy/install.sh 域名或IP [--https] [--china]

  --https  用 Let's Encrypt 申请证书，域名要先解析到这台服务器。需要按提示填邮箱、同意条款
  --china  从国内镜像下载 Node.js、npm 和 Python 的包

第一次运行时没有 $ENV_FILE，会按演示模式创建。
要部署正式环境，请先按 docs/deploy.md 准备好 MySQL 和这个文件，再运行。
EOF
}

say() { printf '\n==> %s\n' "$*"; }
warn() { printf '注意：%s\n' "$*" >&2; }
die() { printf '没有完成：%s\n' "$*" >&2; exit 1; }

parse() {
    SITE='' HTTPS=no CHINA=no
    local one
    for one in "$@"; do
        case $one in
            -h|--help) usage; exit 0 ;;
            --https) HTTPS=yes ;;
            --china) CHINA=yes ;;
            -*) usage >&2; die "不认识的选项 $one" ;;
            *) [[ -z $SITE ]] || die "只能填一个域名或 IP"; SITE=$one ;;
        esac
    done
    [[ -n $SITE ]] || { usage >&2; die "请填写域名或 IP"; }
    [[ $SITE =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]] || die "域名或 IP 的格式不对，不要带 http:// 和端口：$SITE"
    if [[ $HTTPS == yes && $SITE =~ ^[0-9.]+$ ]]; then die "--https 需要域名，不能用 IP"; fi
}

is_demo() { grep -qiE '^BRAINU_DEMO=["'\'']?(true|1|yes|on)' "$ENV_FILE"; }
has_gpu() { command -v nvidia-smi >/dev/null && nvidia-smi >/dev/null 2>&1; }

check() {
    [[ $(uname -s) == Linux && $EUID -eq 0 ]] || die "请在 Linux 服务器上用 sudo 运行"
    command -v apt-get >/dev/null || die "只支持 Ubuntu 和 Debian"
    [[ -d /run/systemd/system ]] || die "这台机器没有运行 systemd"
    [[ $CODE != *[[:space:]%]* ]] || die "代码目录的路径里不能有空格或 %：$CODE"
    local memory
    memory=$(awk '/^MemTotal/ { print int($2 / 1024 / 1024) }' /proc/meminfo)
    if ! has_gpu && (( memory < 10 )); then
        warn "没有 NVIDIA 显卡，内存约 ${memory} GB。用 CPU 分割最多要约 9 GB，可能因为内存不足失败，查看病例不受影响"
    fi
}

install_packages() {
    say "安装系统软件"
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -q
    apt-get install -qy nginx python3-venv curl ca-certificates rsync
    python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))' || die "需要 Python 3.10 以上，建议使用 Ubuntu 24.04"
}

prepare_user() {
    id brainu >/dev/null 2>&1 || useradd --system --user-group --home-dir "$DATA_DIR" --no-create-home --shell /usr/sbin/nologin brainu
    install -d -m 755 "$HOME_DIR" "$HOME_DIR/frontend" "$ACME_DIR" /etc/brainu
    install -d -m 750 -o brainu -g brainu "$DATA_DIR" "$DATA_DIR/uploads"
    runuser -u brainu -- test -r "$CODE/python_server/app/main.py" ||
        die "运行后端的 brainu 用户读不到 $CODE，请把代码放到 $HOME_DIR/current 再运行"
}

install_backend() {
    say "安装后端"
    local pip=$HOME_DIR/venv/bin/pip
    [[ -x $pip ]] || python3 -m venv "$HOME_DIR/venv"
    # 默认的 PyTorch 带着几个 GB 的 CUDA，没有显卡时换成 CPU 版
    has_gpu || "$pip" install --disable-pip-version-check torch --index-url "$TORCH_CPU"
    "$pip" install --disable-pip-version-check -r "$CODE/python_server/requirements.txt"
}

node_works() { "$1" -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)' 2>/dev/null; }

# 参数是放到哪个文件夹。校验值总是从官网读取，用镜像下载时也能发现文件被改过
fetch_node() {
    local target=$1 arch line sum name version
    case $(uname -m) in
        x86_64) arch=x64 ;;
        aarch64|arm64) arch=arm64 ;;
        *) die "不支持 $(uname -m) 处理器" ;;
    esac
    line=$(curl -fsSL --retry 3 https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt | grep -E " node-v[0-9.]+-linux-$arch\.tar\.gz$") ||
        die "没有查到 Node.js 的版本，请检查网络"
    read -r sum name <<<"$line"
    version=${name#node-}
    version=${version%%-*}
    curl -fL --retry 3 --progress-bar -o "$target/$name" "$NODE_MIRROR/$version/$name"
    (cd "$target" && echo "$sum  $name" | sha256sum -c --quiet -) || die "Node.js 的安装包校验不对，请重新运行"
    mkdir -p "$target/node"
    tar -xzf "$target/$name" -C "$target/node" --strip-components=1
}

build_frontend() {
    say "构建页面"
    # 在临时文件夹里用 brainu 用户构建，不在代码目录里留下文件。/tmp 可能不允许执行程序，所以不用它
    BUILD=$(mktemp -d "$HOME_DIR/build.XXXXXX")
    if ! node_works "$HOME_DIR/node/bin/node"; then
        fetch_node "$BUILD"
        rm -rf "$HOME_DIR/node"
        mv "$BUILD/node" "$HOME_DIR/node"
        chown -R root:root "$HOME_DIR/node"
    fi
    mkdir "$BUILD/web"
    rsync -a --exclude=/node_modules --exclude=/dist --exclude='/.env*' "$CODE/designSystem/BrainU-frontend/" "$BUILD/web/"
    chown -R brainu:brainu "$BUILD"
    (cd "$BUILD/web" && runuser -u brainu -- env HOME="$BUILD" PATH="$HOME_DIR/node/bin:$PATH" ${NPM_REGISTRY:+npm_config_registry="$NPM_REGISTRY"} \
        sh -c 'npm ci --no-audit --no-fund && npm run build')
    [[ -s $BUILD/web/dist/index.html ]] || die "页面没有构建成功"
    rsync -a --delete --chown=root:root "$BUILD/web/dist/" "$HOME_DIR/frontend/"
}

write_env() {
    if [[ -e $ENV_FILE ]]; then
        say "沿用已有的配置 $ENV_FILE"
        return
    fi
    say "按演示模式创建配置 $ENV_FILE"
    printf 'BRAINU_DEMO=true\nBRAINU_UPLOAD_DIR=%s\n' "$DATA_DIR/uploads" >"$ENV_FILE"
    chown root:brainu "$ENV_FILE"
    chmod 640 "$ENV_FILE"
}

unit() {
    cat <<EOF
$MARK
[Unit]
Description=BrainU Backend
After=network-online.target mysql.service
Wants=network-online.target

[Service]
Type=simple
User=brainu
Group=brainu
WorkingDirectory=$CODE/python_server
EnvironmentFile=$ENV_FILE
Environment=PYTHONUNBUFFERED=1
# 只能运行一个进程，不要加 --workers
ExecStart=$HOME_DIR/venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
Restart=on-failure
RestartSec=5
TimeoutStopSec=30
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
}

# 有证书时用 HTTPS，并把 HTTP 转过去
nginx_site() {
    local limit=1g v6='' secure=no
    if is_demo; then limit=1m; fi  # 演示模式不能导入
    if [[ -e /proc/net/if_inet6 ]]; then v6=yes; fi
    if [[ -e $CERT_ROOT/$SITE/fullchain.pem ]]; then secure=yes; fi

    echo "$MARK"
    echo "server {"
    echo "    listen 80;"
    [[ -z $v6 ]] || echo "    listen [::]:80;"
    cat <<EOF
    server_name $SITE;

    location ^~ /.well-known/acme-challenge/ { root $ACME_DIR; }
EOF
    if [[ $secure == yes ]]; then
        cat <<EOF
    location / { return 301 https://\$host\$request_uri; }
}

server {
    listen 443 ssl http2;
EOF
        [[ -z $v6 ]] || echo "    listen [::]:443 ssl http2;"
        cat <<EOF
    server_name $SITE;
    ssl_certificate $CERT_ROOT/$SITE/fullchain.pem;
    ssl_certificate_key $CERT_ROOT/$SITE/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
EOF
    fi
    cat <<EOF

    root $HOME_DIR/frontend;
    index index.html;
    client_max_body_size $limit;
    gzip on;
    gzip_types text/css application/javascript text/javascript image/svg+xml;

    location / {
        try_files \$uri \$uri/ /index.html;
    }

    location ^~ /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;

        # MRI 文件较大，上传时间较长
        proxy_request_buffering off;
        proxy_buffering off;
        proxy_connect_timeout 30s;
        proxy_send_timeout 300s;
        proxy_read_timeout 300s;
    }

    location ~* \.(js|css|png|jpg|jpeg|gif|svg|ico|bin|woff2?)$ {
        expires 7d;
        try_files \$uri =404;
    }
}
EOF
}

# 不是这个脚本写的文件先备份，再覆盖
put() {
    local file=$1 content
    content=$(cat)
    if [[ -e $file ]] && ! grep -qF "$MARK" "$file"; then
        cp -p "$file" "$file.$(date +%Y%m%d%H%M%S).bak"
        warn "$file 原来的内容已备份在同一个文件夹"
    fi
    printf '%s\n' "$content" >"$file"
}

start_backend() {
    say "启动后端"
    unit | put "$UNIT_FILE"
    systemctl daemon-reload
    systemctl enable -q brainu-backend
    systemctl restart brainu-backend
    local i
    for ((i = 0; i < 60; i++)); do
        # 先看服务本身，避免把占用 8000 端口的其他程序当成后端
        if systemctl is-active -q brainu-backend && [[ $(curl -fsS -m 3 http://127.0.0.1:8000/api/config 2>/dev/null) == *'"demo"'* ]]; then return; fi
        sleep 1
    done
    journalctl -u brainu-backend -n 30 --no-pager >&2
    die "后端没有启动，原因见上面的日志"
}

start_nginx() {
    say "配置 Nginx"
    local before=''
    if [[ -e $NGINX_FILE ]]; then before=$(cat "$NGINX_FILE"); fi
    nginx_site | put "$NGINX_FILE"
    if ! nginx -t; then  # 不留下有问题的配置，否则服务器重启后 Nginx 起不来
        if [[ -n $before ]]; then printf '%s\n' "$before" >"$NGINX_FILE"; else rm -f "$NGINX_FILE"; fi
        die "Nginx 的配置有问题，见上面的提示。已还原成原来的配置"
    fi
    systemctl enable -q nginx
    systemctl reload-or-restart nginx
}

request_certificate() {
    say "申请 HTTPS 证书"
    apt-get install -qy certbot
    # 以后由 certbot 自动续期，续期后让 Nginx 换上新证书
    if certbot certonly --webroot -w "$ACME_DIR" -d "$SITE" --keep-until-expiring --deploy-hook "systemctl reload nginx"; then
        start_nginx
    else
        warn "证书没有申请成功，网站先用 HTTP。请确认域名已解析到这台服务器、80 端口已开放，再运行一次"
    fi
}

main() {
    parse "$@"
    if [[ $CHINA == yes ]]; then
        NODE_MIRROR=https://npmmirror.com/mirrors/node
        NPM_REGISTRY=https://registry.npmmirror.com
        TORCH_CPU=https://mirror.sjtu.edu.cn/pytorch-wheels/cpu
        export PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple
    fi
    # 子 shell 里的失败不一定是错误，例如等后端启动时。真正的错误会传到外层
    trap '(( BASH_SUBSHELL )) || printf "没有完成：第 %s 行出错，原因见上面的输出。解决后可以重新运行\n" "$LINENO" >&2' ERR
    trap '[[ -z ${BUILD:-} ]] || rm -rf "$BUILD"' EXIT

    check
    install_packages
    prepare_user
    install_backend
    build_frontend
    write_env
    start_backend
    start_nginx
    [[ $HTTPS == no ]] || request_certificate

    local scheme=http
    if [[ -e $CERT_ROOT/$SITE/fullchain.pem ]]; then scheme=https; fi
    say "部署完成：$scheme://$SITE"
    if is_demo; then echo "现在是演示模式，登录页已填好默认账号。要改成正式环境，见 docs/deploy.md"; fi
    echo "打不开时，检查防火墙和云服务器的安全组是否开放了 80 和 443 端口"
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then main "$@"; fi
