import type { WorkspaceInput } from '@/data/api';
import { PLATFORM_LABEL, PLATFORMS, WEEKDAYS, WEEKDAYS_SHORT, WORKSPACE_COLORS } from '@/lib/constants';
import { slugify } from '@/lib/text';

export function WorkspaceForm({
  value, onChange, slugLocked = false,
}: {
  value: WorkspaceInput;
  onChange: (v: WorkspaceInput) => void;
  slugLocked?: boolean;
}) {
  const set = (patch: Partial<WorkspaceInput>) => onChange({ ...value, ...patch });
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <div className="form-grid">
      <div className="field full">
        <label htmlFor="ws-name">Nombre del cliente</label>
        <input
          id="ws-name"
          className="input"
          value={value.name}
          maxLength={80}
          required
          onChange={(e) => set(slugLocked ? { name: e.target.value } : { name: e.target.value, slug: slugify(e.target.value, 40) })}
        />
      </div>
      <div className="field">
        <label htmlFor="ws-slug">Dirección del espacio</label>
        <input
          id="ws-slug"
          className="input mono"
          value={value.slug}
          disabled={slugLocked}
          maxLength={40}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          onChange={(e) => set({ slug: slugify(e.target.value, 40) })}
          aria-describedby="ws-slug-hint"
        />
        <span className="field-hint" id="ws-slug-hint">
          {slugLocked ? 'No se puede cambiar: forma parte de los enlaces.' : `Quedará como /e/${value.slug || 'cliente'}`}
        </span>
      </div>
      <div className="field">
        <label htmlFor="ws-sector">Sector</label>
        <input id="ws-sector" className="input" value={value.sector} maxLength={120} onChange={(e) => set({ sector: e.target.value })} />
      </div>
      <div className="field full">
        <span className="field-label" id="ws-color">Color del cliente</span>
        <div className="row-wrap" role="group" aria-labelledby="ws-color">
          <div className="swatches">
            {WORKSPACE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className="swatch-btn"
                style={{ background: c }}
                aria-pressed={value.color.toLowerCase() === c.toLowerCase()}
                aria-label={`Color ${c}`}
                onClick={() => set({ color: c })}
              />
            ))}
          </div>
          <label className="row small">
            <input
              type="color"
              value={value.color}
              onChange={(e) => set({ color: e.target.value.toUpperCase() })}
              style={{ width: 36, height: 32, border: 0, background: 'none', padding: 0 }}
            />
            Otro
          </label>
        </div>
        <span className="field-hint">Distingue al cliente en el tablero y el calendario.</span>
      </div>
      <div className="field full">
        <span className="field-label" id="ws-days">Días habituales de publicación</span>
        <div className="chips" role="group" aria-labelledby="ws-days">
          {WEEKDAYS_SHORT.map((d, i) => (
            <button
              key={d}
              type="button"
              className="chip"
              aria-pressed={value.publishing_days.includes(i + 1)}
              aria-label={WEEKDAYS[i]}
              onClick={() => set({ publishing_days: toggle(value.publishing_days, i + 1).sort() })}
            >
              {d}
            </button>
          ))}
        </div>
      </div>
      <div className="field full">
        <span className="field-label" id="ws-nets">Redes por defecto</span>
        <div className="chips" role="group" aria-labelledby="ws-nets">
          {PLATFORMS.map((p) => (
            <button
              key={p}
              type="button"
              className="chip"
              aria-pressed={value.default_platforms.includes(p)}
              onClick={() => set({ default_platforms: toggle(value.default_platforms, p) })}
            >
              {PLATFORM_LABEL[p]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
