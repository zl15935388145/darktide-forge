<script setup lang="ts">
/**
 * 轻量 Tooltip。规范第十二章：图标按钮必须有 Tooltip 解释功能，长文本要有完整内容查看。
 *
 * 用法：
 *   <AppTooltip tip="检查更新"><AppButton variant="ghost"><Icon name="refresh" /></AppButton></AppTooltip>
 *
 * naive 的 n-tooltip 包一层，统一了延迟（100ms，比原生 title 快但不吵）、
 * 最大宽度（320px，长提示换行而不是拉成一整行）和主题（跟随全局 Tooltip 覆盖）。
 */
import { NTooltip } from 'naive-ui';

withDefaults(
  defineProps<{
    /** 提示文字；需要富文本就改用 #tip 插槽 */
    tip?: string;
    /** 出现位置，默认上方，工具栏里朝下会挡住内容 */
    placement?: 'top' | 'bottom' | 'left' | 'right';
  }>(),
  { placement: 'top' },
);
</script>

<template>
  <n-tooltip trigger="hover" :placement="placement" :delay="100" :style="{ maxWidth: '320px' }">
    <template #trigger>
      <slot />
    </template>
    <slot name="tip">{{ tip }}</slot>
  </n-tooltip>
</template>