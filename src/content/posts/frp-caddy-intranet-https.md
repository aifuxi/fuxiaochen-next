---
title: 'FRP 内网穿透实战：用 Caddy 为多个内网站点提供 HTTPS'
summary: '在公网服务器用 Caddy 管理 HTTPS，通过一条 FRP TCP 隧道接入两个内网站点。附两台机器的 Docker Compose 配置、端口要求和 502 排查步骤。'
publishedAt: 2026-12-01
topic: tooling
tags: [FRP, Caddy, Docker Compose, 内网穿透]
---

如果公网服务器已经用 Caddy 托管网站，可以沿用现有入口，让内网机器上的 Web 服务也能通过 HTTPS 访问。公网 Caddy 继续接收 `80/443` 上的请求并管理证书，内网的 `frpc` 主动连接公网的 `frps`。两个站点共用一条 FRP TCP 隧道，请求到达内网后再按域名分流。

## 一、准备域名、端口和两台机器

这里的**内网机器**是运行 Web 服务和 `frpc` 的设备。它可以是家里的电脑、公司内网中的服务器，也可以是树莓派。这台设备没有自己的公网 IP，但能主动访问外网。

两台机器都需要 Docker 和 Docker Compose，公网 Caddy 已在宿主机上运行。FRP 两端使用 `v0.66.0`。下面还会用到 `openssl` 生成令牌、`scp` 复制文件，以及 `dig`、`nc` 和 `curl` 验证解析和连接。

### 配置 DNS 解析

在 DNS 管理面板，为下面三个域名各添加一条 `A` 记录。在这套部署里，Caddy 和 `frps` 都运行在同一台公网服务器上，所以三条记录都填这台服务器的公网 IPv4 地址。实际配置时，将表中的域名换成自己管理的域名，将 `203.0.113.10` 换成公网服务器的实际 IP。[RFC 5737 示例地址](https://datatracker.ietf.org/doc/html/rfc5737#section-3)

| 域名              | `A` 记录值     | 请求入口                         |
| ----------------- | -------------- | -------------------------------- |
| `app.example.com` | `203.0.113.10` | 公网 Caddy 接收 `app` 的请求     |
| `api.example.com` | `203.0.113.10` | 公网 Caddy 接收 `api` 的请求     |
| `frp.example.com` | `203.0.113.10` | 内网 `frpc` 连接公网 `frps:7000` |

如果面板的记录名称会自动追加根域名，名称分别填 `app`、`api` 和 `frp`。如果服务商提供代理开关，按这套直连配置将三条记录设为「仅 DNS」。这样查询会返回公网服务器的实际 IP，内网 `frpc` 也能直连 TCP `7000`。[Cloudflare 代理状态说明](https://developers.cloudflare.com/dns/proxy-status/)

配置后，把下面命令中的域名替换为实际域名。三条查询都应返回同一个公网 IPv4 地址。

```bash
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

## 二、在公网服务器启动 frps

在公网服务器创建 `~/frp-public`，把下面两个文件放进去。

`compose.yaml`

```yaml
services:
  frps:
    image: ghcr.io/fatedier/frps:v0.66.0
    command: ['-c', '/etc/frp/frps.toml']
    restart: unless-stopped
    ports:
      - '7000:7000/tcp'
      - '127.0.0.1:18080:18080/tcp'
    volumes:
      - './frps.toml:/etc/frp/frps.toml:ro'
    secrets:
      - frp_token

secrets:
  frp_token:
    file: ./frp-token
```

`frps.toml`

```toml
bindPort = 7000
allowPorts = [{ single = 18080 }]

auth.method = "token"
auth.tokenSource.type = "file"
auth.tokenSource.file.path = "/run/secrets/frp_token"
transport.tls.force = true
```

`allowPorts` 限制客户端能注册的转发端口。宿主机上的监听地址由 Compose 的 `ports` 决定。令牌只在公网服务器生成一次，稍后把同一份文件安全复制到内网机器。Compose 会把文件挂载到 `/run/secrets/frp_token` 供 FRP 读取。示例要求 FRP 使用 TLS，`frpc` 默认不校验 `frps` 的证书。需要校验服务器身份时，可为 FRP 单独配置服务端证书和客户端信任的 CA。[FRP 端口限制](https://gofrp.org/en/docs/features/common/server-manage/#port-whitelist) · [文件令牌](https://gofrp.org/en/docs/features/common/authentication/#loading-token-from-file) · [FRP TLS](https://gofrp.org/en/docs/features/common/network/network-tls/)

```bash
cd ~/frp-public
[ -s frp-token ] || (umask 077 && openssl rand -hex 32 > frp-token)
chmod 600 frp-token
docker compose config --quiet
docker compose up -d
docker compose logs --tail=20 frps
```

然后在**内网机器**检查 `7000/TCP` 是否可达。如果连不上，依次核对 DNS、公网服务器的防火墙、云安全组和 `frps` 的运行状态。

```bash
nc -vz frp.example.com 7000
```

## 三、在内网机器启动示例站点和 frpc

在内网机器创建 `~/frp-private`，把下面三个文件放进去。`edge` 是一个内网 Caddy 容器，两个示例域名各返回一段文本。它和 `frpc` 共用 Compose 默认网络，所以 `frpc` 可以通过服务名 `edge` 访问 `8080`。接入自己的项目时，把 `localIP` 和 `localPort` 改成 `frpc` 在 Docker 网络里能访问的应用入口。[Compose 网络与服务发现](https://docs.docker.com/compose/how-tos/networking/)

`compose.yaml`

```yaml
services:
  edge:
    image: caddy:2.11.4-alpine
    restart: unless-stopped
    volumes:
      - './Caddyfile:/etc/caddy/Caddyfile:ro'

  frpc:
    image: ghcr.io/fatedier/frpc:v0.66.0
    command: ['-c', '/etc/frp/frpc.toml']
    restart: unless-stopped
    volumes:
      - './frpc.toml:/etc/frp/frpc.toml:ro'
    secrets:
      - frp_token

secrets:
  frp_token:
    file: ./frp-token
```

`Caddyfile`

```text
http://app.example.com:8080 {
    respond "app ok" 200
}

http://api.example.com:8080 {
    respond "api ok" 200
}

