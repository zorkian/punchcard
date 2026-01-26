import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getItemTasks } from '../../lib/api';
import type { Item, ItemCategory } from '../../lib/types';
import { StatusBadge } from '../../components/StatusBadge';
import { useCreateChild } from '../../hooks';
import type { OpenForm } from './types';

interface ChildrenSectionProps {
  parentId: string;
  children: Item[] | null;
  openForm: OpenForm;
  setOpenForm: (form: OpenForm) => void;
}

export function ChildrenSection({
  parentId,
  children,
  openForm,
  setOpenForm,
}: ChildrenSectionProps) {
  const createChild = useCreateChild(parentId);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<ItemCategory>('equipment');
  const [description, setDescription] = useState('');

  const showForm = openForm?.type === 'child-add';

  // Reset form state when form closes
  useEffect(() => {
    if (!showForm) {
      setName('');
      setCategory('equipment');
      setDescription('');
    }
  }, [showForm]);

  const categories: ItemCategory[] = ['engine', 'prop', 'equipment', 'other'];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;

    createChild.mutate(
      { name, category, description: description || undefined },
      { onSuccess: () => setOpenForm(null) }
    );
  };

  return (
    <section className="section">
      <div className="section-header">
        <h2>Components</h2>
        <button
          className="btn btn-small"
          onClick={() => setOpenForm(showForm ? null : { type: 'child-add' })}
        >
          {showForm ? 'Cancel' : 'Add Component'}
        </button>
      </div>

      {showForm && (
        <form className="component-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <input
              type="text"
              placeholder="Component name (e.g., IO-540 Engine)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
            />
          </div>
          <div className="form-group">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ItemCategory)}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <input
              type="text"
              placeholder="Description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={createChild.isPending}
          >
            {createChild.isPending ? 'Adding...' : 'Add Component'}
          </button>
        </form>
      )}

      {children && children.length > 0 ? (
        <div className="children-list">
          {children.map((child) => (
            <ChildItem key={child.id} child={child} />
          ))}
        </div>
      ) : (
        !showForm && <p className="empty-text">No components yet.</p>
      )}
    </section>
  );
}

function ChildItem({ child }: { child: Item }) {
  const { data: tasks } = useQuery({
    queryKey: ['item-tasks', child.id, { tree: true }],
    queryFn: () => getItemTasks(child.id, { tree: true }),
  });

  const hasOverdue = tasks?.some((t) => t.status === 'overdue' && !t.is_suppressed) ?? false;
  const hasDueSoon = tasks?.some((t) => t.status === 'due_soon' && !t.is_suppressed) ?? false;

  return (
    <Link to={`/items/${child.id}`} className="child-item">
      <span className="item-category">{child.category}</span>
      <span>{child.name}</span>
      {hasOverdue && <StatusBadge status="overdue" />}
      {!hasOverdue && hasDueSoon && <StatusBadge status="due_soon" />}
    </Link>
  );
}
