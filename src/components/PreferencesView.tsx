import React, { useState } from 'react';
import { Copy, Plus, Save, Trash2 } from 'lucide-react';
import type {
  CareerPreferencesMap,
  JobRecord,
  PreferenceClassification,
  SearchProfile,
} from '../types/applyain';

interface PreferencesViewProps {
  preferences: CareerPreferencesMap;
  searchProfiles: SearchProfile[];
  jobs: JobRecord[];
  isDemoMode: boolean;
  isSignedIn: boolean;
  onSavePreferences: (updated: CareerPreferencesMap) => Promise<void>;
  onSaveSearchProfile: (
    profile: Omit<SearchProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<void>;
  onDeleteSearchProfile: (profileId: string) => Promise<void>;
}

const ClassificationToggle: React.FC<{
  value: PreferenceClassification;
  disabled: boolean;
  onChange: (next: PreferenceClassification) => void;
}> = ({ value, disabled, onChange }) => {
  const options: PreferenceClassification[] = ['required', 'preferred', 'flexible'];
  return (
    <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0">
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          disabled={disabled}
          onClick={() => onChange(opt)}
          className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
            value === opt
              ? opt === 'required'
                ? 'bg-red-700 text-white'
                : opt === 'preferred'
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {opt}
        </button>
      ))}
    </div>
  );
};

