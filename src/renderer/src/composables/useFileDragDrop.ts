import { ref } from 'vue';

export interface FileDragDropHandlers {
  onMissingPaths: () => void;
  onImportModDb: (path: string) => Promise<void>;
  onImportRulesPack: (path: string) => Promise<void>;
  onShowPlan: (paths: string[]) => Promise<void>;
}

/** 拖拽：dragenter/dragleave 会成对乱序触发（子元素也算离开），所以用计数而不是布尔 */
export function useFileDragDrop(handlers: FileDragDropHandlers) {
  const dragging = ref(false);
  let dragDepth = 0;

  function carriesFiles(e: DragEvent): boolean {
    return Array.from(e.dataTransfer?.types ?? []).includes('Files');
  }

  function onDragEnter(e: DragEvent): void {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    dragDepth += 1;
    dragging.value = true;
  }

  function onDragOver(e: DragEvent): void {
    if (!carriesFiles(e)) return;
    // 不拦截默认行为，Electron 会把整个窗口导航到那个文件
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  }

  function onDragLeave(e: DragEvent): void {
    if (!carriesFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dragging.value = false;
  }

  async function onDrop(e: DragEvent): Promise<void> {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    dragging.value = false;
    const paths = Array.from(e.dataTransfer?.files ?? [])
      .map((file) => window.api.getPathForFile(file))
      .filter((path): path is string => Boolean(path));
    if (paths.length === 0) {
      handlers.onMissingPaths();
      return;
    }
    // 拖单个 json 进来：按文件名分流，zip 永远走安装
    if (paths.length === 1 && paths[0].toLowerCase().endsWith('.json')) {
      const name = (paths[0].split(/[\\/]/).pop() ?? '').toLowerCase();
      if (name.includes('mod_database')) {
        await handlers.onImportModDb(paths[0]);
      } else {
        await handlers.onImportRulesPack(paths[0]);
      }
      return;
    }
    await handlers.onShowPlan(paths);
  }

  function mount(): void {
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
  }

  function unmount(): void {
    window.removeEventListener('dragenter', onDragEnter);
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('dragleave', onDragLeave);
    window.removeEventListener('drop', onDrop);
  }

  return {
    dragging,
    mount,
    unmount,
  };
}
