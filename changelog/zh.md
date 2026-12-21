# DMLogger – zh

## 1.7.1

- Discord Phoenix：已适配 Sunbird 0.8.7 和较新的 Discord 版本，它们把 Sunbird 插件放在新文件夹（Discord-PhoenixData\sunbird）里。安装程序会找到它，把 DMLogger 装进去，并搬过你的日志和设置，也包括 Discord 搁置的文件夹里的。
- 卸载时也会从被搁置的文件夹中删除 DMLogger，Sunbird 不会再把它恢复回来。

## 1.7.0

- 新样式：🎄 圣诞。编辑框里有飘落的雪花、彩灯、拐杖糖边和雪堆，已删除消息的标签戴上雪帽和圣诞老人。动画设为“疯狂”时，彩灯流动、标签摇摆，圣诞老人的雪橇会飞过编辑框。在插件设置的“主题”中选择；关闭动画则保持静止。
- Discord Phoenix 也有了这个样式的颜色。
- 系统开启“减少动态效果”时，所有样式都不再有动画。

## 1.6.3

- Vencord：DMLogger 面板中编辑内容的文字又能看清了 – 新版 Discord 在该窗口中不设置文字颜色，导致显示为黑色。面板和编辑框现在使用 Discord 的文字颜色（包括新名称），并带有浅色备用色。

## 1.6.2

- Discord Phoenix：消息下方的编辑框更接近 Vencord——左侧有竖条，文字为正常颜色，只有改动的词加粗并放在带背景的框里突出显示。（Phoenix 一整行只能用一种颜色，单个词无法单独着色。）
- 网站：样式预览放在选项旁边，滚动时保持可见；点击后立即变化。

## 1.6.1

- Discord Phoenix：Phoenix 无法绘制彩色代码块，所以消息下方的编辑框改为主题颜色的几行（之前用删除色、之后用新增色，改动的词加框）。日志先显示带头像的聊天列表；点开聊天可按“全部 / 已删除 / 已编辑”筛选。右键服务器 → DMLogger → 记录此服务器，与 Vencord 相同。日志、设置和预览支持 12 种语言。显示服务器名称而不是 ID。

## 1.6.0

- Discord Phoenix：DMLogger 重写为 Sunbird 的 wasm 插件。日志现在是真正的页面：头像、彩色的「已删除 / 已编辑」标签、删除的词标红、新增的词标绿、带头像的聊天列表、筛选和搜索。被编辑的消息下方显示与 Vencord 相同的编辑框：「编辑 n · 时间」、之前和之后、标出改动，使用你的主题颜色。按钮图标也换成 Vencord 的。日志和设置保留；Sunbird 会自动更新插件。

## 1.5.7

- 针对 Sunbird 0.8.2 的修复：对于常规 Discord 安装中的 Phoenix，它把插件放在新文件夹（Discord\phoenix\sunbird）中，并丢下旧文件夹。安装程序现在会找到 Sunbird 实际使用的文件夹，把 DMLogger 装到那里，并把 Phoenix 的日志和设置从旧文件夹搬过去。

## 1.5.6

- 修复：当 Sunbird 以 DiscordDevelopment.exe 运行 Discord Phoenix 时，安装程序现在也会将其关闭，因此更新能应用到 Phoenix，Discord 也会带着 Sunbird 插件重新启动。

## 1.5.5

- 安装程序新增“全部更新”：显示 DMLogger 安装在哪里（带 Vencord 的 Discord、带 Sunbird 的 Discord Phoenix）以及版本，并一次性更新所有位置。如果安装程序本身较旧，会先自我更新，新的安装程序会自动继续。

## 1.5.4

- Discord Phoenix：与 Vencord 一样，重启 Discord 后已删除的消息仍会留在聊天中——DMLogger 会把它们放回 Phoenix 加载的历史记录。使用普通 Discord 时被删除的消息也会回来。
- 日志更接近 Vencord 面板：带计数的筛选、按聊天分的按钮、按日期分组并显示已删除 / 已编辑和编辑前 / 编辑后。请再运行一次安装程序（选择 Discord Phoenix）：此版本需要多一项 Sunbird 权限，通过 Sunbird 更新不会自动添加。

## 1.5.3

- Discord Phoenix 现在看起来与 Vencord 插件一致：同样的 6 个主题（作为 DMLogger 提示行的颜色），已删除消息可显示为彩色标签、彩色文字、删除线或淡化，编辑可显示为消息下方的框、文中标记的改动、紧凑模式或仅旧内容，提示文字支持 12 种语言。日志是带筛选（全部、已删除、已编辑）的页面，/dmlog <文字> 可搜索。群组和服务器规则与 Vencord 相同。安装程序还会迁移普通 Discord 中的外观设置。

## 1.5.2

- Discord Phoenix：与普通 Discord 一样，现在默认也会记录你自己的消息。日志按钮从静音旁边移到了消息输入框中、表情按钮左侧。日志为空时会提示如何迁移普通 Discord 的日志。

## 1.5.1

- 安装到 Discord Phoenix 时，现在会迁移普通 Discord 中的日志：在那里记录的已删除和已编辑消息会出现在 Phoenix 的日志中，被编辑的消息在 Phoenix 中也会显示旧内容。再次运行安装程序只会添加新的记录。

## 1.5.0

- 🔥 Discord Phoenix：通过 Sunbird，DMLogger 现在也能在 Discord 新应用中使用。被删除的消息会带着红色“已删除”提示留在聊天中，被编辑的消息下方显示旧内容，静音旁边的按钮可打开日志。默认仅记录私信和群组私信。
- 安装程序会询问安装到哪个 Discord：普通版（Vencord）、Discord Phoenix（Sunbird）或两者。新版本由 Sunbird 自动获取。
- 新下载：dmlogger-sunbird.zip – 仅 Phoenix 插件，可手动添加到 Sunbird（设置 → Sunbird → Plugins → + File）。

## 1.4.0

- 🎨 6 个主题：Discord、赛博（霓虹、故障风）、动漫 UwU（粉彩、闪闪）、终端、蒸汽波和极简——面板也跟着主题变化。
- ✏ 4 种编辑显示：消息下方的框、在消息中（文字里标出改动）、紧凑标签或只显示旧文字。
- 🗑 4 种删除样式：红色标签、红色文字、删除线或变淡。
- ✨ 动画：关闭、轻微或疯狂（每个主题都不同）。全部在插件设置里，带实时预览。

## 1.3.3

- 修复：从 1.3.0 起 Discord 启动时可能卡住（窗口可见但无法点击）。如果遇到过，请运行一次安装器并点击“修复”。

## 1.3.2

- 更新窗口会用你的 Discord 语言显示更新内容。
- 在 Discord 内更新不再需要 git（直接从 Vencord 文件夹读取版本）。
