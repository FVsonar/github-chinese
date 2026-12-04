# 安全策略

## 支持版本

只维护 2.x 最新版本。1.x 的更新地址已失效，请升级到 2.x。

## 报告安全问题

请使用 GitHub 的 **Security Advisories** 私密报告：

<https://github.com/FVsonar/github-chinese/security/advisories/new>

不要在公开 Issue 中贴 Token、Cookie、账号信息或可利用细节。

## 范围

本项目是纯客户端用户脚本，没有自己的服务端。它：

- 在 GitHub 页面本地翻译文本与属性；
- 通过 `GM_xmlhttpRequest` / `fetch` 从 jsDelivr、GitHub Raw 拉取词库 JSON；
- 不收集、不上传用户数据；
- 不读取或发送登录凭证。

值得关注的问题：

- 词库下载/解析导致的远程代码执行或 XSS；
- 构造页面内容绕过忽略规则，导致用户内容被错误修改；
- 正则表达式拒绝服务（ReDoS）；
- 供应链：构建产物被篡改、CDN 返回非预期内容；
- 脚本更新链路被劫持。

## 不接受的报告

- 需要用户主动安装恶意脚本才能复现的问题；
- 仅影响已经过期/被篡改的 1.x；
- GitHub 官方页面自身的行为；
- 没有实际影响的理论问题。

## 处理

维护者会尽快确认；确认后发布修复并在 CHANGELOG 说明。没有漏洞赏金。
