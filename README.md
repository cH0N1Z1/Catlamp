# 灯下小屋 · 3D 像素自习室

旋转、缩放五间 3D 像素小屋，和一只手绘青柠猫一起自习。打开就能用，无需注册。

第一次改项目请看 [新手指南](./新手指南.md)。双击 **打开小屋.cmd** 即可启动或访问本机小屋。

## 自己布置和串门

- 进入「布置」后拖动家具，按 Q / E 旋转，点「复制」再点空地放同款，每个房间最多 40 件。移动时按 0.25 单位吸附，支持墙纸和地板切换、收起、撤销、还原默认、取消和保存。五套主题各自保存，建房时把已保存的布局和装饰一起发给访客。
- 自己做的普通静态 GLB 放进 `public/models/`，刷新页面即可选择。模型名、尺寸、双击提示和预设标签可在 `public/settings.mjs` 修改。模型尺寸与布局验证由前后端共用，改完尺寸或默认布局需重启服务。
- 打开「一起自习 → 公开我的小屋」，填昵称、房名，选保存的布置，添加最多五个标签。访客在「串门」里按标签筛选，可手动或随机加入。建房只发送家具编号、位置与朝向，模型由服务端目录提供。
- 太阳、月亮、窗景和室内光影按本机时间变化。默认 06:00 日出、18:00 日落。手动双击灯可开关。
- 公开的是建房时的布局。当前没有实时共同装修、账号或永久托管，打牌类标签只用于匹配。

## 开始自习

- **左上角**点「开始专注」启动 25 分钟倒计时。点时间可切换 25 或 50 分钟、自定 1–180 分钟，或选择 5 分钟休息。可暂停、继续或重置。完成后手动开始下一轮。
- **今日记录**按本地完成日期统计整轮专注，显示分钟数、轮数和完成时间。暂停时间、放弃的轮次、休息都不计入。记录留在当前浏览器的 localStorage，页面刷新从 sessionStorage 恢复倒计时，关闭标签页后不保证恢复。
- **右上角**点「一起自习」，输入昵称，选主题建房或加入开放小屋。每屋上限 12 人（足够 8 人同时测试），共享主题、布置、成员列表、在线与专注状态、聊天。同房能看到其他人的小绿猫：移动、坐下、上床睡觉、钻纸箱、台灯与纸箱盖等互动实时同步；点别人的猫可看昵称和专注状态，聊天时消息会从发送者猫头顶冒出气泡。每个人只操控自己那一只猫。
- **账号**：在「一起自习」面板顶部可以注册 / 登录账号（用户名 2–16 位字母数字下划线中文，密码至少 6 位，昵称可选）。登录后进入房间会用账号昵称并锁定昵称输入框，登录状态保存在当前浏览器（30 天有效），可随时退出；不登录仍可用游客昵称直接进房。账号存在服务器的 `data/users.json`（密码为 scrypt 加盐哈希），服务器重启不丢；`data/` 不纳入 git，换机器部署时记得单独备份。
- **离房**不会中断自己的计时。短暂断线可重连，服务器保留座位约 8 秒。聊天每条最多 120 字，保留最近 100 条。空房删除。服务优雅重启（部署/热更新）时房间、聊天、播放队列、电视放映单会以快照恢复（见「怎么维护 · 热更新」）；进程崩溃或强杀重启后房间和聊天清空。房间对可访问本服务的人开放。
- **本机试用多人**打开两个独立标签页，第一个创建，第二个输入另一昵称后在列表中加入。点刷新更新列表。两个标签页独立计时，同一浏览器共享今日记录。

## 现在能做什么

