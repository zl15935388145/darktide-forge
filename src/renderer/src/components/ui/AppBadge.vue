<script setup lang="ts">
/**
 * 状态徽章。对应 style.css 的 .badge 系列，tone 与类名一一对应，
 * 所以不需要在组件里重复定义颜色 —— 换主题时徽章会跟着走。
 *
 * 用法：
 *   <AppBadge tone="ok">已启用</AppBadge>
 *   <AppBadge :tone="x ? 'ok' : 'err'">{{ text }}</AppBadge>
 *   <AppBadge tone="warn" class="upd-chip">v1.2.3</AppBadge>   ← 额外类照旧透传
 */
import Icon from '../Icon.vue';
import type { IconName } from '../icons';

withDefaults(
  defineProps<{
    /** 语义色调：neutral 灰、ok 绿、warn 琥珀、err 赤红、info 蓝 */
    tone?: 'neutral' | 'ok' | 'warn' | 'err' | 'info';
    /** 可选前置图标，纯文字徽章不要加，免得标签过长 */
    icon?: IconName;
  }>(),
  { tone: 'neutral' },
);
</script>

<template>
  <span class="badge" :class="tone === 'neutral' ? undefined : tone">
    <Icon v-if="icon" :name="icon" :size="12" />
    <slot />
  </span>
</template>