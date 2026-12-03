import React, { useState } from 'react';
import { X, GripVertical, ArrowUp, ArrowDown, ArrowUpToLine, Check, Loader2 } from 'lucide-react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AgencyCRM } from '../../types';

interface CRMReorderModalProps {
  crms: AgencyCRM[];
  onSave: (orderedIds: string[]) => Promise<void>;
  onClose: () => void;
}

interface SortableCRMItemProps {
  crm: AgencyCRM;
  index: number;
  total: number;
  onMoveTop: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

const SortableCRMItem: React.FC<SortableCRMItemProps> = ({
  crm,
  index,
  total,
  onMoveTop,
  onMoveUp,
  onMoveDown,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: crm.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 bg-white px-3.5 py-2.5 rounded-xl border ${
        isDragging ? 'border-brand-dark shadow-lg' : 'border-gray-200'
      }`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing text-gray-400 hover:text-gray-700 p-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-dark"
        aria-label={`Arrastar ${crm.name}`}
      >
        <GripVertical className="w-4 h-4" />
      </button>

      <span className="w-6 text-xs font-mono font-semibold text-gray-400 tabular-nums shrink-0">
        {String(index + 1).padStart(2, '0')}
      </span>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-gray-900 truncate">{crm.name}</p>
        <p className="text-xs text-gray-500">
          {(crm.kanban_stages || []).length} etapas
        </p>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {index > 0 && (
          <button
            type="button"
            onClick={onMoveTop}
            title="Colocar em 1º"
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
          >
            <ArrowUpToLine className="w-3.5 h-3.5" />
            <span>1º</span>
          </button>
        )}
        <button
          type="button"
          onClick={onMoveUp}
          disabled={index === 0}
          title="Subir"
          aria-label={`Subir ${crm.name}`}
          className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 disabled:opacity-30 disabled:pointer-events-none transition-colors"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={index === total - 1}
          title="Descer"
          aria-label={`Descer ${crm.name}`}
          className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 disabled:opacity-30 disabled:pointer-events-none transition-colors"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export const CRMReorderModal: React.FC<CRMReorderModalProps> = ({ crms, onSave, onClose }) => {
  const [items, setItems] = useState<AgencyCRM[]>(crms);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setItems((prev) => {
        const oldIndex = prev.findIndex((i) => i.id === active.id);
        const newIndex = prev.findIndex((i) => i.id === over.id);
        return arrayMove(prev, oldIndex, newIndex);
      });
    }
  };

  const moveItem = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= items.length || fromIndex === toIndex) return;
    setItems((prev) => arrayMove(prev, fromIndex, toIndex));
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(items.map((c) => c.id));
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível salvar a ordem dos CRMs.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[85vh] overflow-hidden border border-gray-200">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-gray-900">Ordenar CRMs</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Arraste ou use os botões para definir a ordem das abas e da tabela.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-full transition-colors"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-2 bg-gray-50/60">
          {error && (
            <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {error}
            </div>
          )}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={items.map((c) => c.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-2">
                {items.map((crm, index) => (
                  <SortableCRMItem
                    key={crm.id}
                    crm={crm}
                    index={index}
                    total={items.length}
                    onMoveTop={() => moveItem(index, 0)}
                    onMoveUp={() => moveItem(index, index - 1)}
                    onMoveDown={() => moveItem(index, index + 1)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </div>

        <div className="px-6 py-4 border-t border-gray-100 bg-white flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-brand-dark text-white text-sm font-semibold hover:bg-black transition-colors inline-flex items-center gap-2 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>{saving ? 'Salvando...' : 'Salvar ordem'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
