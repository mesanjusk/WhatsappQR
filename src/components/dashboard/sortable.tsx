"use client";

import * as React from "react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Drag-and-drop list (mouse, touch with long-press, and keyboard: Space to
 * pick up, arrows to move). Calls onReorder with the new id order.
 */
export function SortableList<T extends { _id: string }>({ items, onReorder, render, disabled }: {
  items: T[];
  onReorder: (ids: string[], items: T[]) => void;
  render: (item: T, handle: React.ReactNode) => React.ReactNode;
  disabled?: boolean;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = items.findIndex((i) => i._id === e.active.id);
    const to = items.findIndex((i) => i._id === e.over!.id);
    const next = arrayMove(items, from, to);
    onReorder(next.map((i) => i._id), next);
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={items.map((i) => i._id)} strategy={verticalListSortingStrategy} disabled={disabled}>
        {items.map((item) => <Row key={item._id} id={item._id} disabled={disabled}>{(handle) => render(item, handle)}</Row>)}
      </SortableContext>
    </DndContext>
  );
}

function Row({ id, children, disabled }: { id: string; children: (handle: React.ReactNode) => React.ReactNode; disabled?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  const handle = (
    <button type="button" className={cn("flex size-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing", disabled && "invisible")} aria-label="Drag to reorder" {...attributes} {...listeners}>
      <GripVertical className="size-4" />
    </button>
  );
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn(isDragging && "relative z-10 opacity-80 shadow-lg")}>
      {children(handle)}
    </div>
  );
}
