---
title: 'Debian 12 服务器初始化：从 APT 换源到开发环境配置'
summary: '在 Debian 12 上用 Nala 筛选 APT 镜像，配置 UTF-8、上海时区和 Oh My Zsh，再用 mise 安装 Node.js 和 Go，通过 Docker 官方 APT 源安装 Docker Engine 和 Compose。'
publishedAt: 2026-11-24
updatedAt: 2026-12-01
topic: tooling
tags: [Debian 12, 服务器初始化, APT, Zsh, mise]
cover:
  image: ./images/debian-12-editorial.webp
  alt: 'Debian 12 服务器初始化标题，右侧是环绕着细线的 Debian 红色旋涡标志'
---

我的服务器运行的是 **Debian 12（Bookworm）**。这篇文章记录了新系统装好后，我用到的几项配置：

- **软件源测速与切换**。在国内服务器上用 Nala 测试 APT 镜像的下载速度，选好后直接保存配置，省去手动填写镜像地址。
- **中文乱码**。检查 SSH 会话的字符编码，配置 UTF-8，让终端能正常显示中文。
- **服务器时区**。有些系统镜像默认使用 UTC，这里把时区设为上海（UTC+8），方便查看本地时间。
- **Zsh 配置**。安装 Oh My Zsh，启用命令语法高亮（`zsh-syntax-highlighting`）和历史命令自动提示（`zsh-autosuggestions`）。
- **开发工具安装**。用 mise 安装 Node.js 和 Go。
- **Docker 安装**。通过 Docker 官方 APT 源安装 Docker Engine 和 Compose，检查 systemd 服务并运行测试容器。

全文以 Debian 12 为准，操作以 `root` 用户为例，命令保留 `sudo` 写法。

