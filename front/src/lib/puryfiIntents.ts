const INTENT_LABELS: Record<string, string> = {
    readEnabledState: "Read the enabled state",
    writeEnabledState: "Enable or disable PuryFi",
    readLockConfigurationState: "Read the lock configuration",
    writeLockConfigurationState: "Lock or unlock PuryFi",
    readWBlistConfigurationState: "Read the whitelist/blacklist",
    writeWBlistConfigurationState: "Edit the whitelist/blacklist",
    readUserState: "Read the PuryFi profile",
    readMediaProcesses: "Read media scans",
    requestMediaProcesses: "Run media scans",
    requestMediaCensorHooks: "Censor media in real time",
    readPureVisionState: "Read the Pure Vision state",
    readMediaSource: "Read the media source",
    readMediaContent: "Read the media content",
};

/** Human-readable label for one PuryFi plugin intent. */
export function puryfiIntentLabel(intent: string): string {
    return INTENT_LABELS[intent] ?? intent;
}