- **五个不一样的小盒子房间**（单人时用 `1–5` 或点底部圆点切换，支持 `?theme=`）：
  - `rain` 薄荷听雨：原版布局——床、书桌、圆凳、绿植、纸箱；左墙是雨窗。
  - `lamp` 奶油夜灯：没有床；左后方书桌，右后方书架，中间有扶手椅和茶几，左前方纸箱；暖色灯串。
  - `stars` 雾蓝星夜：没有床和书桌；扶手椅 + 茶几 + 落地灯 + 望远镜 + 后排书架 + 两个坐垫，纸箱在右前方；后墙是星空大窗。
  - `morning` 蜜桃清晨：书桌转 90° 靠左窗，床在右后方，前面有茶几和坐垫，纸箱在前中；墙上挂着太阳画。
  - `shelf` 燕麦小屋：两面墙都靠书架（后墙 + 左墙），中间是扶手椅、茶几和落地灯，右前方纸箱。
  - 每间房的壁纸（点/条纹/星星/太阳/木板）、窗户默认所在墙和大小、壁饰图案、串灯位置与灯色也都不一样；窗户现在是可以自己挪动、复制、回收的家具（见下）。
- **多人联机同步**：`public/peers.js` 为同房其他成员各渲染一只青柠猫，按真实时间插值移动并同步姿态、朝向、隐藏状态；本地每 100ms 上报一次 `presence`（状态变化即时上报，前端 70ms 合并），家具互动走 `interact` 事件与房间共享状态，新进房可立刻看到当前所有人的猫和已开关的灯/纸箱。同步与插值由定时器驱动，切到后台标签页也不会停摆。
- **房间唱片机（VRChat 风格共享播放器）**：每个主题房间右前方摆着一台唱片机。**单击**它打开面板，**双击**它播放或暂停（播放时黑胶会转）。面板里有：显示当前歌名/点播人/状态（播放中、缓冲中、已暂停、无法播放）的转盘卡、**可拖动进度条**（当前时间/总时长）、上一首/播放暂停/下一首、**列表循环 🔁 / 单曲循环 🔂**、**本机音量滑块与静音**（只影响自己，存在本地）、共享**播放队列**（最多 30 首，点歌名切歌、× 移除）以及「加入队列」和「加入并播放」。支持粘贴 http(s) 音频直链（mp3 / m4a / ogg / wav / flac）、网易云歌曲链接或网易云 iframe 插件代码（自动取歌 id 转外链）。播放、暂停、跳转进度、切歌、循环模式和队列都会实时同步给同房所有人，新进房自动跟上进度；一首播完按循环模式切下一首或重播。浏览器拦截自动播放时按钮会变成「点击收听」。也可以把 mp3 放进 `public/music/` 用 `http://你的地址/music/xxx.mp3` 分享。网易云只有能免费播放的歌曲外链有效，VIP/付费或版权受限会提示「无法播放」。
- **电视机（B 站视频放映机）**：每个主题房间的空白墙面上挂着一块 16:9 的**无边大屏**（4.6 × 2.59，约一张半床宽），只有极细的深色边框、隐藏挂架和一条贴墙小音箱，不占地面、猫可以从下面走过；按主题挂在最空的一面墙（rain / morning 在后墙，lamp / stars / shelf 在左墙），与挂画、窗户、串灯错开。电视、唱片机、窗户都是普通可布置家具：可拖动、复制、回收、重新从目录添加，电视和窗户贴墙滑动，保存后实时同步给同房所有人。待机时是一块深色玻璃屏（中间有个小像素电视图标），**播放时视频直接铺满这块墙面屏幕**，跟着镜头透视倾斜，从背后看自动隐藏；暂停时显示像素暂停符号。**单击**大屏打开面板，**双击**它播放或暂停。面板里有：当前视频标题/点播人/状态、**进度条**（按房间时钟估算，可拖动让所有人一起跳转；时长来自 B 站公开接口）、⏮ / 播放暂停 / ⏭、**⛶ 放大观看**（放大到屏幕中央的电影模式，此时可直接点 B 站播放器操作；也可滚轮拉近看大屏），以及共享**放映单**（最多 30 个视频，点标题播放、× 移除）和「加入放映单 / 加入并播放」。支持粘贴 `bilibili.com/video/BV…` 链接、`b23.tv` 短链、B 站 iframe 嵌入代码、直接填 `BV号`，也支持 `.mp4 / .webm / .ogg / .m4v / .mov` 公开直链（VRChat 那种直接给浏览器播 URL 的方式；服务端只存地址，不代转流量，拒绝内网地址）；直链走原生 `<video>`，没有 B 站高清引导、起播快、进度按房间时钟精确对齐。B 站视频加入时自动从公开接口取标题与时长（取不到就用占位标题，仍可播放）。画面是投影在 3D 大屏四角上的播放器，在房间里也能清楚看到；想更大就点 ⛶ 或拉近镜头。同步机制：服务端播放中每 5 秒广播带 `serverNow` 的房间时钟，客户端据此校准本地时钟偏移；纯时钟广播只更新进度条，**绝不重载播放器**，B 站 iframe 只在切歌/暂停恢复/拖动进度/解锁自动播放时重载，不会周期性地暂停重播；直链每 0.5 秒按房间时钟对齐 `currentTime`（带起播延迟偏置与冷却，真实跳转强制生效）。播放、暂停、切换、进度实时同步给同房所有人，新进房自动按当前进度打开；播放中可按片长自动接下一个。桌面/移动端若浏览器拦截有声自动播放，屏上会出现 ▶ 轻触提示，点一下即带手势解锁。VIP、付费或仅限 App 的 B 站视频可能无法播放（B 站嵌入播放器的限制）。
- **像素烟花（空天空里放）**：房间四周的空天空会放像素烟花（`public/fireworks.js` 的独立低分辨率画布，锯齿像素块 + 短拖尾）。烟花位置按小屋的屏幕轮廓（凸包）动态避让，只落在屋顶上方、左右和下方的空天空里，不会盖住房间、按钮或打开的面板。形状有：经典球形、圆环、双环、垂柳、爱心、**青柠猫爪**、以及由像素点阵组成的**年份数字**（如 `2027`）。**触发方式**：右上角像素烟花按钮、键盘 `F`、或者直接点击房间外的空白天空；在房间里放烟花会把形状和相对位置同步给同房其他人（同一轮烟花大家一起看）。**元旦氛围**：12 月 31 日晚到 1 月 1 日打开小屋会自动在空天空放烟花（本地氛围，不进房也会放；系统开启「减少动态效果」时自动停掉），第一次打开先放一个年份数字 + 圆环 + 球形。
- **3D 旋转观察**：three.js 在浏览器里实时建模；全屏画布，计时和同房面板可收起。拖动旋转、滚轮或双指缩放、`R` 重置视角、`H` 隐藏提示。几何体按设备分辨率渲染并开启抗锯齿（DPR 上限 2），像素纹理仍保持 NearestFilter，旋转时边缘不再锯齿、不再发糊。
- **手绘青柠猫 & 操控**：`WASD` 直接操控走路（相对镜头方向），家具按可见轮廓做碰撞体积，会沿边滑动、走不进家具里。`空格` 蹦上最近能跳到的家具（床/书桌椅/坐垫），落在靠你最近的家具顶面位置；**在家具顶面也能用 WASD 自由走动**（不会锁死在固定点），走到有地面的一侧边缘会自动跳下地面，面朝墙或床头则停在边缘；站在家具上按 `空格` 也会跳回地面，附近没家具时原地蹦一下。也可点地板或地毯寻路，点书桌、茶几、床、扶手椅、圆凳、坐垫可跳上去。点猫冒出昵称，双击跳一下。左下角有一排像素**动作按钮**：站立 / 坐下 / 趴着 / 睡觉 / 跳（再点一次已选的按钮恢复自动）。平时会一直醒着站着，**长时间不动**（约 60 秒趴下、90 秒睡着；在床上更快）才自动揣手睡觉；睡姿时头顶会飘出大小不一的像素 `Zzz`，坐着/趴着姿势改变时尺寸不变。`Q` / `E` 或方向键转视角，`R` 重置视角，`H` 隐藏提示。
- **避障与碰撞**：`public/navigation.mjs` 用旋转 OBB / 圆形体积对全屋家具做寻路与逐帧碰撞；`CAT_RADIUS = 0.56` 贴合猫纸片身体宽度。`FURNITURE_FOOTPRINTS` 按建模实测定义每件家具的主体积、`topY`（实体高度）和 `parts`（床头板、扶手椅靠背与扶手、桌上书堆/台灯、茶几书本/杯子），因此不会从侧面或空中穿进家具；挂壁电视与窗户不占地。顶面可行走区域在 `FURNITURE_TOP_AREAS`；跳跃落地、走下边缘和嵌入恢复都会把猫推出所有实体，`peers.js` 也会把远程猫的显示位置修正到实体外；`room-plan.mjs` 的摆放校验与碰撞共用同一份 footprints。
- **像素特效**（`public/effects.js`）：唱片机播放时从唱片机上方冒出大小不一、颜色各异的像素音符（♪ ♫ ♬ ♩ ♭ ♯，带描边），暂停/无法播放时停止冒新音符；小猫睡着时头顶飘出大大小小的像素 `Zzz` 并逐渐变大消失。
- **小而少的文字 UI**：左上角只保留像素时钟、`25:00` 倒计时、`✦ 0` 今日分钟数与像素播放/暂停图标按钮（文字标签只留在无障碍 `aria-label`/`title` 与打开的面板里）；右上角三个图标（布置、一起自习、放烟花）不再显示文字；底部配色点改成像素方块，左下角是像素小猫动作栏。测试用 `tools/effects_shot.js` 可截 `shots/effects-notes.png`、`shots/effects-zzz.png`。
- **纸箱与灯** 单击纸箱开合，双击进出。藏起来后直接点地面也能出箱。双击台灯或落地灯切换灯光，多件同款也能分别操作。平时按 Q / E 转视角。
- **窗户也是家具**：带像素天空、窗帘、窗帘杆和窗格的窗户由 `public/furniture.js` 建模，默认位置见 `public/layouts.mjs` 的 `WINDOW_SPECS`。所有窗户共用实时昼夜天空贴图；在布置模式里可沿墙滑动、复制、回收或重新添加，老存档会自动补回默认窗户一次。
- **视频图层遮挡（前景 WebGL 层）**：B 站 iframe 属于独立的 DOM 合成层，无法直接参与 WebGL 深度测试。做法是 `#tv-clip` 用 `clip-path` 把视频锁在投影四角内，再叠一层透明 WebGL 画布 `#fg`（`z-index:5`，位于 iframe 之上）：按电视玻璃的世界坐标建立裁剪平面，只重画相机侧（电视前方）的 3D 几何——墙角木边、窗帘、家具、小猫都会逐像素盖住视频，任何旋转视角都不会「穿模」。两个 WebGL 上下文各自持有阴影贴图，渲染时交换 `light.shadow.map` 避免跨上下文纹理冲突；放大观看时停用前景层。
- **场景与家具分开**：`public/scene.js` 负责房间外壳（地板、墙、壁纸、挂画、串灯、灯光、相机和点击/走路调度）与前景遮挡层；`public/furniture.js` 负责内置家具（含电视、唱片机、窗户）建模、障碍、可坐表面和纸箱铰链。改一间房的家具摆放，改 `public/layouts.mjs` 的 `FURNITURE_LAYOUTS` 即可。