http://:8080 {
    @health {
        host 127.0.0.1
        path /health
    }
    respond @health "ok" 200
    respond 404
}
```

`frpc.toml`

```toml
serverAddr = "frp.example.com"
serverPort = 7000

auth.method = "token"
auth.tokenSource.type = "file"
auth.tokenSource.file.path = "/run/secrets/frp_token"
transport.tls.enable = true

[[proxies]]
name = "internal-web"
type = "tcp"
localIP = "edge"
localPort = 8080
remotePort = 18080
```

在内网机器执行下面的命令。把 `ssh-user` 换成能读取公网服务器令牌的 SSH 用户。如果 SSH 使用单独的管理地址，把 `scp` 里的主机名换成该地址。

```bash
cd ~/frp-private
umask 077
scp ssh-user@frp.example.com:frp-public/frp-token ./frp-token.new &&
  chmod 600 ./frp-token.new &&
  mv ./frp-token.new ./frp-token
```

令牌复制成功后，先启动内网 Caddy，再启动 `frpc`。

```bash
docker compose config --quiet
docker compose up -d edge
docker compose up -d frpc
docker compose logs --tail=30 frpc
```

日志出现 `login to server success` 和 `start proxy success` 后，在**公网服务器**直测 `18080`。两次请求走同一个端口，内网 Caddy 根据 `Host` 返回不同的结果。

```bash
curl -fsS --max-time 5 -H 'Host: app.example.com' http://127.0.0.1:18080/
curl -fsS --max-time 5 -H 'Host: api.example.com' http://127.0.0.1:18080/
```

预期分别得到 `app ok` 和 `api ok`。

## 四、让公网 Caddy 接管 HTTPS

把下面的站点块加到公网服务器现有的 Caddy 配置，或放进主配置已导入的站点目录。两个域名指向同一个 `127.0.0.1:18080`。

```text
app.example.com, api.example.com {
    reverse_proxy 127.0.0.1:18080
}
```

域名解析和公网入口就绪后，Caddy 会自动申请并续期证书。下面以 `/etc/caddy/Caddyfile` 和 systemd 的 `caddy` 服务为例，先校验完整配置，再重载。[Caddy 自动 HTTPS](https://caddyserver.com/docs/automatic-https)

```bash
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile &&
  sudo systemctl reload caddy
```

从外部机器访问两个域名，再打开一个已有站点确认它仍可访问。`curl` 默认校验证书，两个新站点应分别返回 `app ok` 和 `api ok`。

```bash
curl -fsS --max-time 10 https://app.example.com/
curl -fsS --max-time 10 https://api.example.com/
```

## 五、可能遇到的问题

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
    health["18080/health 返回 200？<br/>否 → 查 edge 和容器网络"]
    route["带业务 Host 直测成功？<br/>否 → 查内网域名路由"]
    port -->|"是"| proxy
    proxy -->|"是"| health
    health -->|"是"| route
    route -->|"是"| caddy["查公网 Caddy 上游和日志"]
```

1. **内网机器到 `frps`。** 在 `~/frp-private` 运行 `docker compose logs --tail=50 frpc`。看到端口可达后，继续确认登录和代理注册都成功。
2. **公网服务器到内网入口。** 在公网服务器请求回环端口上的 `/health`，预期返回 `200` 和 `ok`。如果连不上，先看代理注册日志。如果代理注册成功，检查内网机器的 `docker compose ps` 和 `docker compose logs --tail=50 edge`，再核对 `localIP`、`localPort` 和 Docker 网络。

   ```bash
   curl -fsSi --max-time 5 -H 'Host: 127.0.0.1' http://127.0.0.1:18080/health
   ```

3. **内网域名分流和公网 HTTPS。** `/health` 正常后，在公网服务器用两个业务域名作为 `Host` 直测 `18080`。如果直测成功而公网访问仍返回 502，检查公网 Caddy 实际加载的 `reverse_proxy` 地址，并用 `sudo journalctl -u caddy -n 50 --no-pager` 查看错误。

这次故障的修复是以公网服务器的 `frp-token` 为准，重新执行前面的 `scp` 和文件替换命令，然后在内网机器重建 `frpc`。

```bash
cd ~/frp-private
docker compose up -d --force-recreate frpc
docker compose logs --tail=30 frpc
```

如果公网服务器上的令牌文件也改过，先在公网服务器的 `~/frp-public` 执行 `docker compose up -d --force-recreate frps`，再重建内网 `frpc`。FRP 在加载配置时读取令牌，重建公网 `frps` 会暂时断开它承载的隧道。等登录和代理注册日志恢复正常，再复测 `/health` 和两个 HTTPS 地址。[FRP 文件令牌的加载行为](https://gofrp.org/en/docs/features/common/authentication/#loading-token-from-file)
