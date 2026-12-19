import { nextTick, ref, watch } from 'vue';

export type LightboxOrigin = { left: number; top: number; width: number; height: number };

export function useLightbox() {
  /** 详情封面放大：存当前放大的图地址；fit 为 true 表示整图适配屏幕，点一下切成原尺寸可拖看 */
  const lightboxSrc = ref<string | null>(null);
  const lightboxFit = ref(true);
  /** 灯箱底部显示的名字：从候选/待挑弹窗点开时没有选中模组，由调用方把这一行的名字传进来 */
  const lightboxLabel = ref<string | null>(null);
  /** 打开灯箱时被点的那块缩略图的位置：灯箱从它这里放大出来 */
  const lightboxOrigin = ref<LightboxOrigin | null>(null);
  const lightboxImgEl = ref<HTMLImageElement | null>(null);
  let lightboxAnim: Animation | null = null;

  function openLightbox(src: string | undefined, label?: string, from?: EventTarget | null): void {
    if (!src) return;
    const host = from instanceof Element ? from : document.activeElement instanceof Element ? document.activeElement : null;
    const rect = host?.getBoundingClientRect();
    lightboxOrigin.value =
      rect && rect.width > 2 && rect.height > 2
        ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
        : null;
    lightboxSrc.value = src;
    lightboxFit.value = true;
    lightboxLabel.value = label ?? null;
  }

  function closeLightbox(): void {
    lightboxAnim?.cancel();
    lightboxAnim = null;
    lightboxSrc.value = null;
    lightboxLabel.value = null;
  }

  function resetLightbox(): void {
    closeLightbox();
    lightboxOrigin.value = null;
  }

  // 灯箱出场：从被点缩略图的位置/大小放大到屏幕中央的最终尺寸（FLIP，只动 transform/opacity，走合成层）
  watch(lightboxSrc, async (src) => {
    if (!src) return;
    const origin = lightboxOrigin.value;
    if (!origin) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    await nextTick();
    const img = lightboxImgEl.value;
    if (!img) return;
    if (!(img.complete && img.naturalWidth > 0)) {
      // 等原图尺寸落定再量最终位置；最多等 320ms，网络慢就直接按当前位置淡入
      await new Promise<void>((resolve) => {
        let timer = 0;
        const done = (): void => {
          window.clearTimeout(timer);
          img.removeEventListener('load', done);
          img.removeEventListener('error', done);
          resolve();
        };
        img.addEventListener('load', done);
        img.addEventListener('error', done);
        timer = window.setTimeout(done, 320);
      });
    }
    if (lightboxSrc.value !== src) return;
    const box = img.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const dx = origin.left + origin.width / 2 - (box.left + box.width / 2);
    const dy = origin.top + origin.height / 2 - (box.top + box.height / 2);
    const scale = Math.max(0.06, Math.min(origin.width / box.width, origin.height / box.height));
    lightboxAnim?.cancel();
    lightboxAnim = img.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.35 },
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      ],
      { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
    );
    lightboxAnim.onfinish = () => {
      lightboxAnim = null;
    };
  });

  function dispose(): void {
    resetLightbox();
  }

  return {
    lightboxSrc,
    lightboxFit,
    lightboxLabel,
    lightboxImgEl,
    openLightbox,
    closeLightbox,
    resetLightbox,
    dispose,
  };
}
