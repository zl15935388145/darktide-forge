<script setup lang="ts">
/**
 * 面板容器。UX 规范第六章：工业终端式面板 —— #1C1E20 底、1px 边框、5~7px 圆角、轻阴影，
 * 标题区与内容区用细分隔线隔开。
 *
 * 用法：
 *   <AppPanel title="翻译引擎">
 *     <template #actions><AppButton variant="ghost">刷新</AppButton></template>
 *     ...内容...
 *   </AppPanel>
 *
 * 没有标题就只当普通卡片用；compact 用于表格里那种紧贴内容的小面板。
 */
withDefaults(
  defineProps<{
    /** 标题文字，也可以用 #title 插槽传富文本 */
    title?: string;
    /** 标题右侧的说明文字，12px 灰色 */
    desc?: string;
    /** 收紧内边距，用于行内小面板 */
    compact?: boolean;
  }>(),
  { compact: false },
);
</script>

<template>
  <section class="ui-panel" :class="{ 'is-compact': compact }">
    <header v-if="title || $slots.title || $slots.actions" class="ui-panel-head">
      <div class="ui-panel-title">
        <slot name="title">{{ title }}</slot>
        <span v-if="desc" class="ui-panel-desc">{{ desc }}</span>
      </div>
      <div v-if="$slots.actions" class="ui-panel-actions">
        <slot name="actions" />
      </div>
    </header>
    <div class="ui-panel-body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.ui-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 7px;
  /* 规范要求阴影尽量轻微，这里只留一层贴合阴影 */
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
}

.ui-panel-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--line);
}

.is-compact .ui-panel-head {
  padding: 7px 10px;
}

.ui-panel-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
}

.ui-panel-desc {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-3);
}

.ui-panel-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.ui-panel-body {
  flex: 1;
  min-height: 0;
  padding: 14px;
}

.is-compact .ui-panel-body {
  padding: 10px;
}
</style>