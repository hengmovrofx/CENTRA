import React, { useRef, useState } from 'react';
import { Download, RotateCcw, Undo2, Upload } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { PageHeader } from '../components/ui/PageHeader';
import { Surface } from '../components/ui/Surface';
import { Button } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Input, Select } from '../components/ui/FormControls';
import { Toggle } from '../components/ui/Toggle';
import { CurrencyCode, ThemeMode } from '../types/lifeos';

export function SettingsPage() {
  const {
    state,
    setTheme,
    updatePreferences,
    hasRollback,
    hasPreV2Backup,
    migrationNotice,
    getPreV2RawBackup,
    importVerifiedBackup,
    rollbackImport,
    resetAllData,
    notify,
  } = useLifeOS();
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportJSON = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `centra-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify('Backup exported', 'success');
  };

  const handleDownloadPreV2Backup = () => {
    const raw = getPreV2RawBackup();
    if (!raw) {
      notify('No pre-v2 raw backup found', 'error');
      return;
    }
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `centra-pre-v2-raw-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify('Pre-v2 raw backup downloaded', 'success');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    importVerifiedBackup(text);
    e.target.value = '';
  };

  return (
    <div className="space-y-7 max-w-3xl">
      <PageHeader title="Settings" meta="CENTRA — Everything, in its place." />

      {migrationNotice && (
        <Surface>
          <p className="text-[13px] text-amber-700 dark:text-amber-300 leading-relaxed">
            {migrationNotice}
          </p>
        </Surface>
      )}

      {/* General */}
      <section className="space-y-2">
        <h2 className="px-1 text-[12px] font-medium text-[var(--text-secondary)]">General</h2>
        <Surface padding="none">
          <div className="divide-y divide-[var(--border-subtle)]">
            <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label
                htmlFor="settings-display-name"
                className="text-[14px] font-normal text-[var(--text-primary)]"
              >
                Display Name
              </label>
              <Input
                id="settings-display-name"
                type="text"
                value={state.preferences.displayName}
                onChange={(e) => updatePreferences({ displayName: e.target.value })}
                className="sm:!w-64 !py-1.5"
              />
            </div>

            <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label
                htmlFor="settings-email"
                className="text-[14px] font-normal text-[var(--text-primary)]"
              >
                Email
              </label>
              <Input
                id="settings-email"
                type="email"
                value={state.preferences.email}
                onChange={(e) => updatePreferences({ email: e.target.value })}
                className="sm:!w-64 !py-1.5"
              />
            </div>

            <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label
                htmlFor="settings-role"
                className="text-[14px] font-normal text-[var(--text-primary)]"
              >
                Role
              </label>
              <Input
                id="settings-role"
                type="text"
                value={state.preferences.roleLabel}
                onChange={(e) => updatePreferences({ roleLabel: e.target.value })}
                className="sm:!w-64 !py-1.5"
              />
            </div>

            <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label
                htmlFor="settings-currency"
                className="text-[14px] font-normal text-[var(--text-primary)]"
              >
                Default Currency
              </label>
              <Select
                id="settings-currency"
                value={state.preferences.currency}
                onChange={(e) =>
                  updatePreferences({
                    currency: e.target.value as CurrencyCode,
                  })
                }
                className="sm:!w-64 !py-1.5"
              >
                <option value="USD">USD ($)</option>
                <option value="KHR">KHR (៛)</option>
              </Select>
            </div>

            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <label
                htmlFor="settings-week-monday"
                className="text-[14px] font-normal text-[var(--text-primary)]"
              >
                Week Starts on Monday
              </label>
              <Toggle
                id="settings-week-monday"
                label="Week Starts on Monday"
                checked={state.preferences.weekStartsOnMonday}
                onChange={(checked) => updatePreferences({ weekStartsOnMonday: checked })}
              />
            </div>
          </div>
        </Surface>
      </section>

      {/* Appearance */}
      <section className="space-y-2">
        <h2 className="px-1 text-[12px] font-medium text-[var(--text-secondary)]">Appearance</h2>
        <Surface padding="none">
          <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-[14px] font-normal text-[var(--text-primary)]">Theme</span>
            <SegmentedControl<ThemeMode>
              value={state.preferences.theme}
              onChange={setTheme}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </div>
        </Surface>
      </section>

      {/* Interfaces */}
      <section className="space-y-2">
        <h2 className="px-1 text-[12px] font-medium text-[var(--text-secondary)]">Interfaces</h2>
        <Surface padding="none">
          <div className="divide-y divide-[var(--border-subtle)] text-[14px]">
            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--text-primary)]">Web Workspace</span>
              <span className="text-[12px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                Local Storage
              </span>
            </div>

            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--text-primary)]">Telegram Bot</span>
              <span className="text-[12px] text-[var(--text-secondary)] whitespace-nowrap">
                Not connected
              </span>
            </div>

            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--text-primary)]">Shared Backend</span>
              <span className="text-[12px] text-[var(--text-secondary)] whitespace-nowrap">
                Not connected
              </span>
            </div>

            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <span className="text-[var(--text-primary)]">Google Classroom & AI</span>
              <span className="text-[12px] text-[var(--text-secondary)] whitespace-nowrap">
                Not connected
              </span>
            </div>
          </div>
        </Surface>
      </section>

      {/* Data */}
      <section className="space-y-2">
        <h2 className="px-1 text-[12px] font-medium text-[var(--text-secondary)]">Data</h2>
        <Surface padding="none">
          <div className="divide-y divide-[var(--border-subtle)]">
            <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-[14px] text-[var(--text-primary)]">Export Backup</span>
              <Button variant="secondary" size="sm" onClick={handleExportJSON}>
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </Button>
            </div>

            <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-[14px] text-[var(--text-primary)]">Import Backup</span>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import JSON</span>
                </Button>
              </div>
            </div>

            {hasPreV2Backup && (
              <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-[14px] text-[var(--text-primary)]">
                  Pre-v2 Raw Backup
                </span>
                <Button variant="secondary" size="sm" onClick={handleDownloadPreV2Backup}>
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Raw</span>
                </Button>
              </div>
            )}

            {hasRollback && (
              <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-[14px] text-[var(--text-primary)]">
                  Restore Previous Snapshot
                </span>
                <Button variant="secondary" size="sm" onClick={rollbackImport}>
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo Last Import</span>
                </Button>
              </div>
            )}

            <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-[14px] text-[var(--text-primary)]">Reset Sample Data</span>

              {!confirmReset ? (
                <Button variant="danger" size="sm" onClick={() => setConfirmReset(true)}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      resetAllData();
                      setConfirmReset(false);
                    }}
                  >
                    Confirm
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          </div>
        </Surface>
      </section>
    </div>
  );
}
