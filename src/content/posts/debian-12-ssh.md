---
title: 'Debian 12 SSH 实用指南：免密登录、修改端口与开启隧道'
summary: '在 Debian 12 上配置 root 的 SSH 公钥登录，恢复服务器重装后的免密登录，安全切换 SSH 端口，再通过本地端口转发访问服务器上的服务。'
publishedAt: 2026-12-03
topic: tooling
tags: [Debian 12, SSH, 公钥认证, 端口转发]
cover:
  image: ./images/debian-12-ssh-editorial.webp
  alt: 'Debian 12 SSH 封面，终端与服务器之间由一条带锁的连接线相连'
---

本文以一台已经装好 OpenSSH 服务的 Debian 12 服务器为例。服务器账号使用 `root`，示例 IP 是 `192.0.2.10`，操作时请替换成你的服务器 IP。

下文的**本机终端**是你发起 SSH 连接的电脑。**服务器控制台**是指云平台控制台、虚拟机控制台或服务器的本地终端。**服务器 SSH 会话**是从本机登录后打开的远程终端。服务器上的命令都以 `root` 执行。

## 一、初始化 SSH，确认服务和主机指纹

在**服务器控制台**检查 SSH 服务状态和监听端口。

```bash
systemctl status ssh.service
ss -ltnp 'sport = :22'
```

如果服务还未运行，在**服务器控制台**启动服务并设为开机启动。

```bash
systemctl enable --now ssh.service
```

接着在**服务器控制台**查看服务器的 Ed25519 主机密钥指纹。记下输出中的 `SHA256:...`，首次从本机连接时会用到。

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

