import { Link } from 'react-router-dom';
import { useAsync } from '../lib/hooks';
import { getItems, getItemTasks, type TaskWithStatus } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';
import type { Item } from '../lib/types';

export function Dashboard() {
  const { data: items, status, error } = useAsync(getItems, []);

  if (status === 'loading' || status === 'idle') {
    return <div className="loading">Loading...</div>;
  }

  if (status === 'error') {
    return <div className="error">Error: {error.message}</div>;
  }

  if (items.length === 0) {
    return (
      <div className="empty-state">
        <h2>No items yet</h2>
        <p>Add your first vehicle, property, or equipment to start tracking maintenance.</p>
        <Link to="/items/new" className="btn btn-primary">
          Add Item
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1>Dashboard</h1>
      <div className="items-grid">
        {items.map((item) => (
          <ItemCard key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}

function ItemCard({ item }: { item: Item }) {
  // Include tasks from child items to cascade status up
  const { data: tasks } = useAsync(() => getItemTasks(item.id, { tree: true }), [item.id]);

  const overdueCount = tasks?.filter((t) => t.status === 'overdue').length ?? 0;
  const dueSoonCount = tasks?.filter((t) => t.status === 'due_soon').length ?? 0;

  return (
    <Link to={`/items/${item.id}`} className="item-card">
      <div className="item-card-header">
        <span className="item-category">{item.category}</span>
        {overdueCount > 0 && (
          <StatusBadge status="overdue" />
        )}
        {overdueCount === 0 && dueSoonCount > 0 && (
          <StatusBadge status="due_soon" />
        )}
      </div>
      <h3>{item.name}</h3>
      {item.description && <p className="item-description">{item.description}</p>}
      <div className="item-card-footer">
        {tasks && (
          <span className="task-count">
            {tasks.length} task{tasks.length !== 1 ? 's' : ''}
          </span>
        )}
      </div>
    </Link>
  );
}