## 跑起来

运行服务需要 Node.js 18+，无头浏览器测试建议使用 Node.js 24（本机 v24.21.0）。**零 npm 依赖，不用 `npm install`**。

```powershell
cd D:\虫的项目\CatLamp
npm start
```

打开 <http://127.0.0.1:5181>（根路径就是 3D 小屋）。

想用局域网给同一 Wi-Fi 下的设备看：

```powershell
$env:HOST='0.0.0.0'; $env:PORT='5181'; npm start
```

然后用本机局域网 IP 访问（Windows 防火墙要放行端口）。默认只监听 `127.0.0.1`。

> 5181 可能已有后台进程在跑；改完服务端代码或重启前，先结束占用 5181 的旧进程。

## 验证

```powershell
cd D:\虫的项目\CatLamp
npm test                                  # 服务端接口 + SSE 流程
node tools/scene_check.js http://127.0.0.1:5181   # 3D 场景、房间差异、点击、纸箱、台灯、旋转、缩放、手机
node tools/hot_check.js                            # 真实模拟热更新：在线页面静默刷新并回到原房间/原位置（自带临时服务 5202）
node tools/window_fg_check.js                      # 窗户家具与前景 WebGL 遮挡层（自带临时服务 5196）
node tools/layer_furniture_check.js                # 地面图层与电视/唱片机回收重放（自带临时服务 5197）
node tools/video_sync_check.js                     # 电视同步与 mp4 直链端到端检查（自带临时服务 5201）
node tools/collision_check.js                      # 全屋家具碰撞体积、旋转 OBB、跳跃落地与嵌入恢复（自带临时服务 5194）
node tools/themes_shot.js http://127.0.0.1:5181  # 拍五套主题默认视角截图
node tools/animals_shot.js http://127.0.0.1:5181 # 拍青柠猫近景
node tools/effects_shot.js http://127.0.0.1:5181 # 拍唱片机音符与睡觉 Zzz 特效
```

