import { useEffect } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import type { Project } from '../lib/project';
import { usePlayer } from '../lib/player';
import { fmtTime } from '../lib/util';

export function PlayerView({ player, aspect, maxH = '60vh' }: { player: ReturnType<typeof usePlayer>; aspect: string; maxH?: string }) {
  const ar = aspect === '9:16' ? '9 / 16' : aspect === '16:9' ? '16 / 9' : '1 / 1';
  return (
    <div className="space-y-2">
      <div className="mx-auto overflow-hidden rounded-xl bg-black" style={{ aspectRatio: ar, maxHeight: maxH, maxWidth: '100%' }} onClick={player.toggle}>
        <canvas ref={player.canvasRef} className="size-full" />
      </div>
      <div className="flex items-center gap-2">
        <button className="btn-primary btn-sm" onClick={player.toggle} aria-label="Play">{player.playing ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
        <button className="btn-ghost btn-sm" onClick={() => player.seek(0)} aria-label="Inicio"><RotateCcw className="size-3.5" /></button>
        <input type="range" min={0} max={player.duration || 1} step={0.01} value={player.time} onChange={(e) => player.seek(Number(e.target.value))} className="flex-1" />
        <span className="w-20 text-right text-xs tabular-nums text-muted">{fmtTime(player.time)} / {fmtTime(player.duration)}</span>
      </div>
    </div>
  );
}

export function Preview({ project, maxH }: { project: Project; maxH?: string }) {
  const player = usePlayer(project);
  // Show a representative frame instead of the very first one.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const h = setTimeout(() => player.seek(Math.min(1.2, player.duration / 3)), 300); return () => clearTimeout(h); }, [project.id]);
  return <PlayerView player={player} aspect={project.aspect} maxH={maxH} />;
}