function parseCsv(val: string): string[] {
  return val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const PreferencesView: React.FC<PreferencesViewProps> = ({
  preferences,
  searchProfiles,
  jobs,
  isDemoMode,
  isSignedIn,
  onSavePreferences,
  onSaveSearchProfile,
  onDeleteSearchProfile,
}) => {
  const [editingProfileId, setEditingProfileId] = useState<string>('default');
  const [profileName, setProfileName] = useState<string>('');
  const [profilePriority, setProfilePriority] = useState<'high' | 'medium' | 'low'>('high');
  const [profileEnabled, setProfileEnabled] = useState<boolean>(true);
  const [profileAutoDiscover, setProfileAutoDiscover] = useState<boolean>(true);
  const [draft, setDraft] = useState<CareerPreferencesMap>(preferences);

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');

  React.useEffect(() => {
    if (editingProfileId === 'default') {
      setDraft(preferences);
    } else {
      const target = searchProfiles.find((sp) => sp.id === editingProfileId);
      if (target) {
        setDraft(target.preferences);
        setProfileName(target.name);
        setProfilePriority(target.priority);
        setProfileEnabled(target.enabled);
        setProfileAutoDiscover(target.autoDiscover);
      } else {
        setEditingProfileId('default');
        setDraft(preferences);
      }
    }
  }, [editingProfileId, preferences, searchProfiles]);

  const disabled = isDemoMode || !isSignedIn;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice('');
    setErrorNotice('');
    try {
      if (editingProfileId === 'default') {
        await onSavePreferences(draft);
        setSavedNotice('Default career preferences and restriction classifications saved.');
      } else {
        await onSaveSearchProfile({
          id: editingProfileId === 'new' ? undefined : editingProfileId,
          name: profileName.trim() || 'Targeted Search Profile',
          enabled: profileEnabled,
          priority: profilePriority,
          autoDiscover: profileAutoDiscover,
          preferences: draft,
        });
        setSavedNotice(`Saved Search Profile "${profileName.trim() || 'Targeted Search Profile'}".`);
        if (editingProfileId === 'new') {
          setEditingProfileId('default');
        }
      }
    } catch (error) {
      setErrorNotice(error instanceof Error ? error.message : 'Failed to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateNewProfile = () => {
    setEditingProfileId('new');
    setProfileName('Adjacent / Secondary Track');
    setProfilePriority('medium');
    setProfileEnabled(true);
    setProfileAutoDiscover(true);
    setDraft(preferences);
    setSavedNotice('');
    setErrorNotice('');
  };

  const handleDuplicateProfile = async (sp: SearchProfile) => {
    if (disabled) return;
    await onSaveSearchProfile({
      name: `${sp.name} (Copy)`,
      enabled: sp.enabled,
      priority: sp.priority,
      autoDiscover: sp.autoDiscover,
      preferences: sp.preferences,
    });
    setSavedNotice(`Duplicated "${sp.name}".`);
  };

  const handleToggleEnabled = async (sp: SearchProfile) => {
    if (disabled) return;
    await onSaveSearchProfile({
      id: sp.id,
      name: sp.name,
      enabled: !sp.enabled,
      priority: sp.priority,
      autoDiscover: sp.autoDiscover,
      preferences: sp.preferences,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Career Preferences &amp; Search Profiles
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Maintain multiple targeted search tracks alongside your baseline career restrictions. Required criteria run before AI compatibility scoring.
          </p>
        </div>

        {!disabled && (
          <button
            type="button"
            onClick={handleCreateNewProfile}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Search Profile</span>
          </button>
        )}
      </div>

      {/* Multi-Search Profile Catalog */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Active Career Search Profiles ({searchProfiles.length + 1})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Run proactive or scheduled discovery across distinct role tracks, geographies, or compensation bands.
          </p>
        </div>

        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          {/* Default Baseline */}
          <div
            className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              editingProfileId === 'default' ? 'bg-blue-50/60' : 'bg-white'
            }`}
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm text-slate-900">
                  Default Career Preferences
                </span>
                <span className="text-xs font-medium text-emerald-700">Baseline</span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {preferences.targetJobTitles.value.join(', ') || 'No target titles configured'} ·{' '}
                {preferences.workArrangements.value.join(', ')}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditingProfileId('default')}
              className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0"
            >
              {editingProfileId === 'default' ? 'Editing' : 'Edit Baseline'}
            </button>
          </div>

          {/* Custom Search Profiles */}
          {searchProfiles.map((sp) => {
            const leadCount = jobs.filter((j) => j.searchProfileId === sp.id).length;
            return (
              <div
                key={sp.id}
                className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  editingProfileId === sp.id ? 'bg-blue-50/60' : 'bg-white'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900">{sp.name}</span>
                    <span className="text-xs text-slate-500 capitalize">
                      · {sp.priority} priority
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        sp.enabled ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      · {sp.enabled ? 'Enabled' : 'Paused'}
                    </span>
                    {sp.autoDiscover && (
                      <span className="text-xs text-blue-700">· Auto-Discover</span>
                    )}
                    <span className="font-mono tabular-nums text-xs text-slate-400">
                      · {leadCount} lead{leadCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {sp.preferences.targetJobTitles.value.join(', ') || 'Inherits profile roles'} ·{' '}
                    {sp.preferences.workArrangements.value.join(', ')}
                  </div>
                </div>

                {!disabled && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleEnabled(sp)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                    >
                      {sp.enabled ? 'Pause' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingProfileId(sp.id)}
                      className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDuplicateProfile(sp)}
                      className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg"
                      title="Duplicate profile"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteSearchProfile(sp.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 border border-slate-200 rounded-lg"
                      title="Delete profile"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Preference / Restriction Editor Form */}
      <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
          <div>
            <div className="font-display text-base font-semibold text-slate-900">
              {editingProfileId === 'default'
                ? 'Editing: Default Career Preferences'
                : editingProfileId === 'new'
                  ? 'Creating New Career Search Profile'
                  : `Editing Search Profile: ${profileName}`}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Required rules filter out ineligible jobs before qualification ranking.
            </p>
          </div>
          <button
            type="submit"
            disabled={disabled || saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? 'Saving...'
                : editingProfileId === 'default'
                  ? 'Save Preferences'
                  : 'Save Search Profile'}
            </span>
          </button>
        </div>

        {editingProfileId !== 'default' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-4 gap-4">
            <label className="block text-xs font-medium text-slate-700 md:col-span-2">
              Search Profile Name
              <input
                type="text"
                required
                disabled={disabled}
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="e.g. Remote Principal Systems Architect"
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Priority
              <select
                value={profilePriority}
                disabled={disabled}
                onChange={(e) =>
                  setProfilePriority(e.target.value as 'high' | 'medium' | 'low')
                }
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="high">High Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="low">Low Priority</option>
              </select>
            </label>
            <div className="flex flex-col justify-end gap-2 text-xs">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={profileEnabled}
                  onChange={(e) => setProfileEnabled(e.target.checked)}
                />
                <span>Profile enabled</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={profileAutoDiscover}
                  onChange={(e) => setProfileAutoDiscover(e.target.checked)}
                />
                <span>Include in scheduled discovery</span>
              </label>
            </div>
          </section>
        )}

        {savedNotice && (
          <div className="text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
            {savedNotice}
          </div>
        )}
        {errorNotice && (
          <div className="text-sm text-red-900 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            {errorNotice}
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {/* 1. Target Job Titles */}
          <div className="p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="text-sm font-semibold text-slate-900">Target Job Titles</label>
              <ClassificationToggle
                value={draft.targetJobTitles.classification}
                disabled={disabled}
                onChange={(c) =>
                  setDraft({
                    ...draft,
                    targetJobTitles: { ...draft.targetJobTitles, classification: c },
                  })
                }
              />
            </div>
            <input
              type="text"
              disabled={disabled}
              placeholder="Comma-separated titles (e.g. Staff Product Manager, Operations Director)"
              value={draft.targetJobTitles.value.join(', ')}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  targetJobTitles: {
                    ...draft.targetJobTitles,
                    value: parseCsv(e.target.value),
                  },
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>

          {/* 2. Desired Job Functions */}
          <div className="p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="text-sm font-semibold text-slate-900">Desired Job Functions</label>
              <ClassificationToggle
                value={draft.desiredFunctions.classification}
                disabled={disabled}
                onChange={(c) =>
                  setDraft({
                    ...draft,
                    desiredFunctions: { ...draft.desiredFunctions, classification: c },
                  })
                }
              />
            </div>
            <input
              type="text"
              disabled={disabled}
              placeholder="Comma-separated functions (e.g. Product Operations, Systems Analysis)"
              value={draft.desiredFunctions.value.join(', ')}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  desiredFunctions: {
                    ...draft.desiredFunctions,
                    value: parseCsv(e.target.value),
                  },
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>

          {/* 3. Minimum and Preferred Compensation */}
          <div className="p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-semibold text-slate-900">
                Compensation Floor &amp; Target
              </span>
              <ClassificationToggle
                value={draft.compensation.classification}
                disabled={disabled}
                onChange={(c) =>
                  setDraft({
                    ...draft,
                    compensation: { ...draft.compensation, classification: c },
                  })
                }
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block text-xs text-slate-600">
                Minimum Annual
                <input
                  type="number"
                  disabled={disabled}
                  value={draft.compensation.value.minAmount ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      compensation: {
                        ...draft.compensation,
                        value: {
                          ...draft.compensation.value,
                          minAmount: e.target.value ? Number(e.target.value) : null,
                        },
                      },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </label>
              <label className="block text-xs text-slate-600">
                Preferred Annual
                <input
                  type="number"
                  disabled={disabled}
                  value={draft.compensation.value.preferredAmount ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      compensation: {
                        ...draft.compensation,
                        value: {
                          ...draft.compensation.value,
                          preferredAmount: e.target.value ? Number(e.target.value) : null,
                        },
                      },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </label>
              <label className="block text-xs text-slate-600">
                Currency
                <input
                  type="text"
                  disabled={disabled}
                  value={draft.compensation.value.currency}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      compensation: {
                        ...draft.compensation,
                        value: {
                          ...draft.compensation.value,
                          currency: e.target.value.toUpperCase().slice(0, 6),
                        },
                      },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </label>
            </div>
          </div>

          {/* 4. Geographic Location & Search Radius */}
          <div className="p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-semibold text-slate-900">
                Geographic Location &amp; Search Radius
              </span>
              <ClassificationToggle
                value={draft.geographicLocation.classification}
                disabled={disabled}
                onChange={(c) =>
                  setDraft({
                    ...draft,
                    geographicLocation: { ...draft.geographicLocation, classification: c },
                  })
                }
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs text-slate-600">
                City / Region
                <input
                  type="text"
                  disabled={disabled}
                  value={draft.geographicLocation.value.cityRegion}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      geographicLocation: {
                        ...draft.geographicLocation,
                        value: {
                          ...draft.geographicLocation.value,
                          cityRegion: e.target.value,
                        },
                      },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </label>
              <label className="block text-xs text-slate-600">
                Radius (miles)
                <input
                  type="number"
                  disabled={disabled}
                  value={draft.geographicLocation.value.searchRadiusMiles}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      geographicLocation: {
                        ...draft.geographicLocation,
                        value: {
                          ...draft.geographicLocation.value,
                          searchRadiusMiles: Number(e.target.value) || 0,
                        },
                      },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </label>
            </div>
          </div>

          {/* 5. Work Arrangements */}
          <div className="p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-semibold text-slate-900">
                Work Arrangement Preferences
              </span>
              <ClassificationToggle
                value={draft.workArrangements.classification}
                disabled={disabled}
                onChange={(c) =>
                  setDraft({
                    ...draft,
                    workArrangements: { ...draft.workArrangements, classification: c },
                  })
                }
              />
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              {(['Remote', 'Hybrid', 'On-site'] as const).map((arr) => {
                const checked = draft.workArrangements.value.includes(arr);
                return (
                  <label key={arr} className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={checked}
                      onChange={() => {
                        const next = checked
                          ? draft.workArrangements.value.filter((v) => v !== arr)
                          : [...draft.workArrangements.value, arr];
                        setDraft({
                          ...draft,
                          workArrangements: { ...draft.workArrangements, value: next },
                        });
                      }}
                    />
                    <span>{arr}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 6. Relocation Preferences */}
          <div className="p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-semibold text-slate-900">
                Relocation Preferences
              </span>
              <ClassificationToggle
                value={draft.relocation.classification}
                disabled={disabled}
                onChange={(c) =>
                  setDraft({
                    ...draft,
                    relocation: { ...draft.relocation, classification: c },
                  })
                }
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={draft.relocation.value.openToRelocation}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      relocation: {
                        ...draft.relocation,
                        value: {
                          ...draft.relocation.value,
                          openToRelocation: e.target.checked,
                        },
                      },
                    })
                  }
                />
                <span>Open to relocation</span>
              </label>
              <input
                type="text"
                disabled={disabled}
                placeholder="Relocation notes or exclusions"
                value={draft.relocation.value.notes}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    relocation: {
                      ...draft.relocation,
                      value: { ...draft.relocation.value, notes: e.target.value },
                    },
                  })
                }
                className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
          </div>

          {/* 7. Education & Certifications */}
          <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">Education Completed</span>
                <ClassificationToggle
                  value={draft.educationCompleted.classification}
                  disabled={disabled}
                  onChange={(c) =>
                    setDraft({
                      ...draft,
                      educationCompleted: { ...draft.educationCompleted, classification: c },
                    })
                  }
                />
              </div>
              <input
                type="text"
                disabled={disabled}
                placeholder="Highest level (e.g. Bachelor of Science)"
                value={draft.educationCompleted.value.highestLevel}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    educationCompleted: {
                      ...draft.educationCompleted,
                      value: {
                        ...draft.educationCompleted.value,
                        highestLevel: e.target.value,
                      },
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
              <input
                type="text"
                disabled={disabled}
                placeholder="Fields of study (comma separated)"
                value={draft.educationCompleted.value.fields.join(', ')}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    educationCompleted: {
                      ...draft.educationCompleted,
                      value: {
                        ...draft.educationCompleted.value,
                        fields: parseCsv(e.target.value),
                      },
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  Professional Certifications
                </span>
                <ClassificationToggle
                  value={draft.certificationsHeld.classification}
                  disabled={disabled}
                  onChange={(c) =>
                    setDraft({
                      ...draft,
                      certificationsHeld: { ...draft.certificationsHeld, classification: c },
                    })
                  }
                />
              </div>
              <input
                type="text"
                disabled={disabled}
                placeholder="Comma-separated certifications"
                value={draft.certificationsHeld.value.join(', ')}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    certificationsHeld: {
                      ...draft.certificationsHeld,
                      value: parseCsv(e.target.value),
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
          </div>

          {/* 8. Employment Type & Travel Restrictions */}
          <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">Employment Type</span>
                <ClassificationToggle
                  value={draft.employmentTypes.classification}
                  disabled={disabled}
                  onChange={(c) =>
                    setDraft({
                      ...draft,
                      employmentTypes: { ...draft.employmentTypes, classification: c },
                    })
                  }
                />
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                {(['Full-time', 'Part-time', 'Contract', 'Advisory'] as const).map((et) => {
                  const checked = draft.employmentTypes.value.includes(et);
                  return (
                    <label key={et} className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? draft.employmentTypes.value.filter((x) => x !== et)
                            : [...draft.employmentTypes.value, et];
                          setDraft({
                            ...draft,
                            employmentTypes: { ...draft.employmentTypes, value: next },
                          });
                        }}
                      />
                      <span>{et}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">Travel Restrictions</span>
                <ClassificationToggle
                  value={draft.travelRestriction.classification}
                  disabled={disabled}
                  onChange={(c) =>
                    setDraft({
                      ...draft,
                      travelRestriction: { ...draft.travelRestriction, classification: c },
                    })
                  }
                />
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={disabled}
                  value={draft.travelRestriction.value.maxTravelPercent}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      travelRestriction: {
                        ...draft.travelRestriction,
                        value: {
                          ...draft.travelRestriction.value,
                          maxTravelPercent: Number(e.target.value) || 0,
                        },
                      },
                    })
                  }
                  className="w-24 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
                <span className="text-xs text-slate-600">% max travel</span>
                <input
                  type="text"
                  disabled={disabled}
                  placeholder="Notes"
                  value={draft.travelRestriction.value.notes}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      travelRestriction: {
                        ...draft.travelRestriction,
                        value: { ...draft.travelRestriction.value, notes: e.target.value },
                      },
                    })
                  }
                  className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* 9. Industry Preferences & Excluded Employers */}
          <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">Industry Preferences</span>
                <ClassificationToggle
                  value={draft.industries.classification}
                  disabled={disabled}
                  onChange={(c) =>
                    setDraft({
                      ...draft,
                      industries: { ...draft.industries, classification: c },
                    })
                  }
                />
              </div>
              <input
                type="text"
                disabled={disabled}
                placeholder="Preferred industries (comma separated)"
                value={draft.industries.value.preferred.join(', ')}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    industries: {
                      ...draft.industries,
                      value: { ...draft.industries.value, preferred: parseCsv(e.target.value) },
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                disabled={disabled}
                placeholder="Excluded industries (comma separated)"
                value={draft.industries.value.excluded.join(', ')}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    industries: {
                      ...draft.industries,
                      value: { ...draft.industries.value, excluded: parseCsv(e.target.value) },
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">Excluded Employers</span>
                <ClassificationToggle
                  value={draft.excludedEmployers.classification}
                  disabled={disabled}
                  onChange={(c) =>
                    setDraft({
                      ...draft,
                      excludedEmployers: { ...draft.excludedEmployers, classification: c },
                    })
                  }
                />
              </div>
              <textarea
                rows={3}
                disabled={disabled}
                placeholder="Comma-separated employer names to automatically flag as conflicts"
                value={draft.excludedEmployers.value.join(', ')}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    excludedEmployers: {
                      ...draft.excludedEmployers,
                      value: parseCsv(e.target.value),
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* 10. Responsibilities & Work Authorization */}
          <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  Preferred &amp; Excluded Responsibilities
                </span>
                <ClassificationToggle
                  value={draft.responsibilities.classification}
                  disabled={disabled}
                  onChange={(c) =>
                    setDraft({
                      ...draft,
                      responsibilities: { ...draft.responsibilities, classification: c },
                    })
                  }
                />
              </div>
              <input
                type="text"
                disabled={disabled}
                placeholder="Preferred responsibilities (comma separated)"
                value={draft.responsibilities.value.preferred.join(', ')}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    responsibilities: {
                      ...draft.responsibilities,
                      value: {
                        ...draft.responsibilities.value,
                        preferred: parseCsv(e.target.value),
                      },
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                disabled={disabled}
                placeholder="Excluded responsibilities (comma separated)"
                value={draft.responsibilities.value.excluded.join(', ')}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    responsibilities: {
                      ...draft.responsibilities,
                      value: {
                        ...draft.responsibilities.value,
                        excluded: parseCsv(e.target.value),
                      },
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">Work Authorization</span>
                <ClassificationToggle
                  value={draft.workAuthorization.classification}
                  disabled={disabled}
                  onChange={(c) =>
                    setDraft({
                      ...draft,
                      workAuthorization: { ...draft.workAuthorization, classification: c },
                    })
                  }
                />
              </div>
              <input
                type="text"
                disabled={disabled}
                placeholder="Authorization status (e.g. US Citizen, H-1B, EU Work Permit)"
                value={draft.workAuthorization.value.status}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    workAuthorization: {
                      ...draft.workAuthorization,
                      value: { ...draft.workAuthorization.value, status: e.target.value },
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={draft.workAuthorization.value.requiresSponsorship}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      workAuthorization: {
                        ...draft.workAuthorization,
                        value: {
                          ...draft.workAuthorization.value,
                          requiresSponsorship: e.target.checked,
                        },
                      },
                    })
                  }
                />
                <span>Requires employer visa sponsorship</span>
              </label>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