> **2026-12-01 更新**　Docker Engine 和 Compose 改用官方 APT 源安装，新增 systemd 服务状态、开机启动和 `hello-world` 验证。按旧版用 mise 安装过的读者，请先看 [从旧版的 mise 安装迁移](#从旧版的-mise-安装迁移)。

## 一、国内服务器按需更换 APT 镜像

这一章适用于国内服务器。国外服务器可以直接跳到第二章。首次安装软件包前，先更新 APT 软件包索引：

```bash
sudo apt update
```

### 检查现有软件源

使用云服务厂商提供的公共系统镜像时，通常可以直接使用厂商配置好的软件源。例如，阿里云 ECS 的公共镜像默认使用阿里云内网软件源，腾讯云 CVM 通常在实例首次启动时通过 Cloud-Init 配置软件源。如果更新索引时现有源访问稳定，就可以跳到第二章。 [阿里云软件源文档](https://help.aliyun.com/zh/ecs/user-guide/manage-and-use-linux-software-repositories) · [腾讯云 Cloud-Init 文档](https://cloud.tencent.com/document/faq/213/19670)

如果是用 Debian 官方安装镜像或其他镜像全新安装的系统，APT 源取决于安装时的配置。现有源可用但下载较慢时，可以用 Nala 筛选国内镜像。如果还没有可用的网络软件源，需要先手动添加一个 Debian 12 软件源，再安装 Nala。 [Debian 12 的 APT 软件源配置手册](https://manpages.debian.org/bookworm/apt/sources.list.5.en.html)

### 用 Nala 测速并选择镜像

```bash
sudo apt install -y nala
sudo nala fetch -c CN
```

> 如果首次执行 `sudo nala fetch -c CN` 时遇到 `Error: unable to connect to https://launchpad.net/ubuntu/+archivemirrors-rss`，可以尝试重新执行一次。一次实测中，第二次执行成功。

Nala 会自动识别当前系统和发行版本，`-c CN` 将候选镜像限定在国内。测速结束后，查看 **Fastest Mirrors** 表格。`Index` 是镜像编号，`Score` 是下载 `Release` 文件所用的毫秒数，数值越小表示本次下载用时越短。 [Debian 12 的 Nala 手册](https://manpages.debian.org/bookworm/nala/nala-fetch.8.en.html)

1. 在表格下方的 `Mirrors you want to keep` 提示处，输入想保留的镜像编号。
2. 选择一个镜像时，输入编号即可，例如 `1`。选择多个镜像时，用空格分隔，例如 `1 2 3 4 5`。编号以当前服务器显示的列表为准。
3. 按 Enter 提交，再按提示确认保存。如果只想测速，可以在保存前退出。

### 检查保存结果

Nala 会将选中的镜像写入 `/etc/apt/sources.list.d/nala-sources.list`。可以用下面的命令查看配置、刷新索引并核对 APT 识别到的仓库：

```bash
cat /etc/apt/sources.list.d/nala-sources.list
sudo apt update
apt-cache policy
```

原有软件源可能仍然启用。整理重复条目前，先备份 `/etc/apt/sources.list` 或 `/etc/apt/sources.list.d/` 下涉及的文件，再核对 `bookworm`、`bookworm-updates` 和 `bookworm-security`，确保安全更新条目仍然启用。之后可以继续用 `apt install`，也可以用 `nala install`，两者读取同一套 APT 软件源配置。 [APT 软件源配置手册](https://manpages.debian.org/bookworm/apt/sources.list.5.en.html) · [Debian 12 的 Nala 手册](https://manpages.debian.org/bookworm/nala/nala.8.en.html)

## 二、配置 UTF-8，解决中文乱码

通过 SSH 编辑带中文注释的文件时，如果遇到乱码，先检查当前会话的 Locale 和字符编码：

```bash
locale
locale charmap
```

如果字符编码已经是 `UTF-8`，可以接着检查终端显示和文件本身。如果输出的是 ASCII，可以在临时子 Shell 里验证切换到 UTF-8 后的效果：

```bash
(
  export LC_ALL=C.UTF-8
  locale charmap
  printf '%s\n' '你好，中文测试'
)
```

### 永久设置系统默认 Locale

先查看系统已经生成了哪些 Locale：

```bash
locale -a
```

安装 `locales`，生成 `en_US.UTF-8` 并将其设为系统默认值：

```bash
sudo apt update
sudo DEBIAN_FRONTEND=noninteractive apt install -y locales

if ! grep -Eq '^[[:space:]]*en_US\.UTF-8[[:space:]]+UTF-8[[:space:]]*$' /etc/locale.gen; then
  printf '%s\n' 'en_US.UTF-8 UTF-8' | sudo tee -a /etc/locale.gen >/dev/null
fi
sudo locale-gen && sudo update-locale LANG=en_US.UTF-8
```

这组命令会保留 `/etc/locale.gen` 中已有的条目，仅在 `en_US.UTF-8` 尚未启用时追加一行。生成成功后，`update-locale` 会把 `LANG=en_US.UTF-8` 写入 `/etc/default/locale`。 [Debian 12 的 `locale-gen` 手册](https://manpages.debian.org/bookworm/locales/locale-gen.8.en.html) · [Debian 12 的 `update-locale` 手册](https://manpages.debian.org/bookworm/locales/update-locale.8.en.html)

`DEBIAN_FRONTEND=noninteractive` 让 Debconf 以非交互方式配置软件包，Ubuntu 也支持这个设置。这组 Locale 命令已在 Ubuntu 22.04、24.04 和 26.04 LTS 容器中验证。 [Debconf 手册](https://manpages.debian.org/bookworm/debconf-doc/debconf.7.en.html)

退出 SSH 并重新连接，再检查新会话：

```bash
locale
locale charmap
printf '%s\n' '你好，中文测试'
```

`locale` 应显示 `LANG=en_US.UTF-8`，`locale charmap` 应输出 `UTF-8`。如果字符编码仍然不对，检查 `LC_ALL` 或 `LC_CTYPE` 是否覆盖了默认值。已经以乱码形式保存进文件的内容，需要从原始文本重新复制。

## 三、设置上海时区

有些 Debian 12 系统镜像默认使用 UTC。运行下面的命令，将时区设为上海（UTC+8），并查看当前时间：

```bash
sudo timedatectl set-timezone Asia/Shanghai && date
```

时区设置立即生效，重启后也会保留。 [Debian 12 的 `timedatectl` 手册](https://manpages.debian.org/bookworm/systemd/timedatectl.1.en.html)

### 启用 NTP 自动时间同步（可选）

```bash
sudo timedatectl set-ntp true
```

用下面的命令查看同步状态：

```bash
timedatectl status
```

`Time zone` 应显示 `Asia/Shanghai`。首次同步可能需要等一会儿，`System clock synchronized` 显示 `yes` 时，表示系统时钟已经同步。

## 四、安装 Oh My Zsh

### 安装依赖

```bash
sudo apt install unzip git zsh -y
```

### 安装 Oh My Zsh

```bash
sh -c "$(curl -fsSL https://raw.githubusercontent.com/ohmyzsh/ohmyzsh/master/tools/install.sh)"
```

如果看到 `Do you want to change your default shell to zsh? [Y/n]`，输入 `Y` 后按回车，或直接按回车，即可确认将 Zsh 设为默认登录 Shell。输入 `n` 会保留原来的默认登录 Shell。 [Oh My Zsh 安装脚本](https://github.com/ohmyzsh/ohmyzsh/blob/master/tools/install.sh#L390-L418)

### 安装并启用插件

如果安装结束后仍在 Bash 等其他 Shell 中，先运行 `zsh` 进入 Zsh，再执行下面的命令。最后一步 `source ~/.zshrc` 会在当前 Zsh 会话中加载插件。

```bash
# 1. 安装历史命令自动提示插件
git clone https://github.com/zsh-users/zsh-autosuggestions \
  ${ZSH_CUSTOM:-~/.oh-my-zsh/custom}/plugins/zsh-autosuggestions

# 2. 安装命令语法高亮插件
git clone https://github.com/zsh-users/zsh-syntax-highlighting \
  ${ZSH_CUSTOM:-~/.oh-my-zsh/custom}/plugins/zsh-syntax-highlighting

# 3. 自动修改 ~/.zshrc，启用插件
perl -i -pe 's/^plugins=\((.*?)\)/plugins=($1 zsh-autosuggestions zsh-syntax-highlighting)/' ~/.zshrc

# 4. 重新加载配置
source ~/.zshrc
```

## 五、用 mise 批量安装开发工具

### 安装并激活 mise

在 Debian 12 上，通过 `extrepo` 启用 mise 的 APT 仓库。 [mise 安装文档](https://mise.jdx.dev/installing-mise.html#apt)

```bash
sudo apt install -y extrepo
sudo extrepo enable mise
sudo apt update
sudo apt install -y mise
mise --version
```

在 `~/.zshrc` 末尾加一行，让 Zsh 在交互式会话中加载 mise 管理的工具和环境变量。 [mise Shell 激活文档](https://mise.jdx.dev/getting-started.html#_4-activate-mise-optional)

```zsh
eval "$(mise activate zsh)"
```

### 配置当前用户的默认工具

创建并编辑 `~/.config/mise/config.toml`。这是当前用户的全局配置，项目可以通过自己的 `mise.toml` 覆盖工具版本。这里让 Node.js 跟随 LTS，Go 使用 `latest`。需要在多台机器上复用同一版本时，可以填写具体版本号。 [mise 版本配置](https://mise.jdx.dev/dev-tools/versions.html) · [mise 工具注册表](https://mise.jdx.dev/registry.html)

```bash
mkdir -p ~/.config/mise
nano ~/.config/mise/config.toml
```

将下面的完整配置复制到文件中并保存。文件已有配置时，把示例中的配置项合并到对应的节。

```toml
[tools]
node = "lts"
go = "latest"

# 按需启用 Node.js 下载镜像
# [settings.node]
# mirror_url = "https://npmmirror.com/mirrors/node/"

# 按需启用 npm 依赖下载镜像
# [env]
# NPM_CONFIG_REGISTRY = "https://registry.npmmirror.com/"
```

### 按需配置 Node.js 和 npm 镜像

上面的两项镜像设置可分别启用。需要切换镜像时，去掉对应节标题和配置项开头的 `#`。`mirror_url` 用于下载 Node.js 本体，`NPM_CONFIG_REGISTRY` 指定 npm 查询和下载依赖时使用的 registry。 [mise 的 Node.js 镜像设置](https://mise.jdx.dev/configuration/settings.html#node-mirror-url) · [npm 配置文档](https://docs.npmjs.com/cli/v11/using-npm/config/#environment-variables) · [npmmirror](https://npmmirror.com/)

### 安装并验证

在 Zsh 中运行 `mise install`，按配置安装 Node.js 和 Go。如果当前项目有自己的 mise 配置，请在项目目录之外执行，以免项目配置覆盖全局版本。安装后，`source ~/.zshrc` 会在当前会话中加载前面添加的 mise 激活设置。 [mise install 文档](https://mise.jdx.dev/cli/install.html)

```zsh
mise install
source ~/.zshrc
```

在同一个会话中检查工具版本和 npm registry：

```bash
node --version
go version
npm config get registry
```

## 六、通过 Docker 官方 APT 源安装 Docker Engine 和 Compose

Docker 官方 APT 包会安装 `docker.service`、`docker.socket` 和 `containerd.service`，由 systemd 管理本机 Docker 和 containerd。 [Docker Engine 的 Debian 安装文档](https://docs.docker.com/engine/install/debian/#install-using-the-apt-repository)

### 从旧版的 mise 安装迁移

如果曾在这台服务器上按本文旧版用 mise 安装 Docker CLI 和 Compose，请用当时的账号执行下面三步。如果这台服务器上没有这类旧版安装，可以跳过本节，直接进入 [添加官方软件源并安装](#添加官方软件源并安装)。

1. 从 mise 的全局配置中移除 `docker-cli` 和 `docker-compose`。`--no-prune` 会保留已经下载的工具文件。 [mise unuse 命令文档](https://mise.jdx.dev/cli/unuse.html)

   ```bash
   cd ~
   mise unuse --global --no-prune docker-cli docker-compose
   ```

2. 查看旧版添加的 Compose 插件链接。默认情况下，旧链接的目标位于 `~/.local/share/mise/installs/docker-compose/` 下。

   ```bash
   compose_link="${DOCKER_CONFIG:-$HOME/.docker}/cli-plugins/docker-compose"
   readlink -- "$compose_link"
   ```

   仅当输出确认该链接指向 mise 安装的 Compose 时，在同一个终端删除它。没有输出或指向其他安装时，跳过删除。

   ```bash
   rm -- "$compose_link"
   ```

3. 重新加载 Zsh 会话，再继续下一节安装 Docker 官方 APT 包。

   ```bash
   exec zsh
   ```

### 添加官方软件源并安装

```bash
sudo apt update
sudo apt install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: bookworm
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

### 检查 systemd 服务和开机启动状态

```bash
sudo systemctl status --no-pager docker.service docker.socket containerd.service
systemctl is-enabled docker.service docker.socket containerd.service
```

正常情况下，三个单元的 `Active` 都显示 `active`，`is-enabled` 都输出 `enabled`。如果 Docker 或 containerd 没有启动，或未启用开机启动，可以执行以下命令后再检查状态。 [Docker 的开机启动说明](https://docs.docker.com/engine/install/linux-postinstall/#configure-docker-to-start-on-boot-with-systemd)

```bash
sudo systemctl enable --now docker.service docker.socket containerd.service
```

### 验证 Docker Engine 和 Compose

```bash
command -v docker
sudo docker version
sudo docker compose version
sudo docker run --rm hello-world
```

`command -v docker` 应指向系统安装路径 `/usr/bin/docker`。`docker version` 应同时显示 `Client` 和 `Server`，`docker compose version` 应显示 Compose 版本。首次运行 `hello-world` 时，Docker 会从 Docker Hub 拉取测试镜像。终端打印 `Hello from Docker!` 就表示测试容器成功运行，`--rm` 会在容器退出后删除该容器。
