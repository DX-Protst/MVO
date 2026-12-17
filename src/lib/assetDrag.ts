import dragPreview from "../assets/drag-preview.png?inline";
import { api, isTauriRuntime } from "./api";

/**
 * Start a native OS drag carrying the real file paths. The drag-rs plugin uses
 * the platform's file-list drag format, so video editors (Premiere, DaVinci,
 * Final Cut, Explorer, etc.) receive the files themselves rather than a URL.
 */
export async function startAssetFileDrag(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const paths = await api.resolveAssetPaths(ids);
  if (isTauriRuntime()) {
    const { startDrag } = await import("@crabnebula/tauri-plugin-drag");
    await startDrag({ item: paths, icon: dragPreview, mode: "copy" });
  } else {
    // Browser preview has no OS drag target. Keep the resolved paths observable
    // so the browser QA script can still verify the selection hand-off.
    (
      window as Window & { __MVO_TEST_DRAG_PATHS__?: string[] }
    ).__MVO_TEST_DRAG_PATHS__ = paths;
  }
}
