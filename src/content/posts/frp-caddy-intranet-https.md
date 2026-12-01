---
title: 'FRP 内网穿透实战：用 Caddy 为多个内网站点提供 HTTPS'
summary: '在公网服务器用 Caddy 管理 HTTPS，通过一条 FRP TCP 隧道接入两个内网站点。附两台机器的 Docker Compose 配置、端口要求和 502 排查步骤。'
publishedAt: 2026-12-01
topic: tooling
tags: [FRP, Caddy, Docker Compose, 内网穿透]
cover:
  image: ./images/frp-caddy-intranet-https.webp
  alt: '浏览器通过 HTTPS 访问公网 Caddy，请求经 FRP 隧道到达内网网关，再分流到 app 和 api 站点'
---

如果公网服务器已经用 Caddy 托管网站，可以沿用现有 HTTPS 入口，通过一条 FRP TCP 隧道接入两个内网站点。

```mermaid
flowchart TB
    accTitle: FRP 请求链路
    accDescr: 浏览器通过 HTTPS 访问公网 Caddy。请求经过回环端口 18080，由 frps 沿隧道转给 frpc，再到内网 Caddy 的 8080 端口。frpc 从内网主动连接公网 frps 的 TCP 7000。内网 Caddy 按域名把请求分给 app 和 api 站点。
    browser["浏览器"] -->|"HTTPS 443"| caddy["公网 Caddy"]
    caddy -->|"127.0.0.1:18080"| frps["公网 frps"]
    frps -->|"沿隧道转发请求"| frpc["内网 frpc"]
    frpc -.->|"主动连接 · TCP 7000"| frps
    frpc -->|"HTTP 8080"| edge["内网 Caddy · edge"]
    edge --> app["app.example.com"]
    edge --> api["api.example.com"]
```

