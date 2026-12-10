import React, { useState } from 'react';
import { Save } from 'lucide-react';
import type {
  CareerPreferencesMap,
  PreferenceClassification,
} from '../types/applyain';

interface PreferencesViewProps {
  preferences: CareerPreferencesMap;
  isDemoMode: boolean;
  isSignedIn: boolean;
  onSavePreferences: (updated: CareerPreferencesMap) => Promise<void>;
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
  isDemoMode,
  isSignedIn,
  onSavePreferences,
}) => {
  const [draft, setDraft] = useState<CareerPreferencesMap>(preferences);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');

  React.useEffect(() => {
    setDraft(preferences);
  }, [preferences]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice('');
    setErrorNotice('');
    try {
      await onSavePreferences(draft);
      setSavedNotice('Career preferences and restriction classifications saved.');
    } catch (error) {
      setErrorNotice(
        error instanceof Error ? error.message : 'Failed to save preferences.',
      );
    } finally {
      setSaving(false);
    }
  };

  const disabled = isDemoMode || !isSignedIn;

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Career Preferences &amp; Restrictions
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Mark each criterion as Required, Preferred, or Flexible. Required restrictions are enforced prior to AI compatibility scoring.
          </p>
        </div>

        <button
          type="submit"
          disabled={disabled || saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Preferences'}</span>
        </button>
      </div>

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
            <label className="text-sm font-semibold text-slate-900">
              Target Job Titles
            </label>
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
            <label className="text-sm font-semibold text-slate-900">
              Desired Job Functions
            </label>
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
  );
};