- `tools/scene_check.js` 用临时 Edge/Chrome 配置检查渲染、五个主题的路线、床边间距、走路和跳跃、进出箱、台灯、镜头、390px 手机布局，随后调用 `tools/study_check.js` 在两个页面检查建房、状态、聊天、刷新恢复、跨日与离房。脚本在被测服务上创建短暂测试房间，建议对本地开发服务运行。
- `node tools/scene_check.js http://127.0.0.1:5181 --study-only` 单独检查自习流程。
- `shots/` 保存检查截图，包括 `scene-cat-bedside.png`、`study-mobile.png` 和 `chat-mobile.png`。

## 结构

```
CatLamp/
├─ public/                  # 浏览器前端（原生 ES Module，无构建步骤）
│  ├─ scene.html            # 3D 主页面（根路径 / 返回它）
│  ├─ scene.css             # 全屏 canvas + 底部圆点 + 提示
│  ├─ scene.js              # 主题、房间外壳、纹理、灯光、相机、点选/走路/纸箱调度
│  ├─ study.js              # 专注、休息和本地今日记录
│  ├─ lobby.js              # 建房、加入、成员状态、聊天与重连
│  ├─ navigation.mjs        # 旋转 OBB/圆形碰撞、地面寻路、空中侧面与嵌入推出
│  ├─ settings.mjs          # 模型、标签、日出和日落
│  ├─ layouts.mjs           # 五套默认布局、占地和可坐表面
│  ├─ room-plan.mjs         # 前后端共用的清单、验证和组合家具
│  ├─ editor.js             # 拖动、复制、旋转、撤销与保存
│  ├─ placement.js          # 网格、家具缩放和转动过渡
│  ├─ finishes.mjs          # 墙纸和地板目录及存档校验
│  ├─ catFrames.js          # 绿猫像素画与 6 种动作
│  ├─ models/               # 自己提供的 GLB 和薄荷茶车示例
│  ├─ models.js             # 加载、贴地及缩放
│  ├─ daylight.js           # 本机时间、天空、昼夜光照
│  ├─ furniture.js          # 家具建模/障碍/纸箱铰链/台灯/电视/唱片机/窗户
│  ├─ paperAnimals.js       # 纸片小动物：选择、走路、冻结、隐藏、拾取
│  ├─ peers.js              # 同房其他成员的小绿猫：同步、插值、昵称状态卡、聊天气泡
│  ├─ effects.js            # 像素特效：唱片机冒音符、睡觉冒 Zzz
│  ├─ music.js              # 房间播放器：共享播放列表、点歌/切歌/删除、同步播放进度
│  ├─ tv.js                 # 房间电视机：B 站/直链放映单、房间时钟同步、画面投影到 3D 电视屏幕
│  ├─ fireworks.js          # 像素烟花：在房间周围的空天空里放烟花，形状同步给同房
│  ├─ auth.js               # 账号界面：注册 / 登录 / 退出，token 存在 localStorage
│  └─ vendor/               # three.js 本地文件（three.module.js / three.core.js / 许可证）
├─ server/
│  ├─ server.js             # 零依赖 Node：静态资源 + JSON/SSE 接口
│  └─ test.js               # 接口/SSE 测试（npm test）
├─ tools/
│  ├─ scene_check.js        # 无头浏览器 3D 全流程检查
│  ├─ room_check.js         # 本机昼夜、家具布置和模型互动
│  ├─ study_check.js        # 双页面自习与房间检查
│  ├─ hot_check.js          # 热更新端到端检查：改资源 + 优雅重启后页面静默回位
│  ├─ layer_furniture_check.js # 地面图层与电视/唱片机回收重放
│  ├─ video_sync_check.js   # 电视房间时钟同步、时钟偏差校准与 mp4 直链播放
│  ├─ collision_check.js    # 全屋碰撞体积、旋转 OBB 与跳跃落地检查
│  ├─ window_fg_check.js    # 窗户家具与前景 WebGL 遮挡层
│  ├─ themes_shot.js        # 五套主题默认视角截图
│  ├─ animals_shot.js       # 小动物近景截图
│  ├─ effects_shot.js       # 音符与 Zzz 特效截图
│  ├─ make_* / asf/ ...     # 旧 2D/美术管线脚本与素材工具（保留）
│  └─ ...
├─ _archive/
│  ├─ retired-characters/   # 已下线的旧角色素材与历史截图
│  ├─ 2d-site/              # 旧 2D 大厅+房间页面、样式、工具（已下线）
│  └─ voxel/                # 旧堆叠体素小动物模块（已从线上移除）
├─ art/                     # 绿猫原稿与旧版美术参考，当前动画由 catFrames.js 绘制
├─ shots/                   # 检查截图
├─ package.json             # start / test / check:scene / check:animals
└─ README.md
```