浏览器的 HTTPS 在公网 Caddy 终止。Caddy 把解密后的 HTTP 请求连同原始 `Host` 交给 FRP，内网入口据此区分 `app` 和 `api`。`frpc` 和 `frps` 之间另有一层 FRP TLS。[Caddy 反向代理的请求头处理](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#defaults) · [FRP TCP 转发](https://gofrp.org/en/docs/features/tcp-udp/)

## 一、准备域名、端口和两台机器

这里的**内网机器**是运行 Web 服务和 `frpc` 的设备。它可以是家里的电脑、公司内网中的服务器，也可以是树莓派。这台设备没有自己的公网 IP，但能主动访问外网。

两台机器都需要 Docker 和 Docker Compose，公网 Caddy 已在宿主机上运行。FRP 两端使用 `v0.66.0`。下面还会用到 `openssl` 生成令牌，以及 `dig`、`nc` 和 `curl` 验证解析和连接。

### 配置 DNS 解析

在 DNS 管理面板，为下面三个域名各添加一条 `A` 记录。在这套部署里，Caddy 和 `frps` 都运行在同一台公网服务器上，所以三条记录都填这台服务器的公网 IPv4 地址。实际配置时，将表中的域名换成自己管理的域名，将 `203.0.113.10` 换成公网服务器的实际 IP。[RFC 5737 示例地址](https://datatracker.ietf.org/doc/html/rfc5737#section-3)

| 域名              | `A` 记录值     | 请求入口                         |
| ----------------- | -------------- | -------------------------------- |
| `app.example.com` | `203.0.113.10` | 公网 Caddy 接收 `app` 的请求     |
| `api.example.com` | `203.0.113.10` | 公网 Caddy 接收 `api` 的请求     |
| `frp.example.com` | `203.0.113.10` | 内网 `frpc` 连接公网 `frps:7000` |

如果面板的记录名称会自动追加根域名，名称分别填 `app`、`api` 和 `frp`。如果服务商提供代理开关，按这套直连配置将三条记录设为「仅 DNS」。这样查询会返回公网服务器的实际 IP，内网 `frpc` 也能直连 TCP `7000`。[Cloudflare 代理状态说明](https://developers.cloudflare.com/dns/proxy-status/)

添加 DNS 记录后，后面的配置和验证命令也要换成相同的实际域名。

- **`app.example.com` 和 `api.example.com`** 分别换成两个业务域名。公网和内网的 `Caddyfile` 要使用相同的业务域名，`curl` 命令里的 `Host` 和 HTTPS URL 也要一起替换。
- **`frp.example.com`** 换成供 `frpc` 连接的域名，填入内网的 `frpc.toml` 中的 `serverAddr`，并替换 `nc` 命令中的域名。

配置后，把下面命令中的域名替换为实际域名。三条查询都应返回同一个公网 IPv4 地址。

```bash
# 逐个查询三个域名的 A 记录，+short 以简短格式显示结果。
dig +short app.example.com A
dig +short api.example.com A
dig +short frp.example.com A
```

### 放行所需端口

| 端口                         | 用途                                                   |
| ---------------------------- | ------------------------------------------------------ |
| 公网服务器 TCP `80`、`443`   | 公网 Caddy 接收 HTTP 和 HTTPS 请求，继续为已有站点服务 |
| 公网服务器 TCP `7000`        | 内网 `frpc` 主动连接公网 `frps`                        |
| 公网服务器 `127.0.0.1:18080` | 公网 Caddy 访问 FRP 转发端口                           |
| 内网 Docker 网络 `8080`      | `frpc` 把 HTTP 请求交给内网 Caddy，由它按域名分流      |

**公网服务器的防火墙要允许入站 TCP `7000`。** 如果云服务器配置了安全组，安全组也要放行 TCP `7000`。内网机器需要能向外连接这个端口。`18080` 仅绑定公网服务器的回环地址，防火墙和安全组无需对外放行。Docker 会为已发布端口设置自己的转发规则，限制来源时要核对规则实际生效的位置，例如云安全组或 Docker 转发链路。[Docker 端口发布](https://docs.docker.com/engine/network/port-publishing/) · [Docker 防火墙规则](https://docs.docker.com/engine/network/packet-filtering-firewalls/)

## 二、在公网服务器启动 frps

在公网服务器创建 `~/frp-public`，把下面两个文件放进去。

`compose.yaml`

```yaml
services:
  frps:
    # 使用固定版本的 FRP 服务端镜像，启动时用 -c 指定配置文件。
    image: ghcr.io/fatedier/frps:v0.66.0
    command: ['-c', '/etc/frp/frps.toml']
    # 容器退出后自动重启，手动停止时保持停止。
    restart: unless-stopped
    ports:
      # 将公网服务器的 TCP 7000 转给容器，供内网 frpc 连接。
      - '7000:7000/tcp'
      # 18080 只发布到回环地址，供公网服务器本机的 Caddy 使用。
      - '127.0.0.1:18080:18080/tcp'
    volumes:
      # 左边是当前目录下的文件，右边是容器内的路径，ro 表示只读。
      - './frps.toml:/etc/frp/frps.toml:ro'
    secrets:
      # 允许 frps 读取下面声明的令牌文件。
      - frp_token

secrets:
  frp_token:
    # 将本机的 frp-token 挂载到容器内的 /run/secrets/frp_token。
    file: ./frp-token
```

`frps.toml`

```toml
# frps 等待内网 frpc 连接的端口。
bindPort = 7000
# 客户端只允许申请将 18080 用于业务转发。
allowPorts = [{ single = 18080 }]

# 用共享令牌验证 frpc，令牌从 Compose 挂载的文件读取。
auth.method = "token"
auth.tokenSource.type = "file"
auth.tokenSource.file.path = "/run/secrets/frp_token"
# 只接受使用 TLS 加密的 FRP 连接。
transport.tls.force = true
```

后面配置内网机器时，以这里生成的 `~/frp-public/frp-token` 为准。`frpc` 默认不校验 `frps` 的证书。需要校验服务器身份时，可为 FRP 单独配置服务端证书和客户端信任的 CA。[FRP 端口限制](https://gofrp.org/en/docs/features/common/server-manage/#port-whitelist) · [文件令牌](https://gofrp.org/en/docs/features/common/authentication/#loading-token-from-file) · [FRP TLS](https://gofrp.org/en/docs/features/common/network/network-tls/)

```bash
# 在公网服务器进入保存 compose.yaml 和 frps.toml 的目录。
cd ~/frp-public
# 文件不存在或为空时才生成随机令牌，umask 077 限制新文件的访问权限。
[ -s frp-token ] || (umask 077 && openssl rand -hex 32 > frp-token)
# 让令牌文件仅允许所有者读写。
chmod 600 frp-token
# 检查 Compose 配置能否解析，--quiet 不打印完整配置。
docker compose config --quiet
# 在后台启动 frps。
docker compose up -d
# 查看 frps 的最后 20 行日志，确认启动情况。
docker compose logs --tail=20 frps
```

然后在**内网机器**检查 `7000/TCP` 是否可达。如果连不上，依次核对 DNS、公网服务器的防火墙、云安全组和 `frps` 的运行状态。

```bash
# 从内网机器测试能否连到公网 frps 的 TCP 7000。
# -z 只测试连接，-v 显示连接结果。
nc -vz frp.example.com 7000
```

## 三、在内网机器启动示例站点和 frpc

在内网机器创建 `~/frp-private`，把下面三个文件放进去。`edge` 是一个内网 Caddy 容器，两个示例域名各返回一段文本，便于验证分流。它和 `frpc` 共用 Compose 默认网络，所以 `frpc` 可以通过服务名 `edge` 访问 `8080`。[Compose 网络与服务发现](https://docs.docker.com/compose/how-tos/networking/)

`compose.yaml`

```yaml
services:
  # 两个容器退出后都会自动重启，手动停止时保持停止。
  # edge 是内网 Caddy 的服务名，frpc 会用这个名字访问它。
  edge:
    image: caddy:2.11.4-alpine
    restart: unless-stopped
    volumes:
      # 将本地 Caddyfile 以只读方式挂载给内网 Caddy。
      - './Caddyfile:/etc/caddy/Caddyfile:ro'

  frpc:
    # 客户端与公网 frps 使用相同版本，启动时用 -c 指定配置文件。
    image: ghcr.io/fatedier/frpc:v0.66.0
    command: ['-c', '/etc/frp/frpc.toml']
    restart: unless-stopped
    volumes:
      # 从当前目录挂载 frpc.toml 到容器内的配置路径。
      - './frpc.toml:/etc/frp/frpc.toml:ro'
    secrets:
      # 允许客户端读取内网机器上的令牌文件。
      - frp_token

secrets:
  frp_token:
    # 这里的文件内容要与公网服务器上的 frp-token 一致。
    file: ./frp-token
```

`Caddyfile`

```text
# 内网入口在 8080 接收 HTTP。按请求的 Host 区分域名，返回 HTTP 200 和示例文本。
http://app.example.com:8080 {
    respond "app ok" 200
}

http://api.example.com:8080 {
    respond "api ok" 200
}

http://:8080 {
    # 只有 Host 为 127.0.0.1 且路径为 /health 才匹配健康检查。
    @health {
        host 127.0.0.1
        path /health
    }
    respond @health "ok" 200
    # 其他落到这个兜底站点的请求返回 404。
    respond 404
}
```

`frpc.toml`

```toml
# frpc 主动连接的公网服务器域名和 FRP 控制端口。
serverAddr = "frp.example.com"
serverPort = 7000

# 从 Compose 挂载的文件读取与 frps 相同的令牌。
auth.method = "token"
auth.tokenSource.type = "file"
auth.tokenSource.file.path = "/run/secrets/frp_token"
# 加密 frpc 与 frps 之间的连接。
transport.tls.enable = true

[[proxies]]
# 给这条转发命名，方便在日志中识别。
name = "internal-web"
# 按 TCP 转发业务流量，HTTP 请求由内网 Caddy 处理。
type = "tcp"
# 用 Docker 服务名 edge 找到内网 Caddy，连接容器中的 8080 端口。
localIP = "edge"
localPort = 8080
# frps 在公网服务器一侧接收这条业务转发的端口。
remotePort = 18080
```

**以公网服务器上的 `~/frp-public/frp-token` 为准。** 在内网机器创建 `~/frp-private/frp-token`，把公网服务器文件中的内容原样填进去。两台机器的 `frp-token` 文件必须包含同一个令牌。

填好令牌后，在内网机器上设置文件权限，先启动内网 Caddy，再启动 `frpc`。

```bash
# 在内网机器进入包含配置和令牌文件的目录。
cd ~/frp-private
# 令牌文件仅允许所有者读写，然后检查 Compose 配置。
chmod 600 frp-token
docker compose config --quiet
# 先后台启动内网 Caddy，再启动 frpc 建立隧道。
docker compose up -d edge
docker compose up -d frpc
# 查看最近 30 行客户端日志，确认登录和代理注册。
docker compose logs --tail=30 frpc
```

### 验证隧道和域名分流

日志出现 `login to server success` 和 `start proxy success`，表示 `frpc` 已登录并注册代理。在**公网服务器**直测 `18080`，确认请求可以穿过隧道到达内网 Caddy。两次请求走同一个端口，内网 Caddy 根据 `Host` 返回不同的结果。

```bash
# 直连公网服务器本机的 18080，用 -H 指定 Host，分别测试两个域名的路由。
# --max-time 5 限制请求耗时，-f 把 HTTP 4xx 和 5xx 当作失败，-sS 隐藏进度但显示错误。
curl -fsS --max-time 5 -H 'Host: app.example.com' http://127.0.0.1:18080/
curl -fsS --max-time 5 -H 'Host: api.example.com' http://127.0.0.1:18080/
```

预期分别得到 `app ok` 和 `api ok`。

## 四、让公网 Caddy 接管 HTTPS

把下面的站点块加到公网服务器现有的 Caddy 配置，或放进主配置已导入的站点目录。两个域名指向同一个 `127.0.0.1:18080`。

```text
# 为两个业务域名启用自动 HTTPS，并把请求交给本机的 FRP 转发端口。
app.example.com, api.example.com {
    reverse_proxy 127.0.0.1:18080
}
```

域名解析和公网入口就绪后，Caddy 会自动申请并续期证书。下面以 `/etc/caddy/Caddyfile` 和 systemd 的 `caddy` 服务为例，先校验完整配置，再重载。[Caddy 自动 HTTPS](https://caddyserver.com/docs/automatic-https)

```bash
# 按 Caddyfile 格式校验公网 Caddy 的完整配置，&& 确保校验通过才重载服务。
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile &&
  sudo systemctl reload caddy
```

从外部机器访问两个域名，再打开一个已有站点确认它仍可访问。`curl` 默认校验证书，两个新站点应分别返回 `app ok` 和 `api ok`。

```bash
# 从外部机器依次访问两个公网 HTTPS 地址，默认校验证书，每次最多等待 10 秒。
curl -fsS --max-time 10 https://app.example.com/
curl -fsS --max-time 10 https://api.example.com/
```

如果 `curl` 在 TLS 握手或证书校验时报错，见 [HTTPS 证书申请失败](#https-证书申请失败)。如果已经收到 HTTP `502`，见 [公网访问返回 502](#公网访问返回-502)。

## 五、接入实际的 Web 服务

两个示例站点通过 HTTPS 验证后，可以把内网 Caddy 的固定响应换成实际应用。这里假设应用的 Compose 服务名是 `app` 和 `api`，容器内的 HTTP 端口分别是 `3000` 和 `8000`。在内网 `Caddyfile` 中更新两个业务站点块，保留原来的 `/health` 检查。`frpc` 继续把请求转给 `edge:8080`，由内网 Caddy 根据域名选择上游。[Caddy `reverse_proxy` 配置](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

```text
http://app.example.com:8080 {
    # 将 app 域名的请求转给 Docker 服务 app 的容器内端口 3000。
    reverse_proxy app:3000
}

http://api.example.com:8080 {
    # 将 api 域名的请求转给 Docker 服务 api 的容器内端口 8000。
    reverse_proxy api:8000
}
```

应用和 `edge` 在同一个 Compose 项目的默认网络中时，可以直接使用上面的服务名和容器端口。如果应用由其他 Compose 项目运行，在内网机器上配置一张共享网络。[Docker Compose 跨项目网络](https://docs.docker.com/compose/how-tos/networking/#connecting-multiple-compose-projects)

1. 用 `docker network create frp-backends` 创建共享网络。
2. 在各项目的顶层 `networks` 中声明 `frp-backends`，并设置 `external: true`。
3. 将 `edge`、`app` 和 `api` 接入 `frp-backends`，同时保留各自原有的网络。示例中的 `edge` 使用 `networks: [default, frp-backends]`，这样 `frpc` 仍能通过默认网络访问它。

更新配置后，在内网机器重建 `edge`，再通过两个 HTTPS 域名分别验证应用响应。

```bash
# 在内网机器进入 FRP 配置目录。
cd ~/frp-private
# Compose 校验通过后，重建 edge，让它读取更新后的网络和 Caddyfile 配置。
docker compose config --quiet && docker compose up -d --force-recreate edge
```

如果内网已有一个能按域名分流的 HTTP 入口，可以在 `frpc.toml` 中将 `localIP` 和 `localPort` 改为 `frpc` 容器能访问的入口地址和端口，再重建 `frpc`。排障时用该入口实际支持的 `Host` 和健康检查路径。

## 六、可能遇到的问题

### 公网访问返回 502

一次部署中，多个业务域名同时返回 `502 Bad Gateway`。在内网机器上用 `nc` 测试时，公网服务器的 TCP `7000` 可以连通。`frpc` 日志记录了下面的认证错误。

```text
login to the server failed: token in login doesn't match token from configuration
```

TCP `7000` 可达只说明该端口能建立连接。两端令牌不一致时，`frpc` 登录失败，业务代理没有注册，公网 Caddy 连不到 `18080` 上的 FRP 代理，于是返回 502。排查时可以按下面的顺序逐跳验证。

```mermaid
flowchart TB
    accTitle: 公网访问返回 502 的排查流程
    accDescr: 先查 TCP 7000 是否可达，再确认 frpc 登录并注册代理。回环端口的健康检查通过后，用业务域名作为 Host 直测内网路由。直测通过后，检查公网 Caddy 的上游地址和日志。
    port["TCP 7000 可达？<br/>否 → 查 DNS 和端口放行"]
    proxy["frpc 登录并注册代理？<br/>否 → 查日志和令牌"]
    health["18080/health 返回 200？<br/>否 → 查转发或健康检查路由"]
    route["带业务 Host 直测成功？<br/>否 → 查内网域名路由"]
    port -->|"是"| proxy
    proxy -->|"是"| health
    health -->|"是"| route
    route -->|"是"| caddy["查公网 Caddy 上游和日志"]
```

1. **内网机器到 `frps`。** 先用 `nc` 检查 `7000/TCP`，再在 `~/frp-private` 运行 `docker compose logs --tail=50 frpc`。`login to server success` 和 `start proxy success` 分别确认登录和代理注册。下一步验证代理能否将请求转给内网 Caddy。
2. **公网服务器到内网入口。** 在公网服务器向回环端口请求 `/health`。示例的健康检查只匹配 `Host: 127.0.0.1`。

   ```bash
   # -i 同时显示 HTTP 状态行和响应头，-sS 也会显示连接错误。
   # Host 固定为 127.0.0.1，以匹配内网 Caddy 的健康检查规则。
   curl -sSi --max-time 5 -H 'Host: 127.0.0.1' http://127.0.0.1:18080/health
   ```

   - **返回 `200` 和 `ok`**，说明请求已通过隧道到达内网 Caddy。
   - **连接被拒绝或超时**，先确认代理已注册，再检查内网的 `docker compose ps` 和 `docker compose logs --tail=50 edge`，核对 `localIP`、`localPort` 和 Docker 网络。
   - **返回 `404`**，说明已收到 HTTP 响应。先核对命令里的 `Host` 和路径，再检查内网 Caddy 实际加载的 `@health` 规则。

3. **内网域名分流和公网 HTTPS。** 健康检查通过后，用两个业务域名作为 `Host` [直测 `18080`](#验证隧道和域名分流)。如果某个域名请求返回 `404`，先核对内网 Caddy 的站点域名和 `Host` 是否一致。如果两次直测都成功，但公网访问仍返回 `502`，检查公网 Caddy 实际加载的 `reverse_proxy` 地址，再用 `sudo journalctl -u caddy -n 50 --no-pager` 查看错误。

如果日志提示令牌不一致，把公网服务器 `~/frp-public/frp-token` 的内容重新填入内网机器的 `~/frp-private/frp-token`。确认两端令牌一致后，在内网机器重建 `frpc`。

```bash
# 在内网机器进入 frpc 的 Compose 目录。
cd ~/frp-private
# 重建客户端容器，让它重新读取更新后的令牌。
docker compose up -d --force-recreate frpc
# 查看登录和代理注册是否恢复。
docker compose logs --tail=30 frpc
```

如果公网服务器上的令牌文件也改过，先在公网服务器的 `~/frp-public` 执行 `docker compose up -d --force-recreate frps`，再重建内网 `frpc`。FRP 在加载配置时读取令牌，重建公网 `frps` 会暂时断开它承载的隧道。等登录和代理注册日志恢复正常，再复测 `/health` 和两个 HTTPS 地址。[FRP 文件令牌的加载行为](https://gofrp.org/en/docs/features/common/authentication/#loading-token-from-file)

### HTTPS 证书申请失败

如果公网 Caddy 已重载，但 `curl` 报 TLS 握手或证书校验错误，先从外部机器查询两个业务域名的 `A` 和 `AAAA` 记录。`A` 应返回公网服务器的 IPv4 地址。如果有 `AAAA`，确认它也指向这台服务器，并能通过 IPv6 访问 Caddy。只用 IPv4 部署时，清理仍指向旧服务器的 `AAAA` 记录。[Caddy 的 ACME 验证方式](https://caddyserver.com/docs/automatic-https#acme-challenges)

```bash
# 对两个业务域名分别查询 IPv4（A）和 IPv6（AAAA）记录。
dig +short app.example.com A
dig +short app.example.com AAAA
dig +short api.example.com A
dig +short api.example.com AAAA
```

然后从外部机器检查公网服务器的 TCP `80`、`443` 是否可达。以下以 `app` 域名为例，两个端口都应能建立连接。连不上时，检查公网服务器的防火墙、云安全组和 Caddy 的监听端口。

```bash
# 从外部机器测试 HTTP 的 TCP 80 和 HTTPS 的 TCP 443。
nc -vz app.example.com 80
nc -vz app.example.com 443
```

在公网服务器查看 Caddy 日志，找到对应业务域名的证书申请报错。

```bash
# 查看 systemd 中 Caddy 服务的最近 100 行日志，直接输出到当前终端。
sudo journalctl -u caddy -n 100 --no-pager
```
