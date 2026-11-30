import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { hasTools } from "./media";
import { WORKER_DIR } from "./paths";

let readiness: { until: number; result: Promise<boolean> } | undefined;

export function rendererAvailable(): Promise<boolean> {
  if (readiness && Date.now() < readiness.until) return readiness.result;
  const tools = hasTools();
  const result = tools.ffmpeg && tools.uv
    ? promisify(execFile)("uv", ["run", "--no-sync", "python", "-c", "from render_sandbox import check_sandbox; check_sandbox()"], {
        cwd: WORKER_DIR, timeout: 15_000, maxBuffer: 64 * 1024,
      }).then(() => true, () => false)
    : Promise.resolve(false);
  readiness = { until: Date.now() + 60_000, result };
  return result;
}
