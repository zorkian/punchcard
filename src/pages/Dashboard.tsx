import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getItems, getItemTasks, getAllTasks, getLocations, getItemThumbnailUrl, snoozeTask, type TaskWithStatus } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';
import type { Item, Location } from '../lib/types';

export function Dashboard() {
  const [selectedLocationId, setSelectedLocationId] = useState<string>('');

  const { data: locations } = useQuery({
    queryKey: ['locations'],
    queryFn: getLocations,
  });

  const { data: items, isLoading, error } = useQuery({
    queryKey: ['items'],
    queryFn: getItems,
  });

  const { data: allTasks } = useQuery({
    queryKey: ['tasks', { locationId: selectedLocationId || null }],
    queryFn: () => getAllTasks(selectedLocationId ? { locationId: selectedLocationId } : undefined),
  });

  if (isLoading) {
    return <div className="loading">Loading...</div>;
  }

  if (error) {
    return <div className="error">Error: {error.message}</div>;
  }

  if (!items || items.length === 0) {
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

  // Filter tasks that need attention (excluding suppressed tasks)
  const overdueTasks = allTasks?.filter((t) => t.status === 'overdue' && !t.is_suppressed) ?? [];

  // Get tasks coming up in the next 90 days (excluding overdue and suppressed)
  const now = new Date();
  const ninetyDaysOut = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

  const upcomingTasks = (allTasks ?? [])
    .filter((t) => {
      if (t.status === 'overdue') return false;
      if (t.is_suppressed) return false;
      if (!t.due_date) return false;
      const dueDate = new Date(t.due_date);
      return dueDate <= ninetyDaysOut;
    })
    .sort((a, b) => {
      if (!a.due_date || !b.due_date) return 0;
      return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
    });

  // Filter items by selected location
  const filteredItems = selectedLocationId
    ? items.filter((item) => item.location_id === selectedLocationId)
    : items;

  return (
    <div>
      <div className="dashboard-header">
        <h1>Dashboard</h1>
        {locations && locations.length > 0 && (
          <div className="location-filter">
            <label htmlFor="location-select">Location</label>
            <select
              id="location-select"
              value={selectedLocationId}
              onChange={(e) => setSelectedLocationId(e.target.value)}
            >
              <option value="">All Locations</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {overdueTasks.length > 0 && (
        <section className="section tasks-due-section tasks-overdue">
          <h2>Overdue</h2>
          <div className="tasks-due-list">
            {overdueTasks.map((task) => (
              <TaskDueRow key={task.id} task={task} />
            ))}
          </div>
        </section>
      )}

      <section className="section tasks-due-section tasks-upcoming">
        <h2>Coming Up (Next 90 Days)</h2>
        {upcomingTasks.length > 0 ? (
          <div className="tasks-due-list">
            {upcomingTasks.map((task) => (
              <TaskDueRow key={task.id} task={task} />
            ))}
          </div>
        ) : (
          <div className="tasks-due-empty">
            Nothing due in the next 90 days
          </div>
        )}
      </section>

      <ItemsByLocation
        items={filteredItems}
        locations={locations}
        selectedLocationId={selectedLocationId}
      />
    </div>
  );
}

function ItemsByLocation({
  items,
  locations,
  selectedLocationId,
}: {
  items: Item[];
  locations: Location[] | null | undefined;
  selectedLocationId: string;
}) {
  // Group items by location
  const locationMap = new Map<string | null, Item[]>();

  for (const item of items) {
    const key = item.location_id;
    if (!locationMap.has(key)) {
      locationMap.set(key, []);
    }
    locationMap.get(key)!.push(item);
  }

  // Build ordered list of location groups
  const groups: { id: string | null; name: string; items: Item[] }[] = [];

  // Add locations in order (those that have items)
  if (locations) {
    for (const loc of locations) {
      const locItems = locationMap.get(loc.id);
      if (locItems && locItems.length > 0) {
        groups.push({ id: loc.id, name: loc.name, items: locItems });
      }
    }
  }

  // Add items with no location at the end
  const noLocationItems = locationMap.get(null);
  if (noLocationItems && noLocationItems.length > 0) {
    groups.push({ id: null, name: 'No Location', items: noLocationItems });
  }

  if (items.length === 0) {
    return (
      <section className="section">
        <h2>Items</h2>
        <p className="empty-text">No items at this location.</p>
      </section>
    );
  }

  // If filtering by location, don't show location headers
  if (selectedLocationId) {
    return (
      <section className="section">
        <h2>Items</h2>
        <div className="items-grid">
          {items.map((item) => (
            <ItemCard key={item.id} item={item} />
          ))}
        </div>
      </section>
    );
  }

  return (
    <>
      {groups.map((group) => (
        <section key={group.id ?? 'none'} className="section">
          <h2>{group.name}</h2>
          <div className="items-grid">
            {group.items.map((item) => (
              <ItemCard key={item.id} item={item} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function TaskDueRow({ task }: { task: TaskWithStatus }) {
  const [showSnoozeMenu, setShowSnoozeMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const snoozeMutation = useMutation({
    mutationFn: (days: number) => snoozeTask(task.id, days),
    onSuccess: () => {
      // Invalidate all task-related queries
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['item-tasks'] });
      setShowSnoozeMenu(false);
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to snooze task');
    },
  });

  // Close menu when clicking outside
  useEffect(() => {
    if (!showSnoozeMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowSnoozeMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showSnoozeMenu]);

  const dueText = task.due_date
    ? `Due ${new Date(task.due_date).toLocaleDateString()}`
    : task.due_usage
    ? `Due at ${task.due_usage} ${task.interval_usage_unit}`
    : '';

  return (
    <div className="task-due-row">
      <Link to={`/items/${task.item_id}`} className="task-due-info">
        <StatusBadge status={task.status} />
        <span className="task-due-name">{task.name}</span>
        <span className="task-due-item">
          {!!task.item_is_personal && <span className="personal-icon">🔒</span>}
          {task.item_name}
        </span>
      </Link>
      <div className="task-due-actions">
        <span className="task-due-date">{dueText}</span>
        <div className="snooze-dropdown" ref={menuRef}>
          <button
            className="btn btn-small btn-secondary"
            onClick={() => setShowSnoozeMenu(!showSnoozeMenu)}
            disabled={snoozeMutation.isPending}
          >
            {snoozeMutation.isPending ? '...' : 'Snooze'}
          </button>
          {showSnoozeMenu && (
            <div className="snooze-dropdown-menu">
              <button onClick={() => snoozeMutation.mutate(7)}>7 days</button>
              <button onClick={() => snoozeMutation.mutate(14)}>14 days</button>
              <button onClick={() => snoozeMutation.mutate(30)}>30 days</button>
              <button onClick={() => snoozeMutation.mutate(90)}>90 days</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ItemCard({ item }: { item: Item }) {
  // Include tasks from child items to cascade status up
  const { data: tasks } = useQuery({
    queryKey: ['item-tasks', item.id, { tree: true }],
    queryFn: () => getItemTasks(item.id, { tree: true }),
  });

  const overdueCount = tasks?.filter((t) => t.status === 'overdue' && !t.is_suppressed).length ?? 0;
  const dueSoonCount = tasks?.filter((t) => t.status === 'due_soon' && !t.is_suppressed).length ?? 0;

  return (
    <Link to={`/items/${item.id}`} className="item-card">
      <div className="item-card-content">
        {item.thumbnail_r2_key && (
          <div className="item-card-thumbnail">
            <img src={getItemThumbnailUrl(item.id, { w: 192, h: 192 })} alt="" />
          </div>
        )}
        <div className="item-card-body">
          <div className="item-card-header">
            <span className="item-category">{item.category}</span>
            {!!item.is_personal && <span className="personal-badge">Personal</span>}
            {overdueCount > 0 && (
              <StatusBadge status="overdue" />
            )}
            {overdueCount === 0 && dueSoonCount > 0 && (
              <StatusBadge status="due_soon" />
            )}
          </div>
          <h3>{item.name}</h3>
          <div className="item-card-footer">
            {tasks && (
              <span className="task-count">
                {tasks.length} task{tasks.length !== 1 ? 's' : ''}
              </span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
