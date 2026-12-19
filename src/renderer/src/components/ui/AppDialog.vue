<script lang="ts">
/**
 * 嵌套弹窗（比如「挑一个正确的模组」上面再叠一层「手动填编号」）共享的栈：
 * - 键盘事件只由最上面那层处理，否则按一下 Esc 两层一起动
 * - body 滚动锁按打开的弹窗数量计数，下层还开着时上层关掉不能把锁解了
 */
const dialogStack: symbol[] = [];
let bodyLockCount = 0;

function pushDialog(id: symbol): void {
  const at = dialogStack.indexOf(id);
  if (at >= 0) dialogStack.splice(at, 1);
  dialogStack.push(id);
  if (bodyLockCount === 0) document.body.style.overflow = 'hidden';
  bodyLockCount += 1;
}

function popDialog(id: symbol): void {
  const at = dialogStack.indexOf(id);
  if (at < 0) return;
  dialogStack.splice(at, 1);
  bodyLockCount = Math.max(0, bodyLockCount - 1);
  if (bodyLockCount === 0) document.body.style.overflow = '';
}

function isTopDialog(id: symbol): boolean {
  return dialogStack[dialogStack.length - 1] === id;
}
</script>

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
 * - 多步弹窗（HIG sheets.md › Complex flows）：传 back-label 后标题左侧出现返回按钮，
 *   ESC 也变成「返回上一步」而不是直接关掉整个弹窗；右上角 X 仍然是关掉整个弹窗
 * - 无障碍（HIG accessibility.md）：打开时焦点移进弹窗、Tab 在弹窗内循环、关闭后焦点还给触发按钮；
 *   标题通过 aria-labelledby 关联，纯图标按钮带 aria-label
 * - 嵌套弹窗：调用方只要保证后开的那个在模板里排在后面（Teleport 到 body 的 DOM 顺序更靠后 = 盖在上面），
 *   键盘与滚动锁由模块级的弹窗栈统一协调
 */
import { nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';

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
    /** 宽度档位：normal 520、mid 600、wide 760、xl 880（宽表单） */
    width?: 'normal' | 'mid' | 'wide' | 'xl';
    /** 多步弹窗里的「返回上一步」按钮文案；传了才有返回按钮和 ESC=返回 */
    backLabel?: string;
  }>(),
  { tone: 'default', maskClosable: true, busy: false, width: 'normal', backLabel: '' },
);

const emit = defineEmits<{ (e: 'close'): void; (e: 'back'): void }>();

const titleId = useId();
const dialogEl = ref<HTMLElement | null>(null);
/** 本实例在弹窗栈里的身份 */
const selfId = Symbol('dialog');
/** 当前是否已入栈（进来一次、出去一次要成对，不然滚动锁会多算） */
let active = false;
/** 打开前焦点在哪：关窗后还回去，键盘用户不会一下丢到页面最顶上 */
let prevFocus: HTMLElement | null = null;

function requestClose(): void {
  if (props.busy) return;
  emit('close');
}

/** 返回上一步；没传 backLabel 时等同于关闭 */
function requestBack(): void {
  if (props.busy) return;
  if (props.backLabel) emit('back');
  else requestClose();
}

/** 弹窗里当前能 Tab 到的元素（隐藏的、禁用的不算） */
function focusables(): HTMLElement[] {
  const root = dialogEl.value;
  if (!root) return [];
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => el.offsetParent !== null || el === document.activeElement);
}

function onKeydown(e: KeyboardEvent): void {
  if (!props.open) return;
  // 灯箱（放大看封面）压在弹窗上面时，Esc 只归灯箱关图，弹窗别跟着退一步/关掉；
  // 正在淡出的灯箱不算（:not(.lightbox-leave-active)），连按两下 Esc 第二下能正常退回/关闭弹窗
  if (document.querySelector('.lightbox:not(.lightbox-leave-active)')) return;
  // 叠了多层弹窗时只认最上面那层：Esc / Tab 焦点循环都别穿透到背后那层
  if (!isTopDialog(selfId)) return;
  if (e.key === 'Escape') {
    e.stopPropagation();
    requestBack();
    return;
  }
  // 焦点圈在弹窗里：Tab 不会跑到背后被遮住的界面上
  if (e.key === 'Tab') {
    const root = dialogEl.value;
    if (!root) return;
    const list = focusables();
    if (list.length === 0) {
      e.preventDefault();
      root.focus();
      return;
    }
    const first = list[0];
    const last = list[list.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey) {
      if (active === first || active === root || !root.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || active === root || !active || !root.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }
}

function onMask(): void {
  if (!props.maskClosable) return;
  requestClose();
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  if (active) {
    active = false;
    popDialog(selfId);
  }
});

// 打开时入栈锁滚动 + 把焦点移进来；关掉时出栈放开滚动并把焦点还给触发按钮
watch(
  () => props.open,
  (open) => {
    if (open) {
      if (active) return;
      active = true;
      pushDialog(selfId);
      prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      // 等 Transition 把弹窗放进 DOM 再聚焦容器本体（tabindex=-1，不额外弹软键盘）
      void nextTick(() => dialogEl.value?.focus({ preventScroll: true }));
    } else {
      if (!active) return;
      active = false;
      popDialog(selfId);
      const target = prevFocus;
      prevFocus = null;
      if (target) void nextTick(() => target.focus?.({ preventScroll: true }));
    }
  },
  { immediate: true },
);
</script>

<template>
  <Teleport to="body">
    <Transition name="ui-dialog">
      <div v-if="open" class="ui-mask" @mousedown.self="onMask">
        <div
          ref="dialogEl"
          class="ui-dialog"
          :class="[`is-${tone}`, `w-${width}`]"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          tabindex="-1"
        >
          <header class="ui-dialog-head">
            <button
              v-if="backLabel"
              class="ui-dialog-back"
              type="button"
              :disabled="busy"
              :title="backLabel"
              @click="requestBack"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M14.5 6l-6 6 6 6" />
              </svg>
              <span>{{ backLabel }}</span>
            </button>
            <div :id="titleId" class="ui-dialog-title">
              <slot name="title">{{ title }}</slot>
            </div>
            <button
              class="ui-dialog-x"
              type="button"
              :disabled="busy"
              :title="$t('common.close')"
              :aria-label="$t('common.close')"
              @click="requestClose"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </header>
          <div v-if="sub || $slots.sub" class="ui-dialog-sub">
            <slot name="sub">{{ sub }}</slot>
          </div>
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

/* 容器本身只用来接住初始焦点，不画焦点框 */
.ui-dialog:focus {
  outline: none;
}

.ui-dialog.w-mid {
  width: 600px;
}

.ui-dialog.w-wide {
  width: 760px;
}

.ui-dialog.w-xl {
  width: 880px;
}

.ui-dialog-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 10px 10px 14px;
  border-bottom: 1px solid var(--line);
}

