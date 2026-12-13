import { useMemo, useState } from 'react';
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { useQueryClient } from '@tanstack/react-query';
import { updateContentOptimistic } from '@/data/hooks';
import type { ContentListItem, ContentStatus } from '@/lib/types';
import { STATUS_HINT, STATUS_LABEL, STATUSES } from '@/lib/constants';
import { checkMove } from '@/lib/permissions';
import { ContentCard } from '@/components/ContentCard';
import { StatusDot } from '@/components/ui';
import { useToast } from '@/components/toast';
import type { ViewProps } from './ContentExplorer';

export function BoardView({ items, workspaces, people, covers, linkTo, accessFor, single }: ViewProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const [dragging, setDragging] = useState<ContentListItem | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    // Espacio coge/suelta; Intro sigue abriendo la ficha
    useSensor(KeyboardSensor, { keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] } }),
  );

  const columns = useMemo(() => {
    const map = new Map<ContentStatus, ContentListItem[]>(STATUSES.map((s) => [s, []]));
    for (const c of items) map.get(c.status)!.push(c);
    return map;
  }, [items]);

  const blockedReason = (to: ContentStatus) =>
    dragging ? checkMove(accessFor(dragging.workspace_id), dragging.status, to) : null;

  const onDragStart = (e: DragStartEvent) => setDragging(items.find((c) => c.id === e.active.id) ?? null);
  const onDragEnd = async (e: DragEndEvent) => {
    const item = dragging;
    setDragging(null);
    const to = e.over?.id as ContentStatus | undefined;
    if (!item || !to || to === item.status) return;
    const why = checkMove(accessFor(item.workspace_id), item.status, to);
    if (why) {
      toast.error(why);
      return;
    }
    try {
      const updated = await updateContentOptimistic(qc, item.id, { status: to });
      toast.ok(`«${item.title}» → ${STATUS_LABEL[updated.status]}`);
    } catch (err) {
      toast.error(err);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
      accessibility={{
        screenReaderInstructions: {
          draggable: 'Intro abre la ficha. Espacio coge la tarjeta, las flechas la mueven entre columnas y espacio la suelta. Escape cancela.',
        },
        announcements: {
          onDragStart: () => 'Tarjeta cogida.',
          onDragOver: ({ over }) => (over ? `Sobre la columna ${STATUS_LABEL[over.id as ContentStatus]}.` : 'Fuera de las columnas.'),
          onDragEnd: ({ over }) => (over ? `Soltada en ${STATUS_LABEL[over.id as ContentStatus]}.` : 'Soltada fuera: sin cambios.'),
          onDragCancel: () => 'Movimiento cancelado.',
        },
      }}
    >
      <div className="board" aria-label="Tablero de contenidos por estado">
        {STATUSES.map((status) => (
          <Column key={status} status={status} count={columns.get(status)!.length} blocked={!!blockedReason(status)}>
            {columns.get(status)!.map((c) => (
              <DraggableCard
                key={c.id}
                item={c}
                to={linkTo(c.id)}
                workspace={workspaces.get(c.workspace_id)}
                assignee={c.assignee_id ? people.get(c.assignee_id) : undefined}
                coverUrl={c.cover ? covers[c.cover.storage_path] : undefined}
                showClient={!single}
              />
            ))}
          </Column>
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging && (
          <ContentCard
            item={dragging}
            to="#"
            className="overlay"
            workspace={workspaces.get(dragging.workspace_id)}
            assignee={dragging.assignee_id ? people.get(dragging.assignee_id) : undefined}
            coverUrl={dragging.cover ? covers[dragging.cover.storage_path] : undefined}
            showClient={!single}
          />
        )}
      </DragOverlay>
    </DndContext>
  );
}

function Column({
  status, count, blocked, children,
}: {
  status: ContentStatus;
  count: number;
  blocked: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status, disabled: blocked });
  return (
    <section ref={setNodeRef} className={`column${isOver && !blocked ? ' over' : ''}${blocked ? ' blocked' : ''}`} aria-labelledby={`col-${status}`}>
      <div className="column-head">
        <StatusDot status={status} />
        <h2 id={`col-${status}`}>{STATUS_LABEL[status]}</h2>
        <span className="count">{count}</span>
      </div>
      <p className="column-hint">{STATUS_HINT[status]}</p>
      <ul className="column-list">{children}</ul>
    </section>
  );
}

function DraggableCard(props: React.ComponentProps<typeof ContentCard>) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: props.item.id });
  return (
    <li>
      <ContentCard
        ref={setNodeRef}
        {...props}
        {...attributes}
        {...listeners}
        role={undefined}
        draggable={false}
        className={isDragging ? 'dragging' : ''}
        aria-roledescription="tarjeta arrastrable"
      />
    </li>
  );
}
