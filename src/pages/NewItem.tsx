import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { createItem, createLocation, getLocations } from '../lib/api';
import type { ItemCategory } from '../lib/types';

const CATEGORIES: { value: ItemCategory; label: string }[] = [
  { value: 'vehicle', label: 'Vehicle' },
  { value: 'aircraft', label: 'Aircraft' },
  { value: 'property', label: 'Property' },
  { value: 'equipment', label: 'Equipment' },
  { value: 'other', label: 'Other' },
];

export function NewItem() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: locations } = useQuery({
    queryKey: ['locations'],
    queryFn: getLocations,
  });

  const [name, setName] = useState('');
  const [category, setCategory] = useState<ItemCategory>('vehicle');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [locationId, setLocationId] = useState<string>('');
  const [newLocationName, setNewLocationName] = useState('');
  const [showNewLocation, setShowNewLocation] = useState(false);
  const [isPersonal, setIsPersonal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createLocationMutation = useMutation({
    mutationFn: (name: string) => createLocation(name),
    onSuccess: (location) => {
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      setLocationId(location.id);
      setNewLocationName('');
      setShowNewLocation(false);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Failed to create location');
    },
  });

  const createItemMutation = useMutation({
    mutationFn: () => createItem({
      name: name.trim(),
      category,
      description: description.trim() || undefined,
      url: url.trim() || undefined,
      location_id: locationId || undefined,
      is_personal: isPersonal || undefined,
    }),
    onSuccess: (item) => {
      queryClient.invalidateQueries({ queryKey: ['items'] });
      navigate(`/items/${item.id}`);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Failed to create item');
    },
  });

  const handleAddLocation = () => {
    if (!newLocationName.trim()) return;
    createLocationMutation.mutate(newLocationName.trim());
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required');
      return;
    }
    setError(null);
    createItemMutation.mutate();
  };

  return (
    <div>
      <Link to="/" className="back-link">
        ← Back to Dashboard
      </Link>

      <h1>Add New Item</h1>

      <form className="form" onSubmit={handleSubmit}>
        {error && <div className="form-error">{error}</div>}

        <div className="form-group">
          <label htmlFor="name">Name *</label>
          <input
            id="name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., 2020 Toyota Tacoma, N12345"
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="category">Category *</label>
          <select
            id="category"
            value={category}
            onChange={(e) => setCategory(e.target.value as ItemCategory)}
          >
            {CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="description">Description</label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional details..."
            rows={3}
          />
        </div>

        <div className="form-group">
          <label htmlFor="url">URL</label>
          <input
            id="url"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://..."
          />
        </div>

        <div className="form-group">
          <label htmlFor="location">Location</label>
          {!showNewLocation ? (
            <div className="location-select-row">
              <select
                id="location"
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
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
                autoFocus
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

        <div className="form-group">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={isPersonal}
              onChange={(e) => setIsPersonal(e.target.checked)}
            />
            <span>Personal item (only visible to you)</span>
          </label>
        </div>

        <div className="form-buttons">
          <Link to="/" className="btn btn-secondary">
            Cancel
          </Link>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={createItemMutation.isPending}
          >
            {createItemMutation.isPending ? 'Creating...' : 'Create Item'}
          </button>
        </div>
      </form>
    </div>
  );
}
