<script setup lang="ts">
/**
 * 统一开关。UX 规范第四章：开关状态不能只靠颜色表达，必须带状态文字。
 *
 * 用法：
 *   <AppSwitch :value="Boolean(settings?.restoreLastView)" @update:value="setRestoreLastView" />
 *   <AppSwitch v-model:value="someRef" :disabled="busy" title="点击关闭" />
 *
 * 状态文字用 i18n 的 ui.on / ui.off，中文「开 / 关」，英文「ON / OFF」。
 * ON 状态给铜色，OFF 给灰，disabled 时文字和开关一起变暗 —— 三层信息叠加，色弱也能分辨。
 */
import { computed } from 'vue';
import { NSwitch } from 'naive-ui';
import { useI18n } from 'vue-i18n';

const props = withDefaults(
  defineProps<{
    /** 当前值，v-model:value 双向绑定 */
    value?: boolean | string | number;
    disabled?: boolean;
    /** 提交中：开关自己转圈，同时挡住重复点击 */
    loading?: boolean;
    /** 悬停提示，一般写「点击开启 / 点击关闭」 */
    title?: string;
    /** 是否显示开/关文字，默认显示；外面已经有状态文字时传 false，避免重复 */
    showLabel?: boolean;
  }>(),
  { value: false, disabled: false, loading: false, showLabel: true },
);

const emit = defineEmits<{ (e: 'update:value', value: boolean): void }>();

const { t } = useI18n();
const on = computed(() => Boolean(props.value));
const stateText = computed(() => (on.value ? t('ui.on') : t('ui.off')));
</script>

<template>
  <span class="ui-switch" :class="{ 'is-on': on, 'is-disabled': disabled }">
    <n-switch
      size="small"
      :value="value"
      :disabled="disabled"
      :loading="loading"
      :title="title"
      @update:value="(v: boolean) => emit('update:value', v)"
    />
    <span v-if="showLabel" class="ui-switch-state">{{ stateText }}</span>
  </span>
</template>

<style scoped>
.ui-switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

/* 状态文字：等宽、小号、大写，工业终端读数感 */
.ui-switch-state {
  min-width: 18px;
  font-size: 11px;
  line-height: 1;
  letter-spacing: 0.04em;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}

.ui-switch.is-on .ui-switch-state {
  color: var(--brass);
}

.ui-switch.is-disabled .ui-switch-state {
  color: var(--text-3);
  opacity: 0.55;
}
</style>