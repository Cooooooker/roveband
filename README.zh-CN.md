<div align="center">

<img src="assets/icon/icon-macos.png" width="128" height="128" alt="漫频 Roveband 应用图标">

# Roveband · 漫频

**听见另一个地方。** 转动一颗真实的地球，落在一座城市，收听那里的电台。

[English](README.md) | 简体中文

[![Platforms](https://img.shields.io/badge/platforms-iOS%20%7C%20Android%20%7C%20macOS-1a2425?style=flat-square)](#快速开始)
[![NSH](https://img.shields.io/badge/NSH-0.10.1-ffb86d?style=flat-square)](https://nsh.dev)
[![OTA](https://img.shields.io/badge/updates-signed%20OTA-4f7a6c?style=flat-square)](#ota-更新)
[![CI](https://github.com/Cooooooker/roveband/actions/workflows/ci.yml/badge.svg)](https://github.com/Cooooooker/roveband/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-1a2425?style=flat-square)](LICENSE)

</div>

漫频是一台做成仪器模样的世界收音机。正射投影的 Natural Earth 地球就是调谐器：按经度拖动它、点选一座城市，或者转一下
随心旋钮，让地球替你挑一个地方。它播放 [Radio Browser](https://www.radio-browser.info/) 目录里的真实直播电台，收藏和
收听历史只保存在设备上，不需要账号。

<p align="center">
  <img src="docs/screenshots/macos-discover.png" width="880" alt="漫频 macOS 版：地球仪调到成都，右侧是电台卡片和相邻频道，底部是播放器">
</p>

它是一个独立的 [NSH](https://nsh.dev) 应用：一套 TypeScript 代码，用各平台自己的原生视图渲染；每个平台安装一次，之后通过
静态更新源下发的签名代码包在线更新（OTA）。

**下载：** macOS 和 Android 安装包在 [Releases](https://github.com/Cooooooker/roveband/releases/latest) 页面；iOS 通过
[TestFlight](https://testflight.apple.com/join/fUEkuXrv) 安装。Release 里的安装包从
[roveband-updates](https://github.com/Cooooooker/roveband-updates) 接收更新，那是一个只放签名文件的公开仓库。

## 目录

- [功能](#功能)
- [快速开始](#快速开始)
- [项目结构](#项目结构)
- [OTA 更新](#ota-更新)
- [发布](#发布)
- [复用这套 OTA](#复用这套-ota)
- [配置](#配置)
- [设计](#设计)
- [原生模块](#原生模块)
- [已知限制](#已知限制)
- [参与贡献](#参与贡献)
- [致谢](#致谢)
- [许可证](#许可证)

## 功能

- **地球调谐器。** Natural Earth 1:50m 海岸线，正射投影，约 60 fps。深色模式下是从太空看到的地球：GPU 着色器画出海洋和
  海面反光、大气层、随地球转动的云层，并按真实的太阳位置逐像素画出夜晚和晨昏线；浅色模式是同样光照下的纸质地图集。
  夜里的城市灯火会闪烁。它像调谐旋钮一样用：拖动只是四处看看，中心的准星标出离它最近的电台（经过时轻轻一响、一震），按住不动就锁定这个台；点它的名字或地球上的城市也能调台；转远了有一条点线连回正在播的城市。扎堆的城市会在准星下散开；双指捏合、双击或按住 Control 滚动可以放大。方向键和读屏软件可以逐台切换。
- **随心旋钮。** 用应用图标的弧线画成的调谐旋钮：转一下，地球多转一圈，再减速落到一座随机的城市。
- **真实电台。** 精选的 37 个 HTTPS 直播流，分布在六大洲，其中 16 个在中国（含中国香港）；还可以通过 Radio Browser 实时搜索、
  按国家浏览（左右滑动切换国家），带服务器故障切换和缓存。在任何地方点电台都能看详情。
- **先调到最近的电台。** 首次打开时调到离你最近的电台并做标记：iOS 和 Android 在你允许时用设备的大致位置，否则按网络地址估算
  （macOS 只用网络地址）。
- **统一的播放状态。** 所有播放界面说法一致：等待出声（连接、重连、缓冲）是琥珀色，正在收听是绿色，失败时变红并给出原因和
  重试。
- **播放器。** 从电台音频本身实时解码的频谱、正在播放的曲目、电台所在地的当地时间和天气、上一个 / 下一个、音量、定时停止
  （到点停或播完这首停），以及电台介绍。
- **后台播放。** 锁屏或退到后台时继续播放；锁屏和控制中心（macOS 是「正在播放」，Android 是媒体通知）显示电台、封面和
  曲目，可以直接控制；来电或
  Siri 结束后，在系统允许时自动恢复；拔掉耳机会暂停；断线会自动重连。原生代码在 Rust nshm `ext/roveband-media` 里（见
  [原生模块](#原生模块)）。
- **实时活动。** iPhone（iOS 16.2+）的锁屏和灵动岛上会显示正在收听的电台：一张电台配色的唱片，加上台名和播放状态。
- **资料库。** 收藏和收听历史保存在设备上，更新不会动它们。
- **各平台原生。** iOS 26 的 Liquid Glass 底栏、Android 12+ 的背景模糊、macOS 上可折叠的图标侧栏和隐藏标题栏；深色和浅色
  外观共用一套语义色板。手机上的迷你播放条平时是角落里一张转动的唱片，点一下展开。
- **四种语言。** 简体中文、繁体中文、英语和日语，默认跟随系统，也可以在设置里选择。翻译在 `locales/` 里，随 OTA 包一起下发。
- **OTA 更新。** 代码改动不经过应用商店就能送到已安装的 App：启动时检查，用户点「更新」后才下载，下载后校验签名，下次启动
  生效；新代码启动失败会自动回滚。

## 快速开始

### 前置依赖

| 工具 | 版本 | 用途 |
| --- | --- | --- |
| [nsh](https://nsh.dev/docs/installation.md) | **0.10.1**（锁定） | 全部 |
| Rust（rustup） | stable，加上 `aarch64-apple-ios`、`aarch64-apple-ios-sim` 和 Android 目标 | `ext/roveband-media` |
| JDK | 11+ | 重新编译 Android 服务的 jar |
| Xcode | 26，带 iOS 模拟器 | iOS |
| Android SDK | API 35 模拟器或真机 | Android |
| macOS | 14+ | macOS |
| Python | 3.9+ | 发布脚本 |

所有脚本默认 nsh 在 `~/.nsh-releases/v0.10.1/nsh/bin/nsh`；装在别处时用 `NSH` 指定同一版本的路径。

### 运行

```sh
git clone https://github.com/Cooooooker/roveband.git
cd roveband
NSH=~/.nsh-releases/v0.10.1/nsh/bin/nsh

$NSH check                               # 类型检查
$NSH test                                # 无头 UI 测试
$NSH run --port 8817                     # macOS 窗口，支持热重载（端口挑一个空闲的）
$NSH run --port 8817 --target ios        # iOS 模拟器
$NSH run --port 8817 --target android    # Android 模拟器或真机
```

### 在真实平台上测试

`nsh test` 用各平台自己的输入方式驱动 App，不会动你的鼠标：

```sh
echo 'await app.press("id:random-play"); await app.screenshot("shot.png")' \
  | $NSH test App.tsx --target ios --device "iPhone 17 Pro Max"
```

## 项目结构

```text
App.tsx                  入口：加载资料库，跟随外观设置，选择桌面或手机外壳
src/
  ui/                    基于 nsh/base 的样式化控件、图标、动效常量
  features/
    tuner/               地球、调谐刻度条、随心旋钮
    player/              接收器、播放面板、迷你播放条
    pages/               发现、世界、收藏、历史、设置
    shell/               桌面侧栏外壳、手机玻璃外壳、更新提示条
    stations/            电台行、列表、生成的封面
  store/                 播放器、资料库、Radio Browser、OTA、导航、旁路音频流、天气、媒体
  audio/                 音频流分析器（移植自 minimp3 的 Layer III 前端）
  geo/                   投影和生成的陆地数据
  data/stations.ts       精选电台
ext/roveband-media/      原生模块：Rust（iOS、macOS、Android）、实时活动的 Swift（swift/）和 Android 服务（android/）
ios/RovebandActivity/    实时活动的 Widget 扩展（SwiftUI，由 scripts/build-activity.sh 编译）
locales/                 翻译：界面、电台地点和介绍、更新说明
theme.json               语义色板，深色和浅色
release-notes.json       每个版本一行说明：App 里显示，也签进更新清单
scripts/                 密钥、打包、OTA 构建和发布
tools/build-geo.mjs      从 Natural Earth 数据重新生成 src/geo/land.ts 和 cities.ts
DESIGN.md                视觉语言、色板、动效清单
```

## OTA 更新

已安装的 App 一直运行它自带的代码，直到它所对应的更新源提供了更新的签名包。更新源就是放在任意 HTTPS 服务上的三类静态文件
（Web 服务器、CDN 后面的对象存储、某个发布页面都行）：`latest.json`、它的签名 `latest.json.sig`，以及它指向的代码包。
下面的图里用的都是实际的脚本、命令和文件名，每一步都能在代码里找到。

### 密钥分工

| 密钥 | 持有者 | 签什么 | 谁信任它 |
| --- | --- | --- | --- |
| `root.secret` | 开发者，离线保存 | `release.cert` | App，通过 `root.pub`（`updater.packages.roots`） |
| `release.secret` + `release.cert` | 开发者或 CI | 每个代码包（`nsh publish`） | App，前提是根密钥为这个 App ID 认证过它 |
| `update.secret` | 开发者或 CI | `latest.json` 和它的 `.sig` | App（`updater.publicKey`） |

代码包要到达设备，必须**同时**由经过认证的发布密钥签名、并被更新密钥签过的清单列出。所以即使托管更新源的服务器被攻破，
攻击者也只能扣住更新，推不了自己的代码。

### 1. 一次性准备

```mermaid
flowchart TD
    K["scripts/keys.sh"] --> KG["nsh keygen<br/>root、release、update"]
    KG --> CERT["nsh certify<br/>root.secret 为这个 App ID 签发 release.cert<br/>有效期 365 天"]
    FEED["确定更新源地址<br/>ROVEBAND_FEED_URL、ROVEBAND_PACKAGE_BASE_URL"] --> PKG
    KG --> PKG["scripts/package.sh 目标平台 --updater<br/>写入 updater.url、publicKey 和 packages.roots"]
    PKG --> INST["IPA、APK 和 macOS 安装包<br/>里面的信任配置之后不能再改"]
    CERT -.-> REL["每次发布都会用到"]
```

### 2. 一次发布

```mermaid
sequenceDiagram
    autonumber
    participant Dev as 开发者，scripts/release.sh
    participant Host as 静态更新源
    participant App as 已安装的 App
    Dev->>Dev: 提升版本号和 build，把说明写进 release-notes.json
    Dev->>Dev: nsh check 和 nsh test，然后 git commit
    Dev->>Dev: scripts/ota.sh：nsh publish 用 release.secret 给包签名
    Dev->>Dev: 用 root.pub 执行 nsh verify
    Dev->>Dev: nsh update-manifest 用 update.secret 签出 latest.json 和 latest.json.sig
    Dev->>Host: 先传代码包，再传 latest.json 和 .sig（ROVEBAND_UPLOAD）
    Dev->>Host: 读回 latest.json，核对版本号和 build，然后 git push
    App->>Host: checkForPackage 拉取 latest.json 和 .sig
    App->>App: 用 updater.publicKey 校验清单
    App->>Host: 用户点「更新」后才 downloadPackage
    App->>App: 校验大小和 sha256、到 packages.roots 的签名链、吊销列表、运行时和 build
    App->>App: 存为 updates/next.nshpkg，下次启动时使用
```

### 3. 设备上每次启动

这是 NSH 运行时自己的逻辑（[OTA Updates, On the device](https://nsh.dev/docs/ota-updates.md)），App 里没有对应代码。
它在 macOS 上用一个启动即抛异常的包验证过。

```mermaid
flowchart TD
    START(["App 启动"]) --> T{"有残留的 updates/trying.nshpkg？"}
    T -- 有 --> TD["删掉它<br/>上次试运行崩溃了或被杀掉了"]
    TD --> N
    T -- 没有 --> N{"有 updates/next.nshpkg？"}
    N -- 有 --> V{"重新校验通过？"}
    V -- 通过 --> TRY["改名为 trying.nshpkg<br/>试运行"]
    V -- 不通过 --> DEL["删掉 next.nshpkg"]
    DEL --> CUR
    N -- 没有 --> CUR{"current.nshpkg<br/>仍能通过校验？"}
    CUR -- 能 --> RUN["运行 current.nshpkg"]
    CUR -- 不能 --> BUILTIN["有的话删掉它<br/>运行安装包自带的代码"]
    TRY --> H{"试运行"}
    H -- "首帧后 10 秒，<br/>或用户先退出了" --> OK["成为 current.nshpkg<br/>build 记入 trust/nsh-trust.json 作为下限"]
    H -- "代码加载失败或 VM 被停掉" --> RB["删掉它<br/>下次启动运行之前的版本"]
    H -- "崩溃或被强制退出" --> LEFT["trying.nshpkg 留着<br/>下次启动时删掉"]
```

每次「校验」都包括：由受信任根密钥认证过的发布密钥签名、没有被吊销、App ID 和运行时匹配、build 高于安装包自身，且不低于
之前接受过的任何 build。低于这个下限的包即使签名正确也会被拒绝，所以修复永远要用更高的 build 发出去。

检查只负责告诉用户有新版本，用户点「更新」之前什么都不会下载。下载并校验完成后：

| 平台 | 包下载并校验完成后 |
| --- | --- |
| macOS | App 直接重启进入新版本 |
| Android | 1.1.21 起的安装包在 App 退到后台且没在播放时退出，下次打开就是新版本；更早的安装包会直接关闭 App |
| iOS | 1.1.20 起的安装包在 App 退到后台且没在播放时退出，下次打开就是新版本；更早的安装包会提示从后台划掉 |

## 发布

密钥放在仓库之外的 `~/.config/roveband/keys`（`scripts/keys.sh` 生成一次，并为这个 App ID 认证发布密钥）。任何 `.secret`
都不要提交、不要打印。

### 发布代码（OTA）

漫频自己的更新源是一个公开的 GitHub 仓库，通过 `raw.githubusercontent.com` 提供：

```sh
export ROVEBAND_FEED_URL=https://raw.githubusercontent.com/Cooooooker/roveband-updates/main/latest.json
export ROVEBAND_PACKAGE_BASE_URL=https://raw.githubusercontent.com/Cooooooker/roveband-updates/main
export ROVEBAND_FEED_REPO=~/code/roveband-updates                       # 这个仓库的本地副本
export ROVEBAND_UPLOAD='scripts/upload-git.sh "$FILE" "$DEST"'

scripts/release.sh -m "改了什么" --push
```

换成其他静态托管也一样，换一条复制命令就行，比如
`ROVEBAND_UPLOAD='aws s3 cp "$FILE" "s3://example-bucket/roveband/$DEST"'`。

`release.sh` 会提升 patch 版本号和 build、记录更新说明、跑 `nsh check` 和 `nsh test`、提交、给代码包和清单签名、先上传
代码包再上传清单、读回更新源核对，最后推送提交。工作区不干净时它会拒绝执行。没设置 `ROVEBAND_UPLOAD` 时，它签完名就停下，
列出需要上传的文件。

也可以手动构建：`scripts/ota.sh` 会生成 `dist/ota/<version>/<id>-<build>.nshpkg` 和 `dist/ota/feed/latest.json` + `.sig`。
想回滚时，只有当旧清单的 build 高于设备接受过的所有 build 时，重新提供它才有效：设备不会退回到比自己运行过的更低的 build，
所以修复总是要用更高的 build 发布。

### 发布安装包

```sh
scripts/package.sh ios --updater -- --sign "Apple Development: …" --profile <profile.mobileprovision>
scripts/package.sh android --updater -- --keystore ~/.config/roveband/keys/android-release.jks --key-alias roveband
scripts/package.sh macos --updater
scripts/package.sh ios-simulator --updater -- --run --device "iPhone 17 Pro Max"
```

iOS 安装包会先编出实时活动（灵动岛）的 Widget 扩展（`scripts/build-activity.sh`，需要 [XcodeGen](https://github.com/yonaskolb/XcodeGen)）；真机包还要给 `<app id>.Activity` 再传一个 `--profile` 描述文件。
`--updater` 会把 OTA 的信任配置写进安装包（需要先设置 `ROVEBAND_FEED_URL`）。安装包可以通过 TestFlight 和 App Store、
Google Play 或你自己的网站分发。

## 复用这套 OTA

漫频的 OTA 流程和收音机无关，其他 NSH 独立应用可以直接拿去用。

| 你想做的 | 参考 |
| --- | --- |
| 生成并认证签名密钥 | `scripts/keys.sh` |
| 把更新信任写进安装包 | `scripts/package.sh`、`scripts/inject-updater.py`、`scripts/env.sh` |
| 构建、签名并发布 OTA | `scripts/release.sh`、`scripts/ota.sh`、`scripts/upload-git.sh` |
| 在 App 里检查、下载、应用更新，并把 404 当作「已是最新」 | `src/store/updates.ts` |
| 按平台告诉用户有新版本 | `src/features/shell/UpdateReady.tsx`（换成你自己的 `Button` 和文案） |
| App 和更新清单共用一份更新说明 | `release-notes.json`、`src/features/pages/Settings.tsx` |

步骤：在 `nsh.json` 里填你的 App ID（它同时决定 `Storage` 的作用域，以后再改会丢掉设备上的数据），复制 `scripts/`（愿意的话
把 `ROVEBAND_*` 变量改个名），跑一次 `scripts/keys.sh`，用 `scripts/package.sh <target> --updater` 打出基线安装包，之后
每次代码改动都用 `scripts/release.sh` 发出去。

**为什么不能在设置里填更新地址。** 安装包只信任打包时写进去的东西：决定它运行什么的是清单公钥和包的根公钥，而不是它从
哪里拉取。运行时填的地址只能指向同一个开发者的另一个镜像，签名还是那几把密钥；fork 的人用自己的密钥、打自己的安装包。
不带 `--updater` 打的包（或者 `nsh run`）根本不检查更新，设置页里也会这样显示。

### 容易踩的坑

- **更新地址或包的根公钥填错，在为时已晚之前不会有任何报错。** 用它们打出的安装包会拒绝或者找不到你的包，直到第一次更新
  才会发现。信任配置装上后就改不了，唯一的办法是重新安装。
- **丢了 `update.secret` 或 `root.secret`，已安装的 App 就再也收不到 OTA。** 它们只接受这些密钥担保的东西，每个用户都得
  装新的安装包。丢了 Android keystore 更糟：新的 APK 没法覆盖安装旧的。发出第一个安装包之前就把密钥备份到安全的地方，并且
  永远不要提交或打印它们。
- **`release.cert` 会过期**，有效期是 `CERT_DAYS`（默认 365 天）。重新运行 `scripts/keys.sh` 续期。
- **安装包和代码包共用一个 NSH 运行时和一个 build 计数。** 锁定 NSH 版本，并且每个 OTA 包的 build 都要高于安装包的。
- **安装包里定下的东西就定死了：** 更新地址、清单公钥、包的根公钥、运行时、原生代码、权限和图标。改其中任何一项都需要新的
  安装包。
- **iOS 没有办法重启 App。** 下载好的包要到下次冷启动才生效；漫频只在退到后台且没在播放时退出（iOS 本来也会结束这样的
  App），并在 App 里告诉用户下次打开就是新版本。

## 配置

| 变量 | 默认值 | 含义 |
| --- | --- | --- |
| `NSH` | `~/.nsh-releases/v0.10.1/nsh/bin/nsh` | nsh 可执行文件（必须是 0.10.1） |
| `ROVEBAND_KEYS` | `~/.config/roveband/keys` | 签名密钥和 Android keystore |
| `ROVEBAND_FEED_URL` | （`--updater` 和发布时必填） | 已安装的 App 轮询的 `latest.json` 地址 |
| `ROVEBAND_PACKAGE_BASE_URL` | （发布时必填） | 代码包目录所在的根地址 |
| `ROVEBAND_PACKAGE_ROOT` | `$ROVEBAND_KEYS/root.pub` | 写进安装包的包根公钥 |
| `ROVEBAND_UPLOAD` | （无） | `release.sh` 用 `$FILE` 和 `$DEST` 执行的复制命令 |
| `ROVEBAND_FEED_REPO` | （无） | `scripts/upload-git.sh` 发布到的本地仓库副本 |
| `DIST` | `./dist` | 构建输出目录 |

## 设计

耗电情况、App 为省电做了什么，以及真机实测数据，见 [docs/performance.md](docs/performance.md)（英文）。

界面的方向是「环球调谐器」：深墨青色的仪器面板、低饱和度的地球、琥珀色标出正在调谐的目标、细刻度和等宽坐标。色板、组件、
动效清单和收尾检查清单都在 [DESIGN.md](DESIGN.md)（英文）。

## 原生模块

NSH 0.10.1 的 `AudioPlayer` 负责播放音频流，但不管它周边的平台能力（它的设计文档把后台播放和 Now Playing 列为暂不支持），
所以 App 自带了 `ext/roveband-media`，一个从 `roveband-media` 导入的 Rust nshm：

- **iOS / macOS**（`src/apple.rs`）：`playback` 音频会话和 `UIBackgroundModes = audio`（在这个 crate 的 `Cargo.toml` 里
  声明）、`AVAudioSession` 的打断和线路变化通知、带电台封面的 `MPNowPlayingInfoCenter` 和 `MPRemoteCommandCenter`；iOS 上
  还有大致位置（Core Location）和为更新退出。
- **实时活动**（iOS 16.2+）：ActivityKit 只有 Swift 接口，所以 `swift/` 由 crate 的 `build.rs` 编成静态库，负责开始、更新和
  结束实时活动；画它的 Widget 扩展在 `ios/RovebandActivity`（由 `scripts/build-activity.sh` 编译，经 `nsh.json` 的
  `ios.extensions` 打进安装包）。两边编译同一个 `RovebandActivityAttributes.swift`。
- **Android**（`src/android.rs` 和 `android/src/…/PlaybackService.java`）：`mediaPlayback` 类型的前台服务，带
  `MediaSession` 通知和电台封面；通知按钮和「音频将变嘈杂」（拔耳机）通过 JNI 传回来；还有粗略定位权限和最近一次的位置。NSH 不编译 Java：改了 Java 之后运行
  `ext/roveband-media/android/build.sh`，并提交生成的 jar。

`src/store/media.ts` 用动态 `import()` 加载它，所以 OTA 包在没有这个模块的旧安装包上照样能跑：那里 import 会失败，App 只在
前台播放。行为遵循各平台的规范，也和 react-native-track-player、audio_service、Transistor 的做法一致：只有系统标记为可以
恢复时才在打断后恢复，不从其他 App 手里抢回音频，输出设备断开时暂停。

## 已知限制

- 后台播放需要带 `ext/roveband-media` 的安装包（从 1.1.17 的原生构建开始）；更早的安装包只能前台播放。Android 后台服务已在
  Android 15 模拟器上验证（前台服务、在后台持续播放一分钟、媒体会话控制）；拔耳机和来电还需要真机验证。
- 原生功能随安装包而不是 OTA 包到达：实时活动需要 1.1.23 的安装包和 iOS 16.2；macOS 的「正在播放」封面和 Android 为更新
  退出需要 1.1.21；定位和 iOS 为更新退出需要 1.1.20。更早的安装包会跳过它们。
- 只提供 MP3 或 AAC 编码的 HTTPS 流。来自 Radio Browser 的电台，国家名是英文。
- `scripts/package.sh` 给 macOS 用临时签名；分发版本请传入你自己的证书和描述文件。

## 参与贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md)（英文）。简单说：在 `main` 上开发，保持 `nsh check` 和 `nsh test` 通过，commit
信息用英文，用 `scripts/release.sh` 发布。改动记录在 [CHANGELOG.md](CHANGELOG.md)。

## 致谢

- 地图数据：[Natural Earth](https://www.naturalearthdata.com/)（公共领域）。
- 电台目录：[Radio Browser](https://www.radio-browser.info/)，一个社区维护的开放目录。音频流归各电台所有。
- 天气和当地时间：[Open-Meteo](https://open-meteo.com/)（CC BY 4.0）。
- 频谱解码移植自 [minimp3](https://github.com/lieff/minimp3)（CC0）；太阳位置算法参考
  [leaflet-terminator](https://github.com/mapbox/leaflet-terminator)（ISC）。详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 基于 [NSH](https://nsh.dev) 构建。

## 许可证

[Apache License 2.0](LICENSE)。电台的音频流、名称和目录数据归各自的所有者。
