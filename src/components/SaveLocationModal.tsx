'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, FolderOpen, X } from 'lucide-react';
import { useApp } from './AppContext';
import { DEFAULT_SAVE_LOCATION_NAME } from '@/lib/constants';

interface SaveLocationModalProps {
  open: boolean;
  eyebrow?: string;
  title?: string;
  badgeLabel?: string;
  intro?: React.ReactNode;
  footerNote?: React.ReactNode;
  dismissible?: boolean;
  onDismiss?: () => void;
  showHomeLink?: boolean;
}

/**
 * Shared save/seed folder permission modal used by the console gate and by
 * actions (like contributing seeds) that must not run in memory-only mode.
 */
export function SaveLocationModal({
  open,
  eyebrow = 'Local storage permission',
  title = 'Choose your FTorrent folder',
  badgeLabel = 'Required',
  intro,
  footerNote,
  dismissible = false,
  onDismiss,
  showHomeLink = false,
}: SaveLocationModalProps) {
  const {
    saveLocation,
    saveLocationGranted,
    chooseSaveLocation,
    regrantSaveLocation,
    caps,
  } = useApp();

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#171717]/55 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-location-modal-title"
    >
      <div className="ref-tape my-auto w-full max-w-lg border-[1.5px] border-[var(--ink)] bg-[#fff2b2] p-5 shadow-[6px_6px_0px_#171717] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[#f6cc36] shadow-[2px_2px_0px_#171717]">
              <FolderOpen className="h-5 w-5" />
            </span>
            <div>
              <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-[var(--ink-muted)]">
                {eyebrow}
              </div>
              <h2
                id="save-location-modal-title"
                className="font-display text-2xl font-bold leading-tight"
              >
                {title}
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="border border-[var(--ink)] bg-white px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase">
              {badgeLabel}
            </span>
            {dismissible && onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                className="flex h-7 w-7 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1]"
                aria-label="Close save folder prompt"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {intro ? (
          <div className="mt-4 font-mono text-[11px] leading-relaxed text-[var(--ink-soft)]">
            {intro}
          </div>
        ) : saveLocation ? (
          <p className="mt-4 font-mono text-[11px] leading-relaxed text-[var(--ink-soft)]">
            Your browser needs permission again to use{' '}
            <strong className="text-[var(--ink)]">{saveLocation.name}</strong> for saving
            torrents and reading/writing pieces while seeding, leeching, or contributing.
          </p>
        ) : (
          <p className="mt-4 font-mono text-[11px] leading-relaxed text-[var(--ink-soft)]">
            Pick a safe local folder on your device. This will be your local folder for{' '}
            <strong className="text-[var(--ink)]">saving torrent files</strong> and for
            reading/writing pieces if you plan to{' '}
            <strong className="text-[var(--ink)]">seed, leech (download), or contribute seeds</strong>.
          </p>
        )}

        <ul className="mt-3 space-y-1.5 border-[1.5px] border-[var(--ink)] bg-white p-3 font-mono text-[10px] leading-relaxed text-[var(--ink-soft)]">
          <li>
            • Files stay on your device — no bytes are uploaded to an FTorrent server.
          </li>
          <li>
            • FTorrent stores only a lightweight folder handle reference in IndexedDB, never
            copied file bytes.
          </li>
          <li>
            • Completed downloads are auto-saved inside an{' '}
            <code className="font-bold text-[var(--ink)]">&lt;infohash&gt;/</code> subfolder
            while folder access is granted.
          </li>
          <li>
            • Memory-only downloading, seeding, or contribution is disabled for safety and
            consistency — a granted folder is required before downloading or contributing seeds.
          </li>
          <li>
            • Default folder suggestion:{' '}
            <code className="font-bold text-[var(--ink)]">{DEFAULT_SAVE_LOCATION_NAME}</code> —
            you can choose any folder on your device.
          </li>
        </ul>

        {!caps.fsAccess && (
          <div className="mt-3 border-[1.5px] border-[var(--ink)] bg-[#ffb3c1] px-3 py-2 font-mono text-[10px] font-bold">
            File System Access API is not available in this browser. Use desktop Chrome or
            Edge to pick a local folder.
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!caps.fsAccess}
            onClick={() =>
              void (saveLocation && !saveLocationGranted
                ? regrantSaveLocation()
                : chooseSaveLocation())
            }
            className="ref-btn-dark inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
          >
            <FolderOpen className="h-4 w-4" />
            <span>
              {saveLocation && !saveLocationGranted
                ? 'Re-grant Folder Access'
                : 'Choose Folder & Grant Permission'}
            </span>
          </button>
          {saveLocation && (
            <button
              type="button"
              disabled={!caps.fsAccess}
              onClick={() => void chooseSaveLocation()}
              className="ref-btn-light inline-flex items-center gap-2 px-3 py-2 font-mono text-xs font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
            >
              Pick Different Folder
            </button>
          )}
          {dismissible && onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="ref-btn-light px-3 py-2 font-mono text-xs font-bold uppercase"
            >
              Not Now
            </button>
          )}
        </div>

        {showHomeLink && (
          <Link
            href="/"
            className="ref-btn-light mt-3 flex w-full items-center justify-center gap-2 px-4 py-2 text-center font-mono text-[11px] font-bold uppercase"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <span>I&apos;m here to download — not planning to seed or contribute</span>
          </Link>
        )}

        {footerNote && (
          <p className="mt-3 font-mono text-[10px] text-[var(--ink-muted)]">{footerNote}</p>
        )}
      </div>
    </div>
  );
}

/**
 * Global host for the save-location prompt. Actions that require a granted
 * folder (such as Contribute Seeds) set a prompt in AppContext and this modal
 * explains why the action was blocked.
 */
export function SaveLocationPromptHost() {
  const { saveLocationPrompt, saveLocationGranted, dismissSaveLocationPrompt } = useApp();

  useEffect(() => {
    if (saveLocationPrompt && saveLocationGranted) {
      dismissSaveLocationPrompt();
    }
  }, [saveLocationPrompt, saveLocationGranted, dismissSaveLocationPrompt]);

  if (!saveLocationPrompt) return null;

  const target = saveLocationPrompt.entryName
    ? `"${saveLocationPrompt.entryName}"`
    : 'This torrent';
  const isDownload = saveLocationPrompt.action === 'download';

  return (
    <SaveLocationModal
      open
      eyebrow="Local storage permission"
      title="Choose your FTorrent folder"
      badgeLabel={isDownload ? 'Required to download' : 'Required to contribute'}
      dismissible
      onDismiss={dismissSaveLocationPrompt}
      intro={
        isDownload ? (
          <>
            <strong className="text-[var(--ink)]">{target}</strong> cannot be downloaded yet.
            Downloads require a local save/seed folder first so files are saved under{' '}
            <code className="font-bold text-[var(--ink)]">&lt;infohash&gt;/</code> inside the
            folder you granted. Memory-only downloading is disabled for safety and consistency.
          </>
        ) : (
          <>
            <strong className="text-[var(--ink)]">{target}</strong> cannot be contributed yet.
            Contributing seeds requires a local save/seed folder first so torrent pieces and
            completed files stay inside the folder you granted. Memory-only contribution is
            disabled for safety and consistency.
          </>
        )
      }
      footerNote={
        isDownload
          ? 'Download stays blocked until a folder is selected and write permission is granted. You can start the download again after granting access.'
          : 'Contribution stays blocked until a folder is selected and write permission is granted. You can start the contribution again after granting access.'
      }
    />
  );
}
