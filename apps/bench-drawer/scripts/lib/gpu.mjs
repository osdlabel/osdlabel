import fs from 'node:fs';
import path from 'node:path';

/**
 * GPU selection on a Linux laptop with an integrated and a discrete GPU.
 *
 * The environment asks; `matches` checks. Only the renderer string that the
 * browser reports decides whether a run is labelled with a GPU.
 */

const MESA_EGL = '/usr/share/glvnd/egl_vendor.d/50_mesa.json';

export const GPUS = ['auto', 'nvidia', 'intel'];

const PCI_VENDOR = { nvidia: '0x10de', intel: '0x8086' };

/**
 * The DRM render node (`/dev/dri/renderD…`) of the first GPU by `vendor`, or
 * null if there is none or it is the only GPU, when Chrome needs no pointing.
 */
export function findRenderNode(vendor, sysDrm = '/sys/class/drm') {
  let entries;
  try {
    entries = fs.readdirSync(sysDrm);
  } catch {
    return null;
  }
  const nodes = entries.filter((e) => /^renderD\d+$/.test(e)).sort();
  if (nodes.length < 2) return null;
  for (const name of nodes) {
    try {
      const id = fs.readFileSync(path.join(sysDrm, name, 'device', 'vendor'), 'utf8').trim();
      if (id === PCI_VENDOR[vendor]) return `/dev/dri/${name}`;
    } catch {
      // Not a PCI device; keep looking.
    }
  }
  return null;
}

/** Extra environment variables and Chrome flags for `--gpu <gpu>`. */
export function gpuLaunch(
  gpu,
  { exists = fs.existsSync, renderNode = gpu === 'auto' ? null : findRenderNode(gpu) } = {},
) {
  // With hybrid graphics the environment alone leaves Chrome on the primary GPU.
  const args = renderNode ? [`--render-node-override=${renderNode}`] : [];
  if (gpu === 'nvidia') {
    // NVIDIA's PRIME render offload; harmless when NVIDIA is already primary.
    return {
      env: { __NV_PRIME_RENDER_OFFLOAD: '1', __GLX_VENDOR_LIBRARY_NAME: 'nvidia' },
      args,
    };
  }
  if (gpu === 'intel') {
    return {
      // Mesa has no driver for a GPU that runs NVIDIA's own driver, so leaving
      // glvnd only Mesa leaves Chrome only the Intel GPU.
      env: {
        __GLX_VENDOR_LIBRARY_NAME: 'mesa',
        ...(exists(MESA_EGL) ? { __EGL_VENDOR_LIBRARY_FILENAMES: MESA_EGL } : {}),
      },
      args,
    };
  }
  return { env: {}, args: [] };
}

export function isSoftware(renderer) {
  return !renderer || /swiftshader|llvmpipe|softpipe|software/i.test(renderer);
}

/** Does the reported renderer belong to the GPU that was asked for? */
export function matches(gpu, renderer) {
  return gpu === 'auto' || new RegExp(gpu, 'i').test(renderer ?? '');
}