## 怎么维护

这个项目没有构建步骤：前端是原生 ES Module，改完 `public/` 里的文件，刷新浏览器就能看到。服务端负责静态文件、房间、聊天和状态广播，改了 `server/server.js` 才需要重启。

- **运行 / 重启**：`cd D:\虫的项目\CatLamp` → `npm start`；如果 5181 被旧进程占着，先结束占用 5181 的 node 进程再启动。
- **热更新（静默、不断线）**：收到 `SIGTERM / SIGINT`（`systemctl restart catlamp`、Ctrl+C）时，旧进程会把全部房间状态同步写入 `data/live-state.json`（成员、座位、猫的位置姿态 presence、聊天、自定义房间、播放队列/进度/循环、电视放映单/进度、专注倒计时、互动状态），每 4 秒也会周期性快照一次兜底崩溃；新进程启动时读回（30 分钟内有效、读后删除）。浏览器里的 EventSource 约 1.5 秒后自动重连回原座位，短断线不显示任何提示（超过 5 秒才在人数处显示「重连中」）。若新进程的 `public/` 资源指纹（`/api/version`）变化，页面会在 SSE 重连拿到 `state.version` 后**自动静默刷新一次**（`sessionStorage` 记录已刷新版本防循环），刷新后凭本地会话 `POST /api/resume` 回到原房间；所以线上更新只需 `git pull && systemctl restart catlamp`，玩家不会被踢下线、音乐不断、聊天/队列/猫的位置都在。
- **离开后也能回位（幽灵座位）**：玩家因断线超时/更新/关标签页被移出时，服务器保留其「幽灵记录」30 分钟（含令牌、座位、猫位置、该房间的聊天与歌单）；页面重开时凭浏览器本地保存的会话自动 `POST /api/resume` 恢复原房间、原座位和猫的位置（空房解散了也会重建），无需手动重新加入。主动点「离开」或被同浏览器新标签顶替不保留幽灵。老玩家真被彻底清掉（超过 30 分钟或换了浏览器）就只能重新进房。`data/` 仍不进 git，换机器备份即可。
- **改房间家具摆放**：编辑 `public/layouts.mjs` 顶部的 `FURNITURE_LAYOUTS`（每项有 `x/z/ry/approach`，`approach` 是走到家具旁边的局部偏移）。`type` 决定用哪个建模函数。
- **家具落点** 在 public/layouts.mjs 的 FURNITURE_SURFACES 设置局部坐标，y 对应承托面高度，角色始终保持原尺寸。
- **碰撞体积** 在 public/layouts.mjs 的 `FURNITURE_FOOTPRINTS` 按建模尺寸定义每件家具的主体积、`topY`（实体高度）与 `parts`（靠背/扶手/桌面摆件）；`FURNITURE_TOP_AREAS` 定义可行走的顶面区域。`public/navigation.mjs` 负责旋转 OBB、线段寻路、空中侧面阻挡与嵌入推出；`room-plan.mjs` 的摆放校验与它共用同一份 footprints。改建模尺寸时三处一起核对。
- **配色与壁纸** 默认房间用 public/scene.js 的 THEMES。装修选项和颜色在 public/finishes.mjs。改动英文编号会影响存档和联机，改完重启服务。
- **绿猫动画** 在 public/catFrames.js 改像素和姿势。public/paperAnimals.js 控制帧切换、受光和行走。修改尺寸时要一起核对 public/navigation.mjs 的 CAT_RADIUS。
- **点击与跳跃** 在 public/scene.js 查找 handleTapAt、schedule、perform 和 arc。纸箱铰链和台灯在 public/furniture.js。
- **多人同步** 本地状态在 scene.js 的 reportSelf 汇总并经 lobby.js 的 reportPresence 上报；同房其他猫由 public/peers.js 渲染、插值、显示昵称状态卡和头顶气泡。改 presence 字段需同步核对 server/server.js 的 sanitizePresence。
- **底部操作提示**：现在默认不显示。想改文案就编辑 `public/scene.html` 里的 `<div class="hint" id="hint">` 直接写文字（写空即隐藏）；它同时兼作临时提示条（如「钻进纸箱里啦」），完全删掉元素也可以，`showHint` 会安全跳过。
- **播放器** 逻辑在 `public/music.js`，界面在 `public/scene.html` 的 `#music`；唱片机家具：建模在 `public/furniture.js` 的 `recordPlayer`、各主题位置在 `public/layouts.mjs`、黑胶旋转由 `updatePlayer` 驱动；服务端播放列表在 `server/server.js` 的 `room.music`，改字段时同步核对 `publicMusic` 与 `normalizeMusicUrl`。唱片机是可拖动、旋转、复制、回收和重新放置的普通家具，位于 `room-plan.mjs` 的 `catalog`。
- **电视机** 逻辑在 `public/tv.js`，界面在 `public/scene.html` 的 `#video`，屏幕叠加层是 `#tv-screen`（`#tv-frame` iframe 与 `#tv-native` video 互斥，用投影矩阵贴在 3D 屏幕四角上；`scene.js` 的 `updateTvScreen` 负责投影和朝向判断）；服务端 `publicVideo` 带 `serverNow`，播放中每 5 秒由 `videoClock` 广播，客户端据此计算 `clockOffset`；`apply()` 识别纯时钟快照后只刷新进度条，不对 iframe 做周期重载，仅在真实状态变化时调用 `loadFrame`，直链走 `syncNative` 的受控 `currentTime` 对齐。挂壁大屏建模在 `public/furniture.js` 的 `tv`（4.6×2.5875，中心高 4.1；改尺寸要同步改 `screenRigs` 与 `room-plan.mjs` 的 `fit.tv`）、各主题位置在 `public/layouts.mjs`（后墙 ry=0、左墙 ry=π/2；`validatePlan` 让电视不参与地面碰撞检查），屏幕四角由 `furniture.getScreenCorners("tv")` 提供；服务端放映单在 `server/server.js` 的 `room.video`，改字段时同步核对 `publicVideo`、`bilibiliIds`、`directMediaUrl`、`normalizeVideoInput` 与 `fetchBilibiliMeta`。电视机同样是可贴墙拖动、复制、回收和重新放置的普通家具。
- **烟花** 在 `public/fireworks.js`：低分辨率 `#fx-canvas`（z-index 3，位于场景之上、电视屏幕与 HUD 之下）+ `requestAnimationFrame` 粒子循环；可选位置靠 `scene.js` 的 `roomScreenHull()`（把小屋关键 3D 角点投影后求凸包）和 DOM 界面矩形共同避让。形状列表在 `FIREWORK_KINDS`，新形状同时要在 `server/server.js` 的 `FIREWORK_KINDS` 和 `EXTENTS` 里登记。手动放烟花走 `/api/act` 的 `firework` 与 SSE `firework`；元旦自动氛围只在本地播放、不广播；按 `prefers-reduced-motion` 自动关闭。
- **加新检查**：改 `tools/scene_check.js`，用 `window.__scene` 的 debug 接口（`getAnimals / getInteraction / selectAnimal / moveAnimal / surfaceScreenPoint / furnitureScreenPoint / floorScreenPoint` 等）。改完必须跑上面「验证」里的命令。
- **不要碰 9333 端口**：检查脚本用 9334+ 的独立 profile；用户自己的浏览器调试端口是 9333。

