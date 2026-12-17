Vue 组件规范（本项目 UI 层）

一、目录
src/renderer/src/components/       通用业务无关（Icon.vue、icons.ts）
src/renderer/src/components/ui/    设计系统组件（AppButton/AppBadge/AppSwitch/AppPanel/AppDialog/AppTooltip）

二、硬规则
1. 颜色只用 style.css 里的语义变量（--bg/--panel/--elev/--hover/--line/--text/--text-2/--text-3/--brass/--ok/--warn/--danger/--info），禁止在组件里写死色值。
2. 圆角只允许 4~7px（控件 4~6，面板/卡片/弹层 7）；胶囊 999px 只留给开关滑轨和滚动条。
3. 图标一律用 <Icon name="..." />，禁止 emoji 当功能图标；图标尺寸 14~20。
4. 每个可点击元素必须有 hover 反馈；异步按钮必须绑 loading；危险操作必须有二次确认。
5. 纯图标按钮必须给 title 或包一层 AppTooltip，说明它干什么。
6. 开关状态不能只靠颜色表达，必须有 ON/OFF 文字（AppSwitch 已内置）。
7. 组件只做展示与交互封装，不碰业务逻辑（安装/卸载/加载顺序/路径解析都在 main 与 App.vue 里）。

三、各组件的用法要点
AppButton   变体 default/primary/secondary/ghost/text/danger；尺寸 xs26/sm30/md34。原来写 size="tiny" 的地方用默认 xs。
AppBadge    tone 取 neutral/ok/warn/err/info，与 .badge 系列样式一一对应。
AppSwitch   自带 ON/OFF 文字，v-model:value 双向绑定，disabled 时文字变灰。
AppPanel    面板壳：title/desc 插槽 + 右上 actions 插槽 + 内容；用于有标题的分组容器。
AppDialog   弹窗外壳：title/sub + 默认插槽正文 + footer 插槽按钮；默认按钮右对齐，取消在左主操作在右；支持 ESC 关闭。
AppTooltip  包一层 n-tooltip，用于纯图标按钮和截断文本的完整内容提示。