/* 有返回按钮时左侧留白收一点，让返回按钮靠边但视觉上仍对齐正文 */
.ui-dialog-head:has(.ui-dialog-back) {
  padding-left: 8px;
}

/* 危险弹窗：标题前一条赤红竖杠，不靠整块红底表达严重性 */
.ui-dialog.is-danger .ui-dialog-head {
  border-left: 2px solid var(--danger);
}

/* HIG buttons.md › Desktop › Push buttons：打开上一步/另一视图的按钮，前面带方向箭头 */
.ui-dialog-back {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 28px;
  padding: 0 8px 0 4px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  transition:
    background-color 0.12s ease,
    border-color 0.12s ease,
    color 0.12s ease,
    transform 0.08s ease;
}

.ui-dialog-back:hover:not(:disabled) {
  background: var(--hover);
  border-color: var(--line);
  color: var(--text);
}

.ui-dialog-back:active:not(:disabled) {
  transform: translateY(1px);
  background: var(--panel-2);
}

.ui-dialog-back:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ui-dialog-back:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--brass) 70%, transparent);
  outline-offset: 1px;
}

.ui-dialog-title {
  flex: 1;
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ui-dialog-x {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--text-3);
  border-radius: 5px;
  cursor: pointer;
  transition:
    background-color 0.12s ease,
    color 0.12s ease,
    transform 0.08s ease;
}

.ui-dialog-x:hover:not(:disabled) {
  background: var(--hover);
  color: var(--text);
}

.ui-dialog-x:active:not(:disabled) {
  transform: translateY(1px);
  background: var(--panel-2);
}

.ui-dialog-x:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.ui-dialog-x:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--brass) 70%, transparent);
  outline-offset: 1px;
}

.ui-dialog-sub {
  padding: 8px 14px 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--text-3);
}

/* 宽表单弹窗（本机显示信息）：正文、副标题和底栏左右留白与标题对齐，内容多留一点空间 */
.ui-dialog:has(.ef-wrap) .ui-dialog-sub {
  padding: 8px 16px 0;
}

.ui-dialog:has(.ef-wrap) .ui-dialog-body {
  padding: 12px 16px 14px;
}

.ui-dialog:has(.ef-wrap) .ui-dialog-foot {
  padding: 10px 16px;
}

.ui-dialog-body {
  padding: 12px 14px;
  /* flex 子项默认 min-height:auto 不肯收缩，弹窗高度一超内容就把 footer 挤出去；
     设成 0 之后正文自己滚，标题和底部按钮始终钉住 */
  flex: 0 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-2);
}

.ui-dialog-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid var(--line);
  background: var(--panel);
}

/* 进场：iOS 同款「快出慢停」减速曲线，位移 + 轻微缩放 + 淡入一起走，让弹窗像从屏幕里浮出来而不是硬切；
   出场比进场快（120ms 对 220ms）且带收拢，退场永远不拖泥带水（emil-apple-design › Response / Modal） */
.ui-dialog-enter-active {
  transition: opacity 0.18s ease-out;
}

.ui-dialog-leave-active {
  transition: opacity 0.12s ease-in;
}

.ui-dialog-enter-from,
.ui-dialog-leave-to {
  opacity: 0;
}

.ui-dialog-enter-active .ui-dialog {
  transition:
    transform 0.22s cubic-bezier(0.32, 0.72, 0, 1),
    opacity 0.18s ease-out;
}

.ui-dialog-leave-active .ui-dialog {
  transition:
    transform 0.12s ease-in,
    opacity 0.12s ease-in;
}

.ui-dialog-enter-from .ui-dialog {
  opacity: 0;
  transform: translateY(8px) scale(0.97);
}

.ui-dialog-leave-to .ui-dialog {
  opacity: 0;
  transform: translateY(4px) scale(0.985);
}

/* 系统开了「减弱透明度」：去掉遮罩毛玻璃，把底色压实保证可读（emil-apple-design › Reduced motion & accessibility） */
@media (prefers-reduced-transparency: reduce) {
  .ui-mask {
    background: rgba(8, 9, 10, 0.86);
    backdrop-filter: none;
  }
}
</style>