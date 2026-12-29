import { useEffect, useState } from "react";

export function useViewSettings(savedSettings) {
  const [viewMode, setViewMode] = useState(savedSettings?.viewMode ?? "week");
  const [hideLectures, setHideLectures] = useState(savedSettings?.hideLectures ?? false);
  const [showAll, setShowAll] = useState(savedSettings?.showAll ?? false);
  const [alwaysShowWeekend, setAlwaysShowWeekend] = useState(savedSettings?.alwaysShowWeekend ?? false);
  const [entryScope, setEntryScope] = useState(savedSettings?.entryScope ?? "all");
  const [hiddenKinds, setHiddenKinds] = useState(savedSettings?.hiddenKinds ?? []);
  const [subjectColors, setSubjectColors] = useState(savedSettings?.subjectColors ?? {});
  const [dimPast, setDimPast] = useState(savedSettings?.dimPast ?? false);
  // Where the person's notes for each subject are, and whether the assistant may read them (see features/notes).
  const [subjectNotes, setSubjectNotes] = useState(savedSettings?.subjectNotes ?? {});
  const [notesAssistant, setNotesAssistant] = useState(savedSettings?.notesAssistant ?? { use: false, cloud: false });
  // Classes one has marked as passed before the session ({"Subject|Type": true}).
  const [passedClasses, setPassedClasses] = useState(savedSettings?.passedClasses ?? {});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setViewMode(savedSettings?.viewMode ?? "week");
    setHideLectures(savedSettings?.hideLectures ?? false);
    setShowAll(savedSettings?.showAll ?? false);
    setAlwaysShowWeekend(savedSettings?.alwaysShowWeekend ?? false);
    setEntryScope(savedSettings?.entryScope ?? "all");
    setHiddenKinds(savedSettings?.hiddenKinds ?? []);
    setSubjectColors(savedSettings?.subjectColors ?? {});
    setDimPast(savedSettings?.dimPast ?? false);
    setSubjectNotes(savedSettings?.subjectNotes ?? {});
    setNotesAssistant(savedSettings?.notesAssistant ?? { use: false, cloud: false });
    setPassedClasses(savedSettings?.passedClasses ?? {});
    setReady(true);
  }, [savedSettings]);

  return { viewMode, setViewMode, hideLectures, setHideLectures, showAll, setShowAll, alwaysShowWeekend, setAlwaysShowWeekend,
    entryScope, setEntryScope, hiddenKinds, setHiddenKinds, subjectColors, setSubjectColors, dimPast, setDimPast,
    subjectNotes, setSubjectNotes, notesAssistant, setNotesAssistant, passedClasses, setPassedClasses, ready };
}
