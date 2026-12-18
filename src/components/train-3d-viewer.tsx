import type { Train } from "@/lib/train-data";

const MODEL_URL =
  "https://sketchfab.com/models/606e200f28c448c289f42c10738c3995/embed?autostart=1&ui_controls=1&ui_infos=0&ui_watermark=1";

export function Train3DViewer({ train }: { train: Train }) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-slate-950" aria-label="Interactive Indian LHB train 3D model">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 text-white">
        <div>
          <p className="text-xs font-bold tracking-[0.16em] text-cyan-300">REAL 3D MODEL · FREE CAMERA</p>
          <p className="mt-1 text-[11px] text-slate-300">{train.number} · {train.name}</p>
        </div>
        <span className="rounded-full border border-cyan-300/40 px-2.5 py-1 text-[10px] text-cyan-200">Touch / drag to rotate · pinch to zoom</span>
      </div>
      <div className="relative aspect-[16/9] min-h-[260px] w-full bg-slate-900">
        <iframe
          title="Interactive Indian LHB train 3D model — rotate and zoom"
          src={MODEL_URL}
          className="absolute inset-0 h-full w-full border-0"
          allow="autoplay; fullscreen; xr-spatial-tracking"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      <div className="space-y-1 px-4 py-3 text-[10px] leading-relaxed text-slate-300">
        <p>Interactive 3D coach model. Rotate the camera by dragging and zoom with pinch / scroll.</p>
        <p>Model credit: “Exquisite 3D Indian LHB Train Model” by lakshya11x · Creative Commons Attribution (CC BY).</p>
        <p className="text-amber-300">This model is a visual preview only; it is not yet linked to live train movement or station-stop animation.</p>
      </div>
    </section>
  );
}