## 美术与出处

- 内置房间和家具使用 Three.js 几何体与 Canvas 纹理。薄荷茶车是项目内生成的示例 GLB。加载器 GLTFLoader、BufferGeometryUtils、SkeletonUtils 来自 three@0.188.0，使用本地导入路径，许可证在 public/vendor/three-LICENSE.txt。
- 小猫是用户自己画的 34×31 像素画（去灰格底 + 由四条脚生成 4 帧走路：`art/animals/custom/cat_user_walk.png`，源图 `cat_user_1x.png`），线上文件在 `art/animals/cat_user_walk.png`。
- 之前用 AI 出的房间图、代码自绘的 2D 房间图都已下线，备份在 `art/archive/` 和 `art/rooms/` 等目录，只作历史参考。

## 服务端说明

- 默认 `HOST=127.0.0.1`、`PORT=5181`，可用环境变量覆盖。
- `GET /api/models`、`GET /healthz`、`GET /api/lobby`、`GET /api/stream`、`POST /api/enter`、`POST /api/act`；账号接口 `POST /api/register`、`POST /api/login`、`POST /api/logout`、`GET /api/me`（Bearer token 或 `?token=`），`/api/enter` 带 `token` 时使用账号昵称；`POST /api/resume`（roomId + pid + token）静默回到原座位；`GET /api/version` 返回前端资源指纹；设置 `CATLAMP_ADMIN_TOKEN` 后 `POST /api/admin/shutdown`（请求头 `x-admin-token`）可优雅停止（未设置时为 404）。账号与会话存放在 `data/`（可用环境变量 `CATLAMP_DATA` 指定目录），首次启动自动创建，重启保留；`/api/act` 支持 `chat`、`move`、`cover`、`focus`、`presence`（猫的位置/姿态/朝向/专注剩余）、`interact`（lamp / box / hop）、`music`（add / play / pause / seek / next / prev / repeat / remove / clear）、`video`（add / play / pause / seek / next / prev / remove / clear）、`firework`（kind / seed / x / y，只转发给同房其他人，140ms 内连点会被静默节流）与 `leave`。SSE 除 `state`/`room`/`chat`/`bye` 外还有 `presence`、`interact`、`music`、`video` 和 `firework`。容量：每间 12 人（足够 8 人同时测试）、最多 80 间、全局 300 人。
- 服务端优雅重启会从 `data/live-state.json` 恢复房间和聊天（崩溃、强杀不保留）；账号与会话在 `data/users.json`、`data/sessions.json`，重启始终保留。本机今日记录保留。以后要做在线时长、礼物、装扮、跨会话存档，再引入 SQLite。
- 只有青柠猫的原图和行走图通过 /art/ 提供。历史素材不对外提供。
- 目前适合本机或可信局域网使用。没有账号、跨设备记录、私密房间或房主管理功能。浏览器回归检查使用 Chromium 内核，尚未在 Safari、Firefox 和真实手机上验证。
