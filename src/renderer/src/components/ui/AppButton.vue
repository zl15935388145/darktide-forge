<script setup lang="ts">
/**
 * 统一按钮。所有页面都走这个组件，不再直接写 <n-button>。
 *
 * 变体（对应 UX 规范的主次层级）：
 *   default   次要按钮，深灰底细边框 —— 取消、关闭、普通操作
 *   primary   主按钮，铜色 —— 每个弹窗/工具条只放一个
 *   secondary 弱化次要按钮，比 default 更轻 —— 卡片内的附加操作
 *   ghost     无底无边，hover 才浮出 —— 表格行内小按钮
 *   text      纯文字按钮 —— 文字链式操作
 *   danger    危险操作，赤红 —— 卸载、删除、清空（必须配二次确认）
 *   warn/ok/info 状态类按钮，少量使用
 *
 * 尺寸：xs=26（表格/行内，默认）、sm=30（工具栏）、md=34（常规）、lg=38（大号）
 *
 * 其余属性（disabled/loading/title/data-* /@click）全部透传给 naive 的 n-button，
 * 所以从 <n-button> 换过来只需要改标签名和 type→variant、去掉 size="tiny"。
 */
import { computed } from 'vue';
import { NButton } from 'naive-ui';

type Variant = 'default' | 'primary' | 'secondary' | 'ghost' | 'text' | 'danger' | 'warn' | 'ok' | 'info';
type Size = 'xs' | 'sm' | 'md' | 'lg';

const props = withDefaults(
  defineProps<{
    /** 视觉层级，默认 default */
    variant?: Variant;
    /** 高度档位，默认 xs(26px) */
    size?: Size;
    /** 撑满父容器宽度 */
    block?: boolean;
  }>(),
  { variant: 'default', size: 'xs', block: false },
);

// 属性不自动挂到根节点，统一交给 n-button，避免 class/style 重复落两处
defineOptions({ inheritAttrs: false });

/** 变体 → naive type。ghost/text 不是颜色差异，靠 naive 的 quaternary/text 开关实现 */
const N_TYPE: Record<Variant, 'default' | 'tertiary' | 'primary' | 'info' | 'success' | 'warning' | 'error'> = {
  default: 'default',
  primary: 'primary',
  secondary: 'tertiary',
  ghost: 'default',
  text: 'default',
  danger: 'error',
  warn: 'warning',
  ok: 'success',
  info: 'info',
};

const N_SIZE: Record<Size, 'tiny' | 'small' | 'medium' | 'large'> = {
  xs: 'tiny',
  sm: 'small',
  md: 'medium',
  lg: 'large',
};

const nType = computed(() => N_TYPE[props.variant]);
const nSize = computed(() => N_SIZE[props.size]);
const quaternary = computed(() => props.variant === 'ghost');
const text = computed(() => props.variant === 'text');
</script>

<template>
  <n-button
    v-bind="$attrs"
    class="ui-btn"
    :class="[`ui-btn--${variant}`, `ui-btn--${size}`]"
    :type="nType"
    :size="nSize"
    :quaternary="quaternary"
    :text="text"
    :block="block"
  >
    <slot />
  </n-button>
</template>

<style scoped>
/* 按钮内部的图标与文字间距按规范 6px；最后一个图标不留右间距 */
.ui-btn :deep(.icon) {
  margin-right: 6px;
}

.ui-btn :deep(.icon:only-child),
.ui-btn :deep(.icon:last-child) {
  margin-right: 0;
}

/* 胶囊按钮不允许：高度 26/30/34 配 5px 圆角已经由主题令牌定好，这里只兜底防覆盖 */
.ui-btn {
  border-radius: 5px;
  font-weight: 500;
}
</style>