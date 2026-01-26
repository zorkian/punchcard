import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  getItemWithReadings,
  getItemTasks,
  getItemChildren,
  getItemReadings,
  getLocations,
  getItemThumbnailUrl,
} from '../../lib/api';
import type { Location } from '../../lib/types';
import { useItemMutations, useLocationMutations } from '../../hooks';
import { ReadingsSection } from './ReadingsSection';
import { ChildrenSection } from './ChildrenSection';
import { TasksSection } from './TasksSection';
import type { OpenForm } from './types';

export function ItemDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  // Data queries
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

  // Mutations
  const itemMutations = useItemMutations(id!, {
    onDeleteSuccess: () => navigate(parent ? `/items/${parent.id}` : '/'),
  });
  const locationMutations = useLocationMutations();

  // Form state
  const [openForm, setOpenForm] = useState<OpenForm>(null);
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
    locationMutations.create.mutate(newLocationName.trim(), {
      onSuccess: (location: Location) => {
        setEditLocationId(location.id);
        setNewLocationName('');
        setShowNewLocation(false);
      },
    });
  };

  const saveEditing = () => {
    if (!item || !editName.trim()) return;
    itemMutations.update.mutate(
      {
        name: editName.trim(),
        description: editDescription.trim() || undefined,
        url: editUrl.trim() || null,
        ...(!item.parent_id && {
          location_id: editLocationId || null,
          is_personal: editIsPersonal,
        }),
      },
      { onSuccess: () => setOpenForm(null) }
    );
  };

  const handleDeleteItem = () => {
    if (!item) return;
    const confirmed = window.confirm(
      `Are you sure you want to delete "${item.name}"?\n\nThis will also delete all tasks, completions, and child items.`
    );
    if (!confirmed) return;
    itemMutations.remove.mutate(undefined, { onSuccess: () => setOpenForm(null) });
  };

  const handleThumbnailUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !item) return;
    e.target.value = '';
    itemMutations.uploadThumbnail.mutate(file);
  };

  const handleDeleteThumbnail = () => {
    if (!item) return;
    itemMutations.deleteThumbnail.mutate();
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
              <ItemEditForm
                item={item}
                locations={locations}
                editName={editName}
                setEditName={setEditName}
                editDescription={editDescription}
                setEditDescription={setEditDescription}
                editUrl={editUrl}
                setEditUrl={setEditUrl}
                editLocationId={editLocationId}
                setEditLocationId={setEditLocationId}
                editIsPersonal={editIsPersonal}
                setEditIsPersonal={setEditIsPersonal}
                showNewLocation={showNewLocation}
                setShowNewLocation={setShowNewLocation}
                newLocationName={newLocationName}
                setNewLocationName={setNewLocationName}
                onAddLocation={handleAddLocation}
                onSave={saveEditing}
                onCancel={cancelEditing}
                onDelete={handleDeleteItem}
                isAddingLocation={locationMutations.create.isPending}
                isSaving={itemMutations.isUpdating}
                isDeleting={itemMutations.isDeleting}
              />
            ) : (
              <ItemDisplay
                item={item}
                locations={locations}
                onEdit={startEditing}
              />
            )}
          </div>
          {!item.parent_id && (
            <ThumbnailSection
              item={item}
              onUpload={handleThumbnailUpload}
              onDelete={handleDeleteThumbnail}
              isUploading={itemMutations.isUploadingThumbnail}
            />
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

// Sub-components for the header area

interface ItemEditFormProps {
  item: NonNullable<ReturnType<typeof useQuery<Awaited<ReturnType<typeof getItemWithReadings>>>>['data']>['item'];
  locations: Location[] | undefined;
  editName: string;
  setEditName: (v: string) => void;
  editDescription: string;
  setEditDescription: (v: string) => void;
  editUrl: string;
  setEditUrl: (v: string) => void;
  editLocationId: string;
  setEditLocationId: (v: string) => void;
  editIsPersonal: boolean;
  setEditIsPersonal: (v: boolean) => void;
  showNewLocation: boolean;
  setShowNewLocation: (v: boolean) => void;
  newLocationName: string;
  setNewLocationName: (v: string) => void;
  onAddLocation: () => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: () => void;
  isAddingLocation: boolean;
  isSaving: boolean;
  isDeleting: boolean;
}

function ItemEditForm({
  item,
  locations,
  editName,
  setEditName,
  editDescription,
  setEditDescription,
  editUrl,
  setEditUrl,
  editLocationId,
  setEditLocationId,
  editIsPersonal,
  setEditIsPersonal,
  showNewLocation,
  setShowNewLocation,
  newLocationName,
  setNewLocationName,
  onAddLocation,
  onSave,
  onCancel,
  onDelete,
  isAddingLocation,
  isSaving,
  isDeleting,
}: ItemEditFormProps) {
  return (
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
                onClick={onAddLocation}
                disabled={!newLocationName.trim() || isAddingLocation}
              >
                {isAddingLocation ? '...' : 'Add'}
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
          onClick={onSave}
          disabled={isSaving || !editName.trim()}
        >
          {isSaving ? 'Saving...' : 'Save'}
        </button>
        <button
          className="btn btn-secondary btn-small"
          onClick={onCancel}
          disabled={isSaving}
        >
          Cancel
        </button>
        <button
          className="btn btn-small btn-danger btn-delete"
          onClick={onDelete}
          disabled={isSaving || isDeleting}
        >
          {isDeleting ? 'Deleting...' : 'Delete'}
        </button>
      </div>
    </div>
  );
}

interface ItemDisplayProps {
  item: NonNullable<ReturnType<typeof useQuery<Awaited<ReturnType<typeof getItemWithReadings>>>>['data']>['item'];
  locations: Location[] | undefined;
  onEdit: () => void;
}

function ItemDisplay({ item, locations, onEdit }: ItemDisplayProps) {
  return (
    <>
      <h1 className="item-title clickable" onClick={onEdit} title="Click to edit">
        {item.name}
        {!!item.is_personal && <span className="personal-badge">Personal</span>}
      </h1>
      {item.description && (
        <p className="item-description clickable" onClick={onEdit} title="Click to edit">
          {item.description}
        </p>
      )}
      {!item.description && (
        <p className="item-description-empty clickable" onClick={onEdit} title="Click to add description">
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
        <p className="item-location clickable" onClick={onEdit} title="Click to edit">
          {item.location_id
            ? locations?.find((l) => l.id === item.location_id)?.name || 'Unknown location'
            : 'No location set'}
        </p>
      )}
    </>
  );
}

interface ThumbnailSectionProps {
  item: NonNullable<ReturnType<typeof useQuery<Awaited<ReturnType<typeof getItemWithReadings>>>>['data']>['item'];
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onDelete: () => void;
  isUploading: boolean;
}

function ThumbnailSection({ item, onUpload, onDelete, isUploading }: ThumbnailSectionProps) {
  return (
    <div className="item-thumbnail-section">
      {item.thumbnail_r2_key ? (
        <div className="item-thumbnail">
          <img src={getItemThumbnailUrl(item.id, { w: 240, h: 240 })} alt="" />
          <div className="thumbnail-actions">
            <label className="btn btn-small btn-secondary thumbnail-btn">
              {isUploading ? '...' : 'Change'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                onChange={onUpload}
                disabled={isUploading}
                hidden
              />
            </label>
            <button
              className="btn btn-small btn-secondary thumbnail-btn"
              onClick={onDelete}
              disabled={isUploading}
            >
              Remove
            </button>
          </div>
        </div>
      ) : (
        <label className="item-thumbnail-placeholder">
          {isUploading ? (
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
            onChange={onUpload}
            disabled={isUploading}
            hidden
          />
        </label>
      )}
    </div>
  );
}