Debian 12 的 OpenSSH 默认使用 `PermitRootLogin prohibit-password`，允许 `root` 通过公钥认证登录，并禁用该账号的密码认证和键盘交互认证。因此，先在控制台配置公钥，再发起第一次 SSH 连接。 [Debian 12 的 sshd_config 手册](https://manpages.debian.org/bookworm/openssh-server/sshd_config.5.en.html)

## 二、配置 `root` 公钥免密登录

### 在本机准备公钥

如果**本机**已经有 `~/.ssh/id_ed25519` 和 `~/.ssh/id_ed25519.pub`，可以直接复用。需要新建时，在**本机终端**执行下面的命令。若同名私钥已存在，请保留原文件。 [Debian 12 的 ssh-keygen 手册](https://manpages.debian.org/bookworm/openssh-client/ssh-keygen.1.en.html)

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
```

在**本机终端**显示公钥，复制以 `ssh-ed25519` 开头的完整一行。`id_ed25519.pub` 是要放到服务器上的公钥，`id_ed25519` 私钥保存在本机。

```bash
cat ~/.ssh/id_ed25519.pub
```

### 在服务器上授权公钥

在**服务器控制台**准备 `root` 的授权文件。

```bash
mkdir -p /root/.ssh
touch /root/.ssh/authorized_keys
chown root:root /root/.ssh /root/.ssh/authorized_keys
chmod 700 /root/.ssh
chmod 600 /root/.ssh/authorized_keys
```

在**服务器控制台**用文本编辑器打开 `/root/.ssh/authorized_keys`，把刚才复制的公钥粘贴到新的一行，再保存。文件可以包含多把公钥，每把占一行，已有记录可以保留。 [Debian 12 的 sshd 手册](https://manpages.debian.org/bookworm/openssh-server/sshd.8.en.html)

### 从本机验证登录

在**本机终端**执行以下命令，指定刚才授权的私钥和公钥认证方式。

```bash
ssh -p 22 -i ~/.ssh/id_ed25519 \
  -o IdentitiesOnly=yes -o PreferredAuthentications=publickey \
  root@192.0.2.10
```

首次连接时，如果 SSH 显示的是 Ed25519 主机指纹，将它与第一节从服务器控制台取得的指纹核对，匹配后再确认。成功进入远程终端，就完成了公钥登录。如果生成私钥时设置了口令，客户端仍可能提示输入**本机私钥的口令**。 [Debian 12 的 ssh 手册](https://manpages.debian.org/bookworm/openssh-client/ssh.1.en.html)

## 三、服务器重装后，恢复免密登录

同一个 IP 重装系统后，服务器可能会生成新的**主机密钥**，而 `/root/.ssh/authorized_keys` 里原先授权的**用户公钥**也可能随旧系统丢失。前者影响本机是否信任服务器，后者影响服务器是否允许你登录。

1. **在服务器控制台确认端口和新指纹。** 执行 `ss -ltnp` 查看 `sshd` 正在监听的端口，再执行 `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` 取得重装后的指纹。如果原来用的是 `2222`，重装后可能已经回到 `22`，按实际监听端口连接。
2. **在本机更新旧的主机记录。** 如果收到 `REMOTE HOST IDENTIFICATION HAS CHANGED`，先通过控制台确认新的主机指纹。确认后，只移除当前连接对应的旧记录。端口是 `22` 时执行 `ssh-keygen -R 192.0.2.10`，端口是 `2222` 时执行 `ssh-keygen -R '[192.0.2.10]:2222'`。重新连接时，再比对客户端显示的指纹。 [Debian 12 的 ssh-keygen 手册](https://manpages.debian.org/bookworm/openssh-client/ssh-keygen.1.en.html)
3. **在服务器控制台恢复原公钥。** 只要本机仍有原来的私钥，就可以继续使用原公钥。按照第二节把它加回 `/root/.ssh/authorized_keys`。如果本机只保留了私钥，可以在**本机终端**运行 `ssh-keygen -y -f ~/.ssh/id_ed25519`，复制输出的公钥。
4. **在本机重新验证。** 用第二节的登录命令连接，把 `-p` 后的端口改为服务器当前监听的端口。成功进入 `root` 的远程终端后，免密登录就恢复了。

## 四、将 SSH 登录端口从 `22` 改为 `2222`

<div class="article-warning" role="note">

**先放行 `2222/tcp`，再修改 SSH 监听端口。**

如果同时使用云平台安全组和服务器防火墙，两处都要放行。保留 `22/tcp` 的访问规则和当前 SSH 会话，直到确认能从本机通过 `2222` 登录。

</div>

在**服务器 SSH 会话**中，用 `nano` 打开现有的 SSH 服务配置文件。

```bash
nano /etc/ssh/sshd_config
```

找到 `#Port 22`，去掉行首的 `#`。如果已经是 `Port 22`，直接保留这一行。在下一行写入 `Port 2222`，让 SSH 暂时同时监听两个端口。 [Debian 12 的 sshd_config 手册](https://manpages.debian.org/bookworm/openssh-server/sshd_config.5.en.html)

```text
Port 22
Port 2222
```

按 `Ctrl+O`，再按 `Enter` 确认保存到原文件，最后按 `Ctrl+X` 退出。然后在**服务器 SSH 会话**中检查配置并重新加载服务。

```bash
/usr/sbin/sshd -t && systemctl reload ssh.service
ss -ltnp 'sport = :2222'
```

接着在**本机另开一个终端**，用新端口登录。若客户端为这个端口提示确认主机指纹，按第一节取得的指纹核对。

```bash
ssh -p 2222 -i ~/.ssh/id_ed25519 root@192.0.2.10
```

确认新连接能进入 `root` 的远程终端后，在**服务器 SSH 会话**中再次运行 `nano /etc/ssh/sshd_config`，删除 `Port 22`，保留 `Port 2222`。保存退出后，再执行 `/usr/sbin/sshd -t && systemctl reload ssh.service`。 [Debian 12 的 sshd 手册](https://manpages.debian.org/bookworm/openssh-server/sshd.8.en.html)

重新加载后，从**本机**再通过 `2222` 登录一次。确认登录成功后，再移除云平台安全组和服务器防火墙中适用的 `22/tcp` 放行规则。

## 五、开启 SSH 隧道，访问服务器上的服务

### SSH 隧道是什么

SSH 隧道可以把发往一个端口的连接，通过已经建立的 SSH 连接转发到另一个地址和端口。以**本地端口转发**为例，SSH 客户端在本机监听一个端口。浏览器或其他客户端连到这个端口后，流量经过加密的 SSH 连接到达服务器，再由服务器连到目标服务。 [Debian 12 的 ssh 手册](https://manpages.debian.org/bookworm/openssh-client/ssh.1.en.html)

```text
本机浏览器 → 本机 127.0.0.1:8080 → SSH 加密连接 → 服务器 127.0.0.1:3000
```

### 什么场景适合用

- **访问管理后台或开发服务。** 服务只监听服务器的 `127.0.0.1`，你可以通过隧道在本机浏览器里打开它。
- **用本机工具连接数据库。** 数据库只允许服务器本机或内网访问时，可以通过隧道让本机的数据库客户端连到它。
- **临时排查问题。** 需要查看一个内部接口或监控页面时，开启隧道即可访问，排查结束后关闭连接。

对本文的例子来说，服务器只需允许本机访问 SSH 的 `2222/tcp`，Web 服务的 `3000` 端口可以继续只监听服务器回环地址。**本机与 SSH 服务器之间的流量由 SSH 加密**，而本机的转发端口绑定在 `127.0.0.1`，只供本机访问。 [Debian 12 的 ssh 手册](https://manpages.debian.org/bookworm/openssh-client/ssh.1.en.html)

### 建立隧道并验证

假设 Debian 12 服务器上的 Web 服务正在监听 `127.0.0.1:3000`。在**本机终端**执行以下命令。

```bash
ssh -p 2222 -i ~/.ssh/id_ed25519 -N \
  -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:8080:127.0.0.1:3000 \
  root@192.0.2.10
```

`-L` 左侧的 `127.0.0.1:8080` 是**本机**的监听地址，右侧的 `127.0.0.1:3000` 是**服务器**要访问的目标地址。`-N` 让 SSH 只做转发，命令会留在前台保持连接。

保持这个终端运行，在**本机浏览器**打开 `http://127.0.0.1:8080`。能看到服务器上的 Web 页面，就说明转发已打通。用完后，在运行隧道的**本机终端**按 `Ctrl+C` 关闭连接。
