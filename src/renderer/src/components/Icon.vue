<script setup lang="ts">
/**
 * 线性图标。用法：<Icon name="search" :size="14" />
 *
 * 尺寸默认 16（规范 14~20），颜色跟当前文字色（currentColor），
 * 所以图标不需要单独换主题色 —— 放在哪个按钮里就跟那个按钮的文字同色。
 * 纯装饰场景由调用方加 aria-hidden；按钮里的图标不参与语义，靠按钮自身的文字或 title 说明。
 */
import { computed } from 'vue';
import { ICON_FILLED, ICON_PATHS, type IconName } from './icons';

const props = withDefaults(
  defineProps<{
    name: IconName;
    /** 像素尺寸，默认 16；导航这类大图标可传 18~20 */
    size?: number;
    /** 描边粗细，默认 1.7；小尺寸下可以调粗到 2 保持清晰 */
    stroke?: number;
  }>(),
  { size: 16, stroke: 1.7 },
);

const paths = computed(() => ICON_PATHS[props.name] ?? []);
const filled = computed(() => ICON_FILLED.includes(props.name));
</script>

<template>
  <svg
    class="icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    :fill="filled ? 'currentColor' : 'none'"
    stroke="currentColor"
    :stroke-width="filled ? 1.2 : stroke"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path v-for="(d, i) in paths" :key="i" :d="d" />
  </svg>
</template>

<style scoped>
.icon {
  flex: none;
  display: inline-block;
  vertical-align: -0.14em;
}
</style>