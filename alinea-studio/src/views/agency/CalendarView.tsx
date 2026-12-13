import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  DndContext, DragOverlay, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { useQueryClient } from '@tanstack/react-query';
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { updateContentOptimistic } from '@/data/hooks';
import type { ContentListItem, Workspace } from '@/lib/types';
import { STATUS_LABEL, WEEKDAYS_SHORT, WEEKDAYS } from '@/lib/constants';
import { isAgency } from '@/lib/permissions';
import { hhmm, isoWeekday, longDay, monthTitle, parseDay, toDay, todayDay } from '@/lib/dates';
import { ContentCard } from '@/components/ContentCard';
import { FormatIcon, StatusDot } from '@/components/ui';
import { useToast } from '@/components/toast';
import type { ViewProps } from './ContentExplorer';

const MONTH_RE = /^\d{4}-\d{2}$/;

export function CalendarView({ items, workspaces, people, covers, linkTo, accessFor, single, readOnly = false }: ViewProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [dragging, setDragging] = useState<ContentListItem | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );

  const monthParam = params.get('mes');
  const month = monthParam && MONTH_RE.test(monthParam) ? parseDay(`${monthParam}-01`) : startOfMonth(new Date());
  const setMonth = (d: Date) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('mes', toDay(d).slice(0, 7));
        return next;
      },
      { replace: true },
    );

  const days = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
        end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
      }),
    [month],
  );
  const byDay = useMemo(() => {
    const m = new Map<string, ContentListItem[]>();
    for (const c of items) {
      if (!c.scheduled_date) continue;
      const list = m.get(c.scheduled_date) ?? [];
      list.push(c);
      m.set(c.scheduled_date, list);
    }
    for (const list of m.values()) list.sort((a, b) => (a.scheduled_time ?? '99').localeCompare(b.scheduled_time ?? '99'));
    return m;
  }, [items]);
  const unscheduled = items.filter((c) => !c.scheduled_date);
  const today = todayDay();
  const pubDays = single?.publishing_days ?? [];

  const onDragStart = (e: DragStartEvent) => setDragging(items.find((c) => c.id === e.active.id) ?? null);
  const onDragEnd = async (e: DragEndEvent) => {
    const item = dragging;
    setDragging(null);
    const target = e.over?.id as string | undefined;
    if (!item || !target) return;
    const date = target === 'sin-fecha' ? null : target.replace('day:', '');
    if (date === item.scheduled_date) return;
    if (!isAgency(accessFor(item.workspace_id))) {
      toast.error('No tienes permiso para cambiar la fecha.');
      return;
    }
    try {
      await updateContentOptimistic(qc, item.id, { scheduled_date: date });
      toast.ok(date ? `«${item.title}» movido al ${longDay(date)}` : `«${item.title}» queda sin fecha`);
    } catch (err) {
      toast.error(err);
    }
  };

  const monthDays = days.filter((d) => isSameMonth(d, month));

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="cal-toolbar">
        <h2 aria-live="polite">{monthTitle(month)}</h2>
        <button type="button" className="btn btn-sm btn-icon" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mes anterior">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <button type="button" className="btn btn-sm btn-icon" onClick={() => setMonth(addMonths(month, 1))} aria-label="Mes siguiente">
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setMonth(new Date())}>
          Hoy
        </button>
        {single && pubDays.length > 0 && (
          <span className="small muted hide-mobile" style={{ marginLeft: 'auto' }}>
            <span className="pub-day">Publica</span> días habituales de {single.name.split(' ')[0]}:{' '}
            {pubDays.map((d) => WEEKDAYS[d - 1]).join(', ')}
          </span>
        )}
      </div>

      <div className="calendar" aria-label={`Calendario de ${monthTitle(month)}`} role="region">
        {WEEKDAYS_SHORT.map((d, i) => (
          <div key={d} className="cal-wd" aria-hidden="true">
            {WEEKDAYS[i].slice(0, 3)}
          </div>
        ))}
        {days.map((d) => {
          const key = toDay(d);
          return (
            <DayCell
              key={key}
              day={key}
              outside={!isSameMonth(d, month)}
              today={key === today}
              publishing={pubDays.includes(isoWeekday(key))}
            >
              {(byDay.get(key) ?? []).map((c) => (
                <DraggablePill key={c.id} item={c} to={linkTo(c.id)} workspace={workspaces.get(c.workspace_id)} disabled={readOnly} />
              ))}
            </DayCell>
          );
        })}
      </div>

      {/* Móvil: agenda del mes */}
      <div className="agenda">
        {monthDays.filter((d) => byDay.has(toDay(d)) || toDay(d) === today).length === 0 && (
          <p className="muted">No hay nada programado este mes.</p>
        )}
        {monthDays
          .filter((d) => byDay.has(toDay(d)) || toDay(d) === today)
          .map((d) => {
            const key = toDay(d);
            return (
              <section key={key} className="agenda-day">
                <h3>
                  {longDay(key).replace(/ de \d{4}$/, '')}
                  {key === today && <span className="badge badge-outline">Hoy</span>}
                  {pubDays.includes(isoWeekday(key)) && <span className="pub-day">Publica</span>}
                </h3>
                <ul>
                  {(byDay.get(key) ?? []).map((c) => (
                    <li key={c.id}>
                      <ContentCard
                        item={c}
                        to={linkTo(c.id)}
                        workspace={workspaces.get(c.workspace_id)}
                        assignee={c.assignee_id ? people.get(c.assignee_id) : undefined}
                        coverUrl={c.cover ? covers[c.cover.storage_path] : undefined}
                        showClient={!single}
                        showStatus
                      />
                    </li>
                  ))}
                  {!byDay.has(key) && <li className="small muted">Nada programado hoy.</li>}
                </ul>
              </section>
            );
          })}
      </div>

      {(!readOnly || unscheduled.length > 0) && (
      <Unscheduled readOnly={readOnly}>
        {unscheduled.map((c) => (
          <li key={c.id}>
            <DraggableCard
              disabled={readOnly}
              item={c}
              to={linkTo(c.id)}
              workspace={workspaces.get(c.workspace_id)}
              assignee={c.assignee_id ? people.get(c.assignee_id) : undefined}
              coverUrl={c.cover ? covers[c.cover.storage_path] : undefined}
              showClient={!single}
              showStatus
            />
          </li>
        ))}
      </Unscheduled>
      )}

      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="cal-pill" style={{ width: 200, boxShadow: 'var(--shadow-3)' }}>
            <span className="stripe" style={{ background: workspaces.get(dragging.workspace_id)?.color }} />
            <FormatIcon format={dragging.format} size={12} />
            <span className="t">{dragging.title}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function DayCell({
  day, outside, today, publishing, children,
}: {
  day: string;
  outside: boolean;
  today: boolean;
  publishing: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}` });
  const n = parseDay(day).getDate();
  return (
    <div
      ref={setNodeRef}
      role="group"
      aria-label={longDay(day)}
      className={`cal-day${outside ? ' outside' : ''}${today ? ' today' : ''}${isOver ? ' over' : ''}`}
    >
      <div className="cal-day-head">
        <span className="cal-num">{n}</span>
        {publishing && !outside && <span className="pub-day" title="Día habitual de publicación">Publica</span>}
      </div>
      <ul className="cal-items">{children}</ul>
    </div>
  );
}

function DraggablePill({ item, to, workspace, disabled }: { item: ContentListItem; to: string; workspace?: Workspace; disabled?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: item.id, disabled });
  return (
    <li>
      <Link
        ref={setNodeRef}
        to={to}
        className={`cal-pill${isDragging ? ' dragging' : ''}`}
        {...(disabled ? {} : attributes)}
        {...(disabled ? {} : listeners)}
        role={undefined}
        tabIndex={0}
        draggable={false}
        title={`${item.title} · ${STATUS_LABEL[item.status]}${workspace ? ` · ${workspace.name}` : ''}`}
      >
        <span className="stripe" style={{ background: workspace?.color }} aria-hidden="true" />
        <FormatIcon format={item.format} size={12} />
        {item.scheduled_time && <span className="mono" style={{ fontSize: 11 }}>{hhmm(item.scheduled_time)}</span>}
        <span className="t">{item.title}</span>
        <StatusDot status={item.status} />
        <span className="sr-only">{STATUS_LABEL[item.status]}</span>
      </Link>
    </li>
  );
}

function DraggableCard({ disabled, ...props }: React.ComponentProps<typeof ContentCard> & { disabled?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: props.item.id, disabled });
  return (
    <ContentCard
      ref={setNodeRef}
      {...props}
      {...(disabled ? {} : attributes)}
      {...(disabled ? {} : listeners)}
      role={undefined}
      tabIndex={0}
      draggable={false}
      className={isDragging ? 'dragging' : ''}
    />
  );
}

function Unscheduled({ children, readOnly }: { children: React.ReactNode[]; readOnly?: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'sin-fecha', disabled: readOnly });
  return (
    <section ref={setNodeRef} className={`unscheduled card card-pad${isOver ? ' over' : ''}`} aria-labelledby="sin-fecha-t">
      <div className="row">
        <h3 id="sin-fecha-t">Sin fecha</h3>
        <span className="mono small muted">{children.length}</span>
        {!readOnly && (
          <span className="small muted hide-mobile" style={{ marginLeft: 'auto' }}>
            Arrastra una pieza a un día del calendario para programarla.
          </span>
        )}
      </div>
      {children.length ? <ul>{children}</ul> : <p className="small muted" style={{ marginTop: 8 }}>Todo tiene fecha.</p>}
    </section>
  );
}
