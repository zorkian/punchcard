import { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getItemWithReadings,
  getItemTasks,
  getItemChildren,
  getItemReadings,
  getTaskCompletions,
  getLocations,
  createCompletion,
  createReading,
  createItem,
  createTask,
  createLocation,
  updateItem,
  updateTask,
  deleteItem,
  deleteTask,
  uploadItemThumbnail,
  deleteItemThumbnail,
  getItemThumbnailUrl,
  setBaseline,
  snoozeTask,
  unsnoozeTask,
  type TaskWithStatus,
} from '../lib/api';
import type { Completion, Reading, EffectiveReading, Item, ItemCategory, IntervalType } from '../lib/types';
import { StatusBadge } from '../components/StatusBadge';

// Single source of truth for which form is open
type OpenForm =
  | null
  | { type: 'item-edit' }
  | { type: 'reading-new' }
  | { type: 'reading-edit'; meterType: string }
  | { type: 'child-add' }
  | { type: 'task-add' }
  | { type: 'task-edit'; taskId: string }
  | { type: 'task-complete'; taskId: string }
  | { type: 'task-set-last-done'; taskId: string };

export function ItemDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: itemData, isLoading, error } = useQuery({
    queryKey: ['item', id],
    queryFn: () => getItemWithReadings(id!),
    enabled: !!id,
  });
  const item = itemData?.item ?? null;
  const effectiveReadings = itemData?.effective_readings ?? null;

  const { data: tasks } = useQuery({
    queryKey: ['item-tasks', id],
    queryFn: () => getItemTasks(id!),
    enabled: !!id,
  });

  const { data: children } = useQuery({
    queryKey: ['item-children', id],
    queryFn: () => getItemChildren(id!),
    enabled: !!id,
  });

  const { data: readings } = useQuery({
    queryKey: ['item-readings', id],
    queryFn: () => getItemReadings(id!),
    enabled: !!id,
  });

  const { data: parentData } = useQuery({
    queryKey: ['item', item?.parent_id],
    queryFn: () => getItemWithReadings(item!.parent_id!),
    enabled: !!item?.parent_id,
  });
  const parent = parentData?.item ?? null;

  const { data: locations } = useQuery({
    queryKey: ['locations'],
    queryFn: getLocations,
  });

  // Single state for which form is open
  const [openForm, setOpenForm] = useState<OpenForm>(null);

  // Item edit form state
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editLocationId, setEditLocationId] = useState<string>('');
  const [editIsPersonal, setEditIsPersonal] = useState(false);
  const [showNewLocation, setShowNewLocation] = useState(false);
  const [newLocationName, setNewLocationName] = useState('');

  // Reset state when navigating to a different item
  useEffect(() => {
    setOpenForm(null);
    setEditName('');
    setEditDescription('');
    setEditUrl('');
    setEditLocationId('');
    setEditIsPersonal(false);
    setShowNewLocation(false);
    setNewLocationName('');
  }, [id]);

  // Mutations
  const createLocationMutation = useMutation({
    mutationFn: (name: string) => createLocation(name),
    onSuccess: (location) => {
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      setEditLocationId(location.id);
      setNewLocationName('');
      setShowNewLocation(false);
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to create location');
    },
  });

  const updateItemMutation = useMutation({
    mutationFn: (data: Parameters<typeof updateItem>[1]) => updateItem(item!.id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['item', id] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
      setOpenForm(null);
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to update item');
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: () => deleteItem(item!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      setOpenForm(null);
      navigate(parent ? `/items/${parent.id}` : '/');
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to delete item');
    },
  });

  const uploadThumbnailMutation = useMutation({
    mutationFn: (file: File) => uploadItemThumbnail(item!.id, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['item', id] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to upload thumbnail');
    },
  });

  const deleteThumbnailMutation = useMutation({
    mutationFn: () => deleteItemThumbnail(item!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['item', id] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to remove thumbnail');
    },
  });

  const startEditing = () => {
    if (!item) return;
    setEditName(item.name);
    setEditDescription(item.description || '');
    setEditUrl(item.url || '');
    setEditLocationId(item.location_id || '');
    setEditIsPersonal(!!item.is_personal);
    setOpenForm({ type: 'item-edit' });
  };

  const cancelEditing = () => {
    setOpenForm(null);
    setEditName('');
    setEditDescription('');
    setEditUrl('');
    setEditLocationId('');
    setEditIsPersonal(false);
    setShowNewLocation(false);
    setNewLocationName('');
  };

  const handleAddLocation = () => {
    if (!newLocationName.trim()) return;
    createLocationMutation.mutate(newLocationName.trim());
  };

  const saveEditing = () => {
    if (!item || !editName.trim()) return;
    updateItemMutation.mutate({
      name: editName.trim(),
      description: editDescription.trim() || undefined,
      url: editUrl.trim() || null,
      ...(!item.parent_id && {
        location_id: editLocationId || null,
        is_personal: editIsPersonal,
      }),
    });
  };

  const handleDeleteItem = () => {
    if (!item) return;
    const confirmed = window.confirm(
      `Are you sure you want to delete "${item.name}"?\n\nThis will also delete all tasks, completions, and child items.`
    );
    if (!confirmed) return;
    deleteItemMutation.mutate();
  };

  const handleThumbnailUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !item) return;
    e.target.value = '';
    uploadThumbnailMutation.mutate(file);
  };

  const handleDeleteThumbnail = () => {
    if (!item) return;
    deleteThumbnailMutation.mutate();
  };

  if (isLoading) {
    return <div className="loading">Loading...</div>;
  }

  if (error) {
    return <div className="error">Error: {error.message}</div>;
  }

  if (!item) {
    return <div className="error">Item not found</div>;
  }

  const isEditingItem = openForm?.type === 'item-edit';
  const isSaving = updateItemMutation.isPending;
  const isDeleting = deleteItemMutation.isPending;
  const isUploadingThumbnail = uploadThumbnailMutation.isPending || deleteThumbnailMutation.isPending;

  return (
    <div>
      <nav className="breadcrumb">
        <Link to="/">Dashboard</Link>
        {parent && (
          <>
            <span className="breadcrumb-sep">›</span>
            <Link to={`/items/${parent.id}`}>{parent.name}</Link>
          </>
        )}
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-current">{item.name}</span>
      </nav>

      <header className="item-header">
        <div className="item-header-content">
          <div className="item-header-text">
            <span className="item-category">{item.category}</span>
            {isEditingItem ? (
          <div className="item-edit-form">
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="edit-name-input"
              autoFocus
              required
            />
            <input
              type="text"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              placeholder="Description (optional)"
              className="edit-description-input"
            />
            <input
              type="url"
              value={editUrl}
              onChange={(e) => setEditUrl(e.target.value)}
              placeholder="URL (optional)"
              className="edit-url-input"
            />
            {!item.parent_id && (
              <div className="edit-location-row">
                <label>Location</label>
                {!showNewLocation ? (
                  <div className="location-select-row">
                    <select
                      value={editLocationId}
                      onChange={(e) => setEditLocationId(e.target.value)}
                    >
                      <option value="">No location</option>
                      {locations?.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-small btn-secondary"
                      onClick={() => setShowNewLocation(true)}
                    >
                      + New
                    </button>
                  </div>
                ) : (
                  <div className="location-select-row">
                    <input
                      type="text"
                      value={newLocationName}
                      onChange={(e) => setNewLocationName(e.target.value)}
                      placeholder="Location name"
                    />
                    <button
                      type="button"
                      className="btn btn-small btn-primary"
                      onClick={handleAddLocation}
                      disabled={!newLocationName.trim() || createLocationMutation.isPending}
                    >
                      {createLocationMutation.isPending ? '...' : 'Add'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-small btn-secondary"
                      onClick={() => {
                        setShowNewLocation(false);
                        setNewLocationName('');
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
            {!item.parent_id && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={editIsPersonal}
                  onChange={(e) => setEditIsPersonal(e.target.checked)}
                />
                <span>Personal item (only visible to you)</span>
              </label>
            )}
            <div className="edit-actions">
              <button
                className="btn btn-primary btn-small"
                onClick={saveEditing}
                disabled={isSaving || !editName.trim()}
              >
                {isSaving ? 'Saving...' : 'Save'}
              </button>
              <button
                className="btn btn-secondary btn-small"
                onClick={cancelEditing}
                disabled={isSaving}
              >
                Cancel
              </button>
              <button
                className="btn btn-small btn-danger btn-delete"
                onClick={handleDeleteItem}
                disabled={isSaving || isDeleting}
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <h1 className="item-title clickable" onClick={startEditing} title="Click to edit">
              {item.name}
              {!!item.is_personal && <span className="personal-badge">Personal</span>}
            </h1>
            {item.description && (
              <p className="item-description clickable" onClick={startEditing} title="Click to edit">
                {item.description}
              </p>
            )}
            {!item.description && (
              <p className="item-description-empty clickable" onClick={startEditing} title="Click to add description">
                Add description...
              </p>
            )}
            {item.url && (
              <p className="item-url">
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                  {item.url}
                </a>
              </p>
            )}
            {!item.parent_id && (
              <p className="item-location clickable" onClick={startEditing} title="Click to edit">
                {item.location_id
                  ? locations?.find((l) => l.id === item.location_id)?.name || 'Unknown location'
                  : 'No location set'}
              </p>
            )}
          </>
        )}
          </div>
          {!item.parent_id && (
            <div className="item-thumbnail-section">
              {item.thumbnail_r2_key ? (
                <div className="item-thumbnail">
                  <img src={getItemThumbnailUrl(item.id, { w: 240, h: 240 })} alt="" />
                  <div className="thumbnail-actions">
                    <label className="btn btn-small btn-secondary thumbnail-btn">
                      {isUploadingThumbnail ? '...' : 'Change'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/gif,image/webp"
                        onChange={handleThumbnailUpload}
                        disabled={isUploadingThumbnail}
                        hidden
                      />
                    </label>
                    <button
                      className="btn btn-small btn-secondary thumbnail-btn"
                      onClick={handleDeleteThumbnail}
                      disabled={isUploadingThumbnail}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <label className="item-thumbnail-placeholder">
                  {isUploadingThumbnail ? (
                    <span>Uploading...</span>
                  ) : (
                    <>
                      <span className="thumbnail-icon">+</span>
                      <span>Add Photo</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    onChange={handleThumbnailUpload}
                    disabled={isUploadingThumbnail}
                    hidden
                  />
                </label>
              )}
            </div>
          )}
        </div>
      </header>

      <ReadingsSection
        itemId={id!}
        item={item}
        parent={parent}
        readings={readings ?? null}
        effectiveReadings={effectiveReadings}
        openForm={openForm}
        setOpenForm={setOpenForm}
      />

      <ChildrenSection
        parentId={id!}
        children={children ?? null}
        openForm={openForm}
        setOpenForm={setOpenForm}
      />

      <TasksSection
        itemId={id!}
        tasks={tasks ?? null}
        readings={readings ?? null}
        effectiveReadings={effectiveReadings}
        openForm={openForm}
        setOpenForm={setOpenForm}
      />
    </div>
  );
}

function ReadingsSection({
  itemId,
  item,
  parent,
  readings,
  effectiveReadings,
  openForm,
  setOpenForm,
}: {
  itemId: string;
  item: Item | null;
  parent: Item | null;
  readings: Reading[] | null;
  effectiveReadings: EffectiveReading[] | null;
  openForm: OpenForm;
  setOpenForm: (form: OpenForm) => void;
}) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState('');
  const [newMeterType, setNewMeterType] = useState('');

  const isNewForm = openForm?.type === 'reading-new';
  const editingType = openForm?.type === 'reading-edit' ? openForm.meterType : null;

  const isChildItem = !!item?.parent_id;
  const hasSmoh = effectiveReadings?.some((r) => r.smoh !== null) ?? false;

  useEffect(() => {
    if (!isNewForm && !editingType) {
      setValue('');
      setNewMeterType('');
    }
  }, [isNewForm, editingType]);

  const createReadingMutation = useMutation({
    mutationFn: (data: { meter_type: string; value: number }) => createReading(itemId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['item-readings', itemId] });
      queryClient.invalidateQueries({ queryKey: ['item-tasks', itemId] });
      queryClient.invalidateQueries({ queryKey: ['item', itemId] });
      setValue('');
      setNewMeterType('');
      setOpenForm(null);
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to save reading');
    },
  });

  const setBaselineMutation = useMutation({
    mutationFn: (data: { meterType: string; value?: number }) => setBaseline(itemId, data.meterType, data.value),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['item', itemId] });
      queryClient.invalidateQueries({ queryKey: ['item-tasks', itemId] });
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to update baseline');
    },
  });

  const handleSubmit = (e: React.FormEvent, meterType: string) => {
    e.preventDefault();
    if (!meterType || !value) return;
    createReadingMutation.mutate({ meter_type: meterType, value: parseFloat(value) });
  };

  const handleRecordOverhaul = (meterType: string) => {
    if (!window.confirm(`Record overhaul for ${meterType}? This will reset the SMOH to 0.`)) {
      return;
    }
    setBaselineMutation.mutate({ meterType });
  };

  const handleAdjustBaseline = (meterType: string, currentBaseline: number | null) => {
    const newValue = window.prompt(
      `Adjust baseline for ${meterType}:`,
      (currentBaseline ?? 0).toString()
    );
    if (newValue === null) return;

    const parsed = parseFloat(newValue);
    if (isNaN(parsed)) {
      alert('Please enter a valid number');
      return;
    }
    setBaselineMutation.mutate({ meterType, value: parsed });
  };

  const startEditing = (type: string, currentValue: number) => {
    setValue(currentValue.toString());
    setOpenForm({ type: 'reading-edit', meterType: type });
  };

  const cancelEditing = () => {
    setOpenForm(null);
    setValue('');
    setNewMeterType('');
  };

  if (isChildItem && effectiveReadings) {
    const primaryMeterType = effectiveReadings[0]?.meter_type;
    const primaryBaseline = effectiveReadings[0]?.baseline;

    return (
      <section className="section readings-section">
        <div className="section-header">
          <h2>{hasSmoh ? 'Time Since Overhaul' : 'Current Readings'}</h2>
          {hasSmoh && primaryMeterType && (
            <div className="section-header-actions">
              <button
                className="btn btn-small btn-secondary"
                onClick={() => handleRecordOverhaul(primaryMeterType)}
                disabled={setBaselineMutation.isPending}
              >
                Record Overhaul
              </button>
              <button
                className="btn btn-small btn-link"
                onClick={() => handleAdjustBaseline(primaryMeterType, primaryBaseline)}
                disabled={setBaselineMutation.isPending}
                title={`Current baseline: ${primaryBaseline ?? 0}`}
              >
                Adjust
              </button>
            </div>
          )}
        </div>

        {effectiveReadings.length > 0 ? (
          <div className="readings-grid">
            {effectiveReadings.map((r) => (
              <div key={r.meter_type} className="reading-card">
                <div className="reading-value">
                  {hasSmoh
                    ? (r.smoh ?? 0).toLocaleString()
                    : r.parent_value.toLocaleString()}
                </div>
                <div className="reading-type">
                  {r.meter_type}
                  {hasSmoh && ' SMOH'}
                </div>
                <div className="reading-date">
                  as of {new Date(r.recorded_at).toLocaleDateString()}
                </div>
              </div>
            ))}
            {hasSmoh && effectiveReadings.map((r) => (
              <div key={`parent-${r.meter_type}`} className="reading-card reading-card-muted">
                <div className="reading-value">
                  {r.parent_value.toLocaleString()}
                </div>
                <div className="reading-type">
                  {parent?.name || 'parent'} {r.meter_type}
                </div>
                <div className="reading-date">
                  as of {new Date(r.recorded_at).toLocaleDateString()}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="empty-text">
            No readings on parent item. Add readings to {parent?.name || 'the parent item'} first.
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="section readings-section">
      <div className="section-header">
        <h2>Current Readings</h2>
        {!isNewForm && !editingType && (
          <button
            className="btn btn-small"
            onClick={() => setOpenForm({ type: 'reading-new' })}
          >
            + New Reading
          </button>
        )}
        {(isNewForm || editingType) && (
          <button className="btn btn-small" onClick={cancelEditing}>
            Cancel
          </button>
        )}
      </div>

      {readings && readings.length > 0 ? (
        <div className="readings-grid">
          {readings.map((r) => (
            <div key={r.meter_type} className="reading-card">
              {editingType === r.meter_type ? (
                <form onSubmit={(e) => handleSubmit(e, r.meter_type)} className="reading-edit-form">
                  <input
                    type="number"
                    step="0.1"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    autoFocus
                    required
                  />
                  <button
                    type="submit"
                    className="btn btn-small btn-primary"
                    disabled={createReadingMutation.isPending}
                  >
                    {createReadingMutation.isPending ? '...' : 'Save'}
                  </button>
                </form>
              ) : (
                <div
                  className="reading-value clickable"
                  onClick={() => startEditing(r.meter_type, r.value)}
                  title="Click to update"
                >
                  {r.value.toLocaleString()}
                </div>
              )}
              <div className="reading-type">{r.meter_type}</div>
              <div className="reading-date">
                as of {new Date(r.recorded_at).toLocaleDateString()}
              </div>
            </div>
          ))}
        </div>
      ) : (
        !isNewForm && <p className="empty-text">No readings recorded yet.</p>
      )}

      {isNewForm && (
        <form className="reading-form" onSubmit={(e) => handleSubmit(e, newMeterType)}>
          <div className="form-row">
            <input
              type="text"
              placeholder="Type (e.g., hours, miles)"
              value={newMeterType}
              onChange={(e) => setNewMeterType(e.target.value)}
              autoFocus
              required
            />
            <input
              type="number"
              step="0.1"
              placeholder="Value"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
            />
            <button
              type="submit"
              className="btn btn-small btn-primary"
              disabled={createReadingMutation.isPending}
            >
              {createReadingMutation.isPending ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function ChildrenSection({
  parentId,
  children,
  openForm,
  setOpenForm,
}: {
  parentId: string;
  children: Item[] | null;
  openForm: OpenForm;
  setOpenForm: (form: OpenForm) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ItemCategory>('equipment');
  const [description, setDescription] = useState('');

  const showForm = openForm?.type === 'child-add';

  useEffect(() => {
    if (!showForm) {
      setName('');
      setCategory('equipment');
      setDescription('');
    }
  }, [showForm]);

  const createChildMutation = useMutation({
    mutationFn: () => createItem({
      name,
      category,
      description: description || undefined,
      parent_id: parentId,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['item-children', parentId] });
      setName('');
      setCategory('equipment');
      setDescription('');
      setOpenForm(null);
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to add component');
    },
  });

  const categories: ItemCategory[] = ['engine', 'prop', 'equipment', 'other'];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;
    createChildMutation.mutate();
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
            disabled={createChildMutation.isPending}
          >
            {createChildMutation.isPending ? 'Adding...' : 'Add Component'}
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

function TasksSection({
  itemId,
  tasks,
  readings,
  effectiveReadings,
  openForm,
  setOpenForm,
}: {
  itemId: string;
  tasks: TaskWithStatus[] | null;
  readings: Reading[] | null;
  effectiveReadings: EffectiveReading[] | null;
  openForm: OpenForm;
  setOpenForm: (form: OpenForm) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [taskUrl, setTaskUrl] = useState('');
  const [intervalType, setIntervalType] = useState<IntervalType>('calendar');
  const [intervalMonths, setIntervalMonths] = useState('12');
  const [intervalDays, setIntervalDays] = useState('');
  const [intervalUsageValue, setIntervalUsageValue] = useState('');
  const [intervalUsageUnit, setIntervalUsageUnit] = useState('hours');
  const [dueDate, setDueDate] = useState('');

  const showForm = openForm?.type === 'task-add';

  useEffect(() => {
    if (!showForm) {
      setName('');
      setDescription('');
      setTaskUrl('');
      setIntervalType('calendar');
      setIntervalMonths('12');
      setIntervalDays('');
      setIntervalUsageValue('');
      setIntervalUsageUnit('hours');
      setDueDate('');
    }
  }, [showForm]);

  const createTaskMutation = useMutation({
    mutationFn: () => createTask(itemId, {
      name,
      description: description || undefined,
      url: taskUrl || undefined,
      interval_type: intervalType,
      interval_months: intervalMonths ? parseInt(intervalMonths) : undefined,
      interval_days: intervalDays ? parseInt(intervalDays) : undefined,
      interval_usage_value: intervalUsageValue ? parseFloat(intervalUsageValue) : undefined,
      interval_usage_unit: intervalUsageValue ? intervalUsageUnit : undefined,
      due_date: dueDate || undefined,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['item-tasks', itemId] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      setName('');
      setDescription('');
      setTaskUrl('');
      setIntervalType('calendar');
      setIntervalMonths('12');
      setIntervalDays('');
      setIntervalUsageValue('');
      setIntervalUsageUnit('hours');
      setDueDate('');
      setOpenForm(null);
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to add task');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;
    createTaskMutation.mutate();
  };

  const showCalendarFields = ['calendar', 'calendar_or_usage'].includes(intervalType);
  const showDaysFields = ['days', 'days_or_usage'].includes(intervalType);
  const showUsageFields = ['usage', 'calendar_or_usage', 'days_or_usage'].includes(intervalType);

  return (
    <section className="section">
      <div className="section-header">
        <h2>Maintenance Tasks</h2>
        <button
          className="btn btn-small"
          onClick={() => setOpenForm(showForm ? null : { type: 'task-add' })}
        >
          {showForm ? 'Cancel' : 'Add Task'}
        </button>
      </div>

      {showForm && (
        <form className="task-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <input
              type="text"
              placeholder="Task name (e.g., Oil Change)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
            />
          </div>
          <div className="form-group">
            <input
              type="text"
              placeholder="Description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="form-group">
            <input
              type="url"
              placeholder="URL (optional)"
              value={taskUrl}
              onChange={(e) => setTaskUrl(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>Interval Type</label>
            <select
              value={intervalType}
              onChange={(e) => setIntervalType(e.target.value as IntervalType)}
            >
              <option value="once">One-time</option>
              <option value="expiration">Expiration date</option>
              <option value="calendar">Calendar (months)</option>
              <option value="days">Days</option>
              <option value="usage">Usage-based</option>
              <option value="calendar_or_usage">Calendar or Usage</option>
              <option value="days_or_usage">Days or Usage</option>
            </select>
          </div>

          {intervalType === 'once' && (
            <div className="form-group">
              <label>Due Date (optional)</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          )}

          {intervalType === 'expiration' && (
            <div className="form-group">
              <label>Expiration Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
              />
            </div>
          )}

          {showCalendarFields && (
            <div className="form-group">
              <label>Every N months</label>
              <input
                type="number"
                min="1"
                placeholder="12"
                value={intervalMonths}
                onChange={(e) => setIntervalMonths(e.target.value)}
              />
            </div>
          )}

          {showDaysFields && (
            <div className="form-group">
              <label>Every N days</label>
              <input
                type="number"
                min="1"
                placeholder="90"
                value={intervalDays}
                onChange={(e) => setIntervalDays(e.target.value)}
              />
            </div>
          )}

          {showUsageFields && (
            <div className="form-row">
              <div className="form-group" style={{ flex: 1 }}>
                <label>Every N</label>
                <input
                  type="number"
                  min="1"
                  step="0.1"
                  placeholder="100"
                  value={intervalUsageValue}
                  onChange={(e) => setIntervalUsageValue(e.target.value)}
                />
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label>Unit</label>
                <input
                  type="text"
                  placeholder="hours"
                  value={intervalUsageUnit}
                  onChange={(e) => setIntervalUsageUnit(e.target.value)}
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={createTaskMutation.isPending}
          >
            {createTaskMutation.isPending ? 'Adding...' : 'Add Task'}
          </button>
        </form>
      )}

      {tasks && tasks.length > 0 ? (
        <div className="tasks-list">
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              readings={readings}
              effectiveReadings={effectiveReadings}
              openForm={openForm}
              setOpenForm={setOpenForm}
            />
          ))}
        </div>
      ) : (
        !showForm && <p className="empty-text">No tasks yet.</p>
      )}
    </section>
  );
}

function TaskRow({
  task,
  readings,
  effectiveReadings,
  openForm,
  setOpenForm,
}: {
  task: TaskWithStatus;
  readings: Reading[] | null;
  effectiveReadings: EffectiveReading[] | null;
  openForm: OpenForm;
  setOpenForm: (form: OpenForm) => void;
}) {
  const queryClient = useQueryClient();

  let currentReading: number | undefined;
  if (task.interval_usage_unit) {
    const effectiveReading = effectiveReadings?.find(
      (r) => r.meter_type === task.interval_usage_unit
    );
    if (effectiveReading) {
      currentReading = effectiveReading.parent_value;
    } else {
      currentReading = readings?.find(
        (r) => r.meter_type === task.interval_usage_unit
      )?.value;
    }
  }

  const [showHistory, setShowHistory] = useState(false);
  const [completions, setCompletions] = useState<Completion[] | null>(null);

  const [completedDate, setCompletedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [meterReading, setMeterReading] = useState('');
  const [newExpirationDate, setNewExpirationDate] = useState('');

  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTaskUrl, setEditTaskUrl] = useState('');

  const [lastDoneDate, setLastDoneDate] = useState('');
  const [lastDoneMeterReading, setLastDoneMeterReading] = useState('');

  const isEditing = openForm?.type === 'task-edit' && openForm.taskId === task.id;
  const showCompletionForm = openForm?.type === 'task-complete' && openForm.taskId === task.id;
  const showSetLastDone = openForm?.type === 'task-set-last-done' && openForm.taskId === task.id;

  useEffect(() => {
    if (!isEditing) {
      setEditName('');
      setEditDescription('');
      setEditTaskUrl('');
    }
  }, [isEditing]);

  useEffect(() => {
    if (!showCompletionForm) {
      setCompletedDate('');
      setNotes('');
      setMeterReading('');
      setNewExpirationDate('');
    }
  }, [showCompletionForm]);

  useEffect(() => {
    if (!showSetLastDone) {
      setLastDoneDate('');
      setLastDoneMeterReading('');
    }
  }, [showSetLastDone]);

  const invalidateTaskQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['item-tasks'] });
    queryClient.invalidateQueries({ queryKey: ['tasks'] });
  };

  const updateTaskMutation = useMutation({
    mutationFn: (data: Parameters<typeof updateTask>[1]) => updateTask(task.id, data),
    onSuccess: () => {
      invalidateTaskQueries();
      setOpenForm(null);
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to update task');
    },
  });

  const deleteTaskMutation = useMutation({
    mutationFn: () => deleteTask(task.id),
    onSuccess: () => {
      invalidateTaskQueries();
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to delete task');
    },
  });

  const createCompletionMutation = useMutation({
    mutationFn: (data: Parameters<typeof createCompletion>[1]) => createCompletion(task.id, data),
    onSuccess: () => {
      invalidateTaskQueries();
      queryClient.invalidateQueries({ queryKey: ['item-readings'] });
      queryClient.invalidateQueries({ queryKey: ['item'] });
      setOpenForm(null);
      setCompletions(null);
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to log completion');
    },
  });

  const snoozeMutation = useMutation({
    mutationFn: (days: number) => snoozeTask(task.id, days),
    onSuccess: () => {
      invalidateTaskQueries();
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to snooze task');
    },
  });

  const unsnoozeMutation = useMutation({
    mutationFn: () => unsnoozeTask(task.id),
    onSuccess: () => {
      invalidateTaskQueries();
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to unsnooze task');
    },
  });

  const startEditing = () => {
    setEditName(task.name);
    setEditDescription(task.description || '');
    setEditTaskUrl(task.url || '');
    setOpenForm({ type: 'task-edit', taskId: task.id });
  };

  const cancelEditing = () => {
    setOpenForm(null);
    setEditName('');
    setEditDescription('');
    setEditTaskUrl('');
  };

  const saveEditing = () => {
    if (!editName.trim()) return;
    updateTaskMutation.mutate({
      name: editName.trim(),
      description: editDescription.trim() || undefined,
      url: editTaskUrl.trim() || null,
    });
  };

  const handleDeleteTask = () => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${task.name}"?\n\nThis will also delete all completion history.`
    );
    if (!confirmed) return;
    deleteTaskMutation.mutate();
  };

  const loadHistory = async () => {
    if (completions === null) {
      const data = await getTaskCompletions(task.id);
      setCompletions(data);
    }
    setShowHistory(!showHistory);
  };

  const openCompletionForm = () => {
    setCompletedDate(new Date().toISOString().split('T')[0]);
    if (currentReading !== undefined) {
      setMeterReading(currentReading.toString());
    }
    setOpenForm({ type: 'task-complete', taskId: task.id });
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();

    const completedAt = completedDate
      ? new Date(completedDate + 'T23:59:59').toISOString()
      : undefined;

    await createCompletionMutation.mutateAsync({
      completed_at: completedAt,
      notes: notes || undefined,
      meter_reading: meterReading ? parseFloat(meterReading) : undefined,
      meter_type: task.interval_usage_unit || undefined,
    });

    if (task.interval_type === 'expiration' && newExpirationDate) {
      await updateTaskMutation.mutateAsync({ due_date: newExpirationDate });
    }
  };

  const handleSetLastDone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lastDoneDate) return;

    const date = new Date(lastDoneDate + 'T23:59:59');
    createCompletionMutation.mutate({
      completed_at: date.toISOString(),
      notes: 'Initial completion (set retroactively)',
      meter_reading: lastDoneMeterReading ? parseFloat(lastDoneMeterReading) : undefined,
      meter_type: task.interval_usage_unit || undefined,
    });
  };

  const isSaving = updateTaskMutation.isPending;
  const isDeleting = deleteTaskMutation.isPending;
  const isSubmitting = createCompletionMutation.isPending;
  const isSnoozing = snoozeMutation.isPending || unsnoozeMutation.isPending;

  return (
    <div className="task-row">
      <div className="task-info">
        {isEditing ? (
          <div className="task-edit-form">
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="edit-task-name-input"
              autoFocus
              required
            />
            <input
              type="text"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              placeholder="Description (optional)"
              className="edit-task-description-input"
            />
            <input
              type="url"
              value={editTaskUrl}
              onChange={(e) => setEditTaskUrl(e.target.value)}
              placeholder="URL (optional)"
              className="edit-task-url-input"
            />
            <div className="edit-actions">
              <button
                className="btn btn-primary btn-small"
                onClick={saveEditing}
                disabled={isSaving || !editName.trim()}
              >
                {isSaving ? 'Saving...' : 'Save'}
              </button>
              <button
                className="btn btn-secondary btn-small"
                onClick={cancelEditing}
                disabled={isSaving}
              >
                Cancel
              </button>
              <button
                className="btn btn-small btn-danger btn-delete"
                onClick={handleDeleteTask}
                disabled={isSaving || isDeleting}
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="task-header">
              <strong className="task-name clickable" onClick={startEditing} title="Click to edit">
                {task.name}
              </strong>
              <StatusBadge
                status={task.status}
                suppressed={task.is_suppressed}
                suppressedUntil={task.suppressed_until}
              />
            </div>
            {task.description ? (
              <p className="task-description clickable" onClick={startEditing} title="Click to edit">
                {task.description}
              </p>
            ) : (
              <p className="task-description-empty clickable" onClick={startEditing} title="Click to add description">
                Add description...
              </p>
            )}
            {task.url && (
              <p className="task-url">
                <a href={task.url} target="_blank" rel="noopener noreferrer">
                  {task.url}
                </a>
              </p>
            )}
          </>
        )}
        <div className="task-meta">
          <span className="interval">{formatInterval(task)}</span>
          {task.interval_type === 'expiration' ? (
            task.last_completion && (
              <span className="last-done">
                Last: {new Date(task.last_completion.completed_at).toLocaleDateString()}
              </span>
            )
          ) : task.last_completion ? (
            <span className="last-done">
              {task.interval_type === 'once' ? 'Completed' : 'Last'}: {new Date(task.last_completion.completed_at).toLocaleDateString()}
            </span>
          ) : task.interval_type === 'once' ? (
            <span className="never-done">Not completed</span>
          ) : (
            <span
              className="never-done clickable"
              onClick={() => setOpenForm({ type: 'task-set-last-done', taskId: task.id })}
              title="Click to set initial completion date"
            >
              Never done
            </span>
          )}
          {task.due_date && task.interval_type === 'expiration' && (
            <span className="due-date">
              Expires: {new Date(task.due_date).toLocaleDateString()}
            </span>
          )}
          {task.due_date && task.interval_type !== 'expiration' && (
            <span className="due-date">
              Due: {new Date(task.due_date).toLocaleDateString()}
            </span>
          )}
          {task.due_usage && task.interval_usage_unit && (
            <span className="due-usage">
              Due at {task.due_usage} {task.interval_usage_unit}
            </span>
          )}
        </div>
      </div>

      <div className="task-actions">
        <button
          className="btn btn-small btn-secondary"
          onClick={loadHistory}
        >
          {showHistory ? 'Hide History' : 'History'}
        </button>
        {task.is_suppressed ? (
          <button
            className="btn btn-small btn-secondary"
            onClick={() => unsnoozeMutation.mutate()}
            disabled={isSnoozing}
          >
            {isSnoozing ? '...' : 'Unsnooze'}
          </button>
        ) : task.status === 'overdue' ? (
          <SnoozeDropdown
            onSnooze={(days) => snoozeMutation.mutate(days)}
            isPending={isSnoozing}
          />
        ) : null}
        {!showCompletionForm && !(task.interval_type === 'once' && task.last_completion) && (
          <button
            className="btn btn-small btn-primary"
            onClick={openCompletionForm}
          >
            {task.interval_type === 'once' ? 'Mark Complete' : 'Log Completion'}
          </button>
        )}
      </div>

      {showCompletionForm && (
        <form className="completion-form" onSubmit={handleComplete}>
          <div className="completion-form-row">
            <div className="completion-date-field">
              <label>Completed on</label>
              <input
                type="date"
                value={completedDate}
                onChange={(e) => setCompletedDate(e.target.value)}
                autoFocus
                required
              />
            </div>
            {task.interval_usage_unit && (
              <div className="meter-reading-field">
                <label>{task.interval_usage_unit} at completion</label>
                <input
                  type="number"
                  step="0.1"
                  value={meterReading}
                  onChange={(e) => setMeterReading(e.target.value)}
                />
              </div>
            )}
          </div>
          <textarea
            placeholder="Notes (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
          />
          {task.interval_type === 'expiration' && (
            <div className="completion-date-field">
              <label>New expiration date</label>
              <input
                type="date"
                value={newExpirationDate}
                onChange={(e) => setNewExpirationDate(e.target.value)}
                required
              />
            </div>
          )}
          <div className="form-buttons">
            <button
              type="button"
              className="btn btn-small btn-secondary"
              onClick={() => setOpenForm(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-small btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      )}

      {showSetLastDone && (
        <form className="set-last-done-form" onSubmit={handleSetLastDone}>
          <label>When was this task last completed?</label>
          <div className="form-row">
            <input
              type="date"
              value={lastDoneDate}
              onChange={(e) => setLastDoneDate(e.target.value)}
              required
              autoFocus
            />
            {task.interval_usage_unit && (
              <input
                type="number"
                step="0.1"
                placeholder={`${task.interval_usage_unit} at completion`}
                value={lastDoneMeterReading}
                onChange={(e) => setLastDoneMeterReading(e.target.value)}
              />
            )}
          </div>
          <div className="form-buttons">
            <button
              type="button"
              className="btn btn-small btn-secondary"
              onClick={() => setOpenForm(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-small btn-primary"
              disabled={isSubmitting || !lastDoneDate}
            >
              {isSubmitting ? 'Saving...' : 'Set'}
            </button>
          </div>
        </form>
      )}

      {showHistory && (
        <div className="completion-history">
          <h4>Completion History</h4>
          {completions === null ? (
            <p className="empty-text">Loading...</p>
          ) : completions.length === 0 ? (
            <p className="empty-text">No completions recorded yet.</p>
          ) : (
            <ul className="history-list">
              {completions.map((c) => (
                <li key={c.id} className="history-item">
                  <div className="history-date">
                    {new Date(c.completed_at).toLocaleDateString()}
                    {c.meter_reading !== null && (
                      <span className="history-reading">
                        @ {c.meter_reading} {c.meter_type}
                      </span>
                    )}
                  </div>
                  {c.notes && <p className="history-notes">{c.notes}</p>}
                  <div className="history-by">by {c.completed_by}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function SnoozeDropdown({
  onSnooze,
  isPending,
}: {
  onSnooze: (days: number) => void;
  isPending: boolean;
}) {
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMenu]);

  const handleSnooze = (days: number) => {
    onSnooze(days);
    setShowMenu(false);
  };

  return (
    <div className="snooze-dropdown" ref={menuRef}>
      <button
        className="btn btn-small btn-secondary"
        onClick={() => setShowMenu(!showMenu)}
        disabled={isPending}
      >
        {isPending ? '...' : 'Snooze'}
      </button>
      {showMenu && (
        <div className="snooze-dropdown-menu">
          <button onClick={() => handleSnooze(7)}>7 days</button>
          <button onClick={() => handleSnooze(14)}>14 days</button>
          <button onClick={() => handleSnooze(30)}>30 days</button>
          <button onClick={() => handleSnooze(90)}>90 days</button>
        </div>
      )}
    </div>
  );
}

function formatInterval(task: TaskWithStatus): string {
  const parts: string[] = [];

  if (task.interval_type === 'once') {
    return 'One-time';
  }

  if (task.interval_type === 'expiration') {
    return 'Expiration';
  }

  const showCalendar = ['calendar', 'calendar_or_usage'].includes(task.interval_type);
  if (showCalendar && task.interval_months) {
    parts.push(
      task.interval_months === 12
        ? 'Annual'
        : task.interval_months === 24
          ? 'Biennial'
          : `Every ${task.interval_months} months`
    );
  }

  const showDays = ['days', 'days_or_usage'].includes(task.interval_type);
  if (showDays && task.interval_days) {
    parts.push(`Every ${task.interval_days} days`);
  }

  const showUsage = ['usage', 'calendar_or_usage', 'days_or_usage'].includes(task.interval_type);
  if (showUsage && task.interval_usage_value && task.interval_usage_unit) {
    parts.push(`Every ${task.interval_usage_value} ${task.interval_usage_unit}`);
  }

  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  return parts.join(' or ');
}
