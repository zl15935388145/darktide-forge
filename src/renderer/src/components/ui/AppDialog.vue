<script setup lang="ts">
/**
 * 弹窗外壳。UX 规范第九章：深灰底、标题清晰、底部按钮统一右对齐、
 * 默认按钮 Primary 在右、取消在左。
 *
 * 用法：
 *   <AppDialog :open="show" title="卸载确认" tone="danger" @close="show = false">
 *     正文……
 *     <template #footer>
 *       <AppButton @click="show = false">取消</AppButton>
 *       <AppButton variant="danger" @click="doUninstall">卸载</AppButton>
 *     </template>
 *   </AppDialog>
 *
 * 行为约定：
 * - 点遮罩关闭：默认允许，传 :mask-closable="false" 关掉（危险确认建议关掉）
 * - ESC 关闭：默认允许，awaiting 为 true（提交中）时忽略，防止提交到一半把弹窗关掉
 * - 提交中的保护由调用方用 :busy 传入，busy 时按钮自己 loading，弹窗也不能被误关
 */
import { onBeforeUnmount, onMounted, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    /** 是否显示 */
    open: boolean;
    /** 标题，也可以用 #title 插槽 */
    title?: string;
    /** 标题下方的一行说明 */
    sub?: string;
    /** 视觉基调：danger 时标题左侧出现赤红竖条，用于删除/卸载类确认 */
    tone?: 'default' | 'danger';
    /** 是否允许点遮罩关闭 */
    maskClosable?: boolean;
    /** 提交中：忽略 ESC 与遮罩关闭 */
    busy?: boolean;
    /** 宽度档位：normal 520、wide 760 */
    width?: 'normal' | 'wide';
  }>(),
  { tone: 'default', maskClosable: true, busy: false, width: 'normal' },
);

const emit = defineEmits<{ (e: 'close'): void }>();

function requestClose(): void {
  if (props.busy) return;
  emit('close');
}

function onKeydown(e: KeyboardEvent): void {
  if (!props.open) return;
  if (e.key === 'Escape') {
    e.stopPropagation();
    requestClose();
  }
}

function onMask(): void {
  if (!props.maskClosable) return;
  requestClose();
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));

// 打开时锁滚动，关掉时放开：设置页本身能滚，弹窗底下不该跟着动
watch(
  () => props.open,
  (open) => {
    document.body.style.overflow = open ? 'hidden' : '';
  },
);
onBeforeUnmount(() => {
  document.body.style.overflow = '';
});
</script>

<template>
  <Teleport to="body">
    <Transition name="ui-dialog">
      <div v-if="open" class="ui-mask" @mousedown.self="onMask">
        <div class="ui-dialog" :class="[`is-${tone}`, `w-${width}`]" role="dialog" aria-modal="true">
          <header class="ui-dialog-head">
            <div class="ui-dialog-title">
              <slot name="title">{{ title }}</slot>
            </div>
            <button class="ui-dialog-x" type="button" :title="$t('common.close')" @click="requestClose">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </header>
          <div v-if="sub" class="ui-dialog-sub">{{ sub }}</div>
          <div class="ui-dialog-body">
            <slot />
          </div>
          <footer v-if="$slots.footer" class="ui-dialog-foot">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.ui-mask {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(8, 9, 10, 0.62);
  backdrop-filter: blur(2px);
}

.ui-dialog {
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 48px);
  width: 520px;
  max-width: 100%;
  background: var(--elev);
  border: 1px solid var(--line);
  border-radius: 7px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.42);
  overflow: hidden;
}

.ui-dialog.w-wide {
  width: 760px;
}

.ui-dialog-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--line);
}

/* 危险弹窗：标题前一条赤红竖杠，不靠整块红底表达严重性 */
.ui-dialog.is-danger .ui-dialog-head {
  border-left: 2px solid var(--danger);
}

.ui-dialog-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
  min-width: 0;
}

.ui-dialog-x {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--text-3);
  border-radius: 4px;
  cursor: pointer;
}

.ui-dialog-x:hover {
  background: var(--hover);
  color: var(--text);
}

.ui-dialog-sub {
  padding: 8px 14px 0;
  font-size: 12px;
  color: var(--text-3);
}

.ui-dialog-body {
  padding: 12px 14px;
  overflow: auto;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-2);
}

.ui-dialog-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid var(--line);
  background: var(--panel);
}

.ui-dialog-enter-active,
.ui-dialog-leave-active {
  transition: opacity 0.14s ease;
}

.ui-dialog-enter-from,
.ui-dialog-leave-to {
  opacity: 0;
}

.ui-dialog-enter-active .ui-dialog,
.ui-dialog-leave-active .ui-dialog {
  transition: transform 0.14s ease;
}

.ui-dialog-enter-from .ui-dialog,
.ui-dialog-leave-to .ui-dialog {
  transform: translateY(6px);
}
</style>