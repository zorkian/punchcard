import { useState, useEffect } from 'react';
import type { Item, Reading, EffectiveReading } from '../../lib/types';
import { useReadingMutations } from '../../hooks';
import type { OpenForm } from './types';

interface ReadingsSectionProps {
  itemId: string;
  item: Item | null;
  parent: Item | null;
  readings: Reading[] | null;
  effectiveReadings: EffectiveReading[] | null;
  openForm: OpenForm;
  setOpenForm: (form: OpenForm) => void;
}

export function ReadingsSection({
  itemId,
  item,
  parent,
  readings,
  effectiveReadings,
  openForm,
  setOpenForm,
}: ReadingsSectionProps) {
  const { create, updateBaseline, isCreating, isUpdatingBaseline } = useReadingMutations(itemId);

  const [value, setValue] = useState('');
  const [newMeterType, setNewMeterType] = useState('');

  const isNewForm = openForm?.type === 'reading-new';
  const editingType = openForm?.type === 'reading-edit' ? openForm.meterType : null;

  const isChildItem = !!item?.parent_id;
  const hasSmoh = effectiveReadings?.some((r) => r.smoh !== null) ?? false;

  // Reset form state when form closes
  useEffect(() => {
    if (!isNewForm && !editingType) {
      setValue('');
      setNewMeterType('');
    }
  }, [isNewForm, editingType]);

  const handleSubmit = (e: React.FormEvent, meterType: string) => {
    e.preventDefault();
    if (!meterType || !value) return;

    create.mutate(
      { meter_type: meterType, value: parseFloat(value) },
      {
        onSuccess: () => {
          setValue('');
          setNewMeterType('');
          setOpenForm(null);
        },
      }
    );
  };

  const handleRecordOverhaul = (meterType: string) => {
    if (!window.confirm(`Record overhaul for ${meterType}? This will reset the SMOH to 0.`)) {
      return;
    }
    updateBaseline.mutate({ meterType });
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
    updateBaseline.mutate({ meterType, value: parsed });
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

  // Child item with effective readings (inherited from parent)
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
                disabled={isUpdatingBaseline}
              >
                Record Overhaul
              </button>
              <button
                className="btn btn-small btn-link"
                onClick={() => handleAdjustBaseline(primaryMeterType, primaryBaseline)}
                disabled={isUpdatingBaseline}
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

  // Top-level item: show direct readings with edit capability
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
                    disabled={isCreating}
                  >
                    {isCreating ? '...' : 'Save'}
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
              disabled={isCreating}
            >
              {isCreating ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